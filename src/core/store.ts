import { Quaternion, Vector3 } from 'three';
import { create } from 'zustand';
import { duplicateNodes, groupNodes, insertNode, isLocked, removeNodes, uniqueName, updateNode, type Doc } from './doc';
import { defaultDoc, insertHero, wearSkin } from './hero';
import { renderCameraId } from './camera';
import { setCrack } from './cracks';
import { applyGizmo } from './transform';
import type { World } from './world';
import { placeItem } from './attach';
import { LANDS, type Brush, type BuildMode } from './blocks';
import { insertCharacter } from './character';
import { VIEW_FOV, createNode, type NodeType, type PropValue, type SceneNode, type Vec3 } from './nodes';

export type Tool = 'select' | 'translate' | 'rotate' | 'scale';
export type ViewCommand = 'focus' | 'front' | 'side' | 'top' | 'cameraFromView';

const MAX_HISTORY = 200;
const COALESCE_MS = 800;

interface State {
  doc: Doc;
  past: Doc[];
  future: Doc[];
  /** Stand vor einer laufenden Ziehbewegung. Die ganze Bewegung wird ein Undo-Schritt. */
  dragBase: Doc | null;
  savedDoc: Doc;
  /** Zuletzt ausgewähltes Element steht hinten und ist das aktive. */
  selection: string[];
  tool: Tool;
  space: 'world' | 'local';
  snap: boolean;
  snapStep: number;
  /** Der Gizmo verschiebt nur den Drehpunkt. Endet mit dem Wechsel der Auswahl. */
  pivotMode: boolean;
  /** Raster, Gizmo und Auswahlrahmen anzeigen. */
  showHelpers: boolean;
  /** Render-Vorschau: zeigt genau das fertige Bild. `back` = ob vorher durch die Kamera geschaut wurde. */
  proof: { back: boolean } | null;
  tab: 'object' | 'world' | 'look' | 'packs';
  /** Blick durch die Render-Kamera. */
  through: boolean;
  /** Kleines Kamerabild in der freien Ansicht. */
  showInset: boolean;
  /** Größe des kleinen Kamerabilds, 1 = normal. */
  insetScale: number;
  /** Der angeklickte Block eines Baus. Gilt nur, solange der Bau ausgewählt ist. */
  cell: { node: string; key: string } | null;
  /** Senkrechter Blickwinkel der freien Ansicht in Grad. */
  viewFov: number;
  /** Das Kamerabild steht in einem eigenen Fenster. */
  cameraWindow: boolean;
  /** Drittellinien im Bildrahmen. */
  guides: boolean;
  /** Beim Wechsel der Pose bleibt die Figur auf dem Boden stehen. */
  keepGround: boolean;
  /** Baumodus: Objekt vom Typ „Blöcke“, in das Klicks Blöcke setzen. Endet mit dem Wechsel der Auswahl. */
  building: string | null;
  build: { mode: BuildMode; brush: Brush; block: string };
  /** Kamera, deren Schärfeebene der nächste Klick festlegt. */
  pickFocus: string | null;
  viewCommand: { kind: ViewCommand; seq: number } | null;
  dialog: 'help' | 'export' | 'settings' | null;
  /** Der Browser hat die 3D-Ansicht vorübergehend abgeschaltet. */
  gpuLost: boolean;

  /** Mit `key` verschmelzen schnell folgende Änderungen desselben Feldes zu einem Undo-Schritt. */
  apply: (fn: (doc: Doc) => Doc, key?: string) => void;
  beginDrag: () => void;
  endDrag: () => void;
  undo: () => void;
  redo: () => void;
  load: (doc: Doc) => void;
  /** Holt ein Projekt zurück, das in einem anderen Tab gewartet hat. */
  restore: (state: Snapshot) => void;
  markSaved: (doc: Doc) => void;
  select: (ids: string[]) => void;
  toggleSelect: (id: string) => void;
  set: (patch: Partial<Pick<State, 'tool' | 'space' | 'snap' | 'snapStep' | 'pivotMode' | 'showHelpers' | 'tab' | 'through' | 'showInset' | 'insetScale' | 'viewFov' | 'cell' | 'cameraWindow' | 'guides' | 'keepGround' | 'pickFocus' | 'building' | 'build' | 'dialog' | 'gpuLost'>>) => void;
  toggleProof: () => void;
  view: (kind: ViewCommand) => void;
  /** Macht die Kamera zur Render-Kamera und schaut hindurch. */
  lookThrough: (cameraId: string) => void;

  add: (type: NodeType, props?: Record<string, PropValue>) => void;
  patchNode: (id: string, patch: Partial<SceneNode>, key?: string) => void;
  setProp: (id: string, prop: string, value: PropValue) => void;
  setWorld: (patch: Partial<World>) => void;
  /** Legt den Skin im Projekt ab und zieht ihn der Figur an; ohne Figur entsteht eine neue. */
  applySkin: (characterId: string | null, name: string, data: string, slim: boolean) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  groupSelected: () => void;
  /** Verschiebt die Auswahl entlang der Weltachsen. */
  nudge: (by: Vec3) => void;
}

/** Was zu einem einzelnen Projekt gehört und beim Wechsel des Tabs mitgeht. */
export type Snapshot = Pick<State, 'doc' | 'past' | 'future' | 'savedDoc' | 'selection' | 'through'>;
export const snapshot = (): Snapshot => { const { doc, past, future, savedDoc, selection, through, proof } = useStore.getState(); return { doc, past, future, savedDoc, selection, through: through && (!proof || proof.back) }; };

/** Der einzelne Block, der gerade bearbeitet wird; null, wenn der ganze Bau gemeint ist. */
export const activeCell = ({ cell, selection, doc, building }: State): string | null => (cell && !building && selection.length === 1 && selection[0] === cell.node && doc.nodes[cell.node]?.cells?.[cell.key] ? cell.key : null);

let lastEdit = { key: '', at: 0 };
const initial = defaultDoc();
const alive = (doc: Doc, ids: string[]) => ids.filter((id) => doc.nodes[id]);

export const useStore = create<State>()((set, get) => ({
  doc: initial, past: [], future: [], dragBase: null, savedDoc: initial, selection: [],
  tool: 'translate', space: 'world', snap: false, snapStep: 0.25, pivotMode: false, showHelpers: true, proof: null, tab: 'object', viewCommand: null,
  through: false, showInset: true, insetScale: 1, cell: null, viewFov: VIEW_FOV.default, cameraWindow: false, guides: false, keepGround: true, pickFocus: null, building: null, build: { mode: 'add', brush: 1, block: 'grass' }, dialog: null, gpuLost: false,

  apply: (fn, key) => {
    const { doc, past, dragBase } = get();
    const next = fn(doc);
    if (next === doc) return;
    if (dragBase) return set({ doc: next });
    const now = Date.now();
    const merge = !!key && past.length > 0 && key === lastEdit.key && now - lastEdit.at < COALESCE_MS;
    lastEdit = { key: key ?? '', at: now };
    set((s) => ({
      doc: next, future: [], past: merge ? past : [...past, doc].slice(-MAX_HISTORY), selection: alive(next, s.selection),
    }));
  },
  beginDrag: () => { if (!get().dragBase) set({ dragBase: get().doc }); },
  endDrag: () => {
    const { dragBase, doc, past } = get();
    if (!dragBase) return;
    lastEdit = { key: '', at: 0 };
    set(dragBase === doc ? { dragBase: null } : { dragBase: null, future: [], past: [...past, dragBase].slice(-MAX_HISTORY) });
  },
  undo: () => {
    const { past, future, doc, dragBase, selection } = get();
    if (dragBase || !past.length) return;
    lastEdit = { key: '', at: 0 };
    const prev = past[past.length - 1];
    set({ doc: prev, past: past.slice(0, -1), future: [doc, ...future], selection: alive(prev, selection) });
  },
  redo: () => {
    const { past, future, doc, dragBase, selection } = get();
    if (dragBase || !future.length) return;
    lastEdit = { key: '', at: 0 };
    set({ doc: future[0], past: [...past, doc], future: future.slice(1), selection: alive(future[0], selection) });
  },
  load: (doc) => {
    lastEdit = { key: '', at: 0 };
    set({ doc, savedDoc: doc, past: [], future: [], dragBase: null, selection: [], through: false, proof: null, pickFocus: null, building: null });
  },
  restore: (state) => {
    lastEdit = { key: '', at: 0 };
    set({ ...state, proof: null, dragBase: null, pickFocus: null, building: null, pivotMode: false });
  },
  markSaved: (savedDoc) => set({ savedDoc }),
  select: (selection) => set({ selection }),
  toggleSelect: (id) => set((s) => ({
    selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id],
  })),
  set: (patch) => set(patch),
  toggleProof: () => set(({ proof, through, doc }) => (proof ? { proof: null, through: through && proof.back } : { proof: { back: through }, through: through || !!renderCameraId(doc), building: null, pickFocus: null })),
  // „Vorne“, „Fokus“ usw. gehören zur freien Ansicht.
  view: (kind) => set((s) => ({ through: false, viewCommand: { kind, seq: (s.viewCommand?.seq ?? 0) + 1 } })),

  lookThrough: (id) => {
    if (renderCameraId(get().doc) !== id) get().apply((d) => ({ ...d, output: { ...d.output, camera: id } }));
    set({ through: true });
  },

  add: (type, props) => {
    if (type === 'character') {
      const { doc, id } = insertHero(get().doc, { name: uniqueName(get().doc, 'Figur') });
      get().apply(() => doc);
      return set({ selection: [id] });
    }
    const node = createNode(type, { ...(type === 'blocks' && { cells: LANDS[0].build() }), ...(props && { props }) }), target = get().selection[get().selection.length - 1] ?? null;
    get().apply((d) => type === 'item' ? placeItem(d, node, target) : insertNode(d, { ...node, name: uniqueName(d, node.name) }));
    set({ selection: [node.id] });
  },
  patchNode: (id, patch, key) => get().apply((d) => updateNode(d, id, patch), key && `${id}.${key}`),
  setProp: (id, prop, value) =>
    get().apply((d) => updateNode(d, id, { props: { ...d.nodes[id].props, [prop]: value } }), `${id}.${prop}`),
  setWorld: (patch) =>
    get().apply((d) => ({ ...d, world: { ...d.world, ...patch } }), `world.${Object.keys(patch).join()}`),
  applySkin: (characterId, name, data, slim) => {
    let { doc } = get();
    let id = characterId;
    if (!id) ({ doc, id } = insertCharacter(doc, { name: uniqueName(doc, name) }));
    doc = wearSkin(doc, id, { name, data }, slim ? 'slim' : 'classic');
    get().apply(() => doc);
    if (!characterId) set({ selection: [id] });
  },
  removeSelected: () => {
    // Ist ein einzelner Block gewählt, geht es um ihn und nicht um den ganzen Bau.
    const key = activeCell(get());
    if (key) {
      const { node } = get().cell!;
      if (!isLocked(get().doc, node)) get().apply((d) => { const { [key]: _, ...cells } = d.nodes[node].cells!; return updateNode(d, node, { cells, cracks: setCrack(d.nodes[node].cracks, key, null) }); });
      return set({ cell: null });
    }
    get().apply((d) => {
      const ids = get().selection.filter((id) => !isLocked(d, id));
      return ids.length ? removeNodes(d, ids) : d;
    });
  },
  duplicateSelected: () => {
    if (!get().selection.length) return;
    const { doc, copies } = duplicateNodes(get().doc, get().selection);
    if (!copies.length) return;
    get().apply(() => doc);
    set({ selection: copies });
  },
  groupSelected: () => {
    const { doc, group } = groupNodes(get().doc, get().selection);
    if (!group) return;
    get().apply(() => doc);
    set({ selection: [group] });
  },
  nudge: (by) => {
    const pose = (at: Vec3) => ({ position: new Vector3(...at), quaternion: new Quaternion(), scale: new Vector3(1, 1, 1) });
    get().apply((d) => applyGizmo(d, get().selection, 'translate', pose([0, 0, 0]), pose(by)), `nudge.${get().selection.join()}`);
  },
}));

useStore.subscribe((s, old) => { if (s.pivotMode && s.selection !== old.selection) useStore.setState({ pivotMode: false }); });
useStore.subscribe((s, old) => { if (s.pickFocus && s.selection !== old.selection) useStore.setState({ pickFocus: null }); });
useStore.subscribe((s, old) => { if (s.building && s.selection !== old.selection && s.selection[s.selection.length - 1] !== s.building) useStore.setState({ building: null }); });

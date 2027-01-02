import { Box3, Matrix4, Vector3 } from 'three';
import { bendMatrix, halves, isBent } from './bend';
import { createNode, newId, type SceneNode, type Vec3 } from './nodes';
import { insertCharacter } from './character';
import { DEFAULT_LOOK, type Look } from './look';
import { DEFAULT_OUTPUT, type Output } from './output';
import { DEFAULT_WORLD, type World } from './world';
import { cellBox } from './blocks';
import { effectBox } from './effects';
import { textBox, textStyle } from './lettering';
import { plantBox } from './scenery';
import { STAGE } from './stageGeometry';
import { composeMatrix, decomposeMatrix, tidyVec, type Transform } from './math';

export interface Asset { name: string; data: string; kind: 'skin' | 'texture' | 'backdrop' | 'glow' | 'item' | 'block' | 'plant' | 'sprite' | 'head'; /** Woher ein Bild aus einem Texturepack stammt, damit es sich austauschen lässt */ from?: ImageSource }
/** `entry` = Eintrag der Auswahl, `state` = Zustand des Items ('' = gewöhnlich), `pack` = Texturepack oder NO_PACK für die Bilder des Spiels. */
export interface ImageSource { entry: string; state: string; pack: string }

const sameSource = (a?: ImageSource, b?: ImageSource) => a?.entry === b?.entry && a?.state === b?.state && a?.pack === b?.pack;
/** Legt ein Bild im Projekt ab. Gibt es dasselbe schon, wird es mitbenutzt. */
export function withImage(doc: Doc, asset: Asset): [Doc, string] {
  const id = Object.keys(doc.assets).find((a) => doc.assets[a].data === asset.data && doc.assets[a].kind === asset.kind && sameSource(doc.assets[a].from, asset.from)) ?? newId();
  return [doc.assets[id] ? doc : { ...doc, assets: { ...doc.assets, [id]: asset } }, id];
}

/** Das komplette Projekt. Wird nie verändert, sondern immer ersetzt: Undo merkt sich nur alte Stände. */
export interface Doc {
  name: string;
  nodes: Record<string, SceneNode>;
  roots: string[];
  world: World;
  look: Look;
  output: Output;
  /** Bilder als Data-URL, damit ein Projekt eine einzige Datei bleibt. */
  assets: Record<string, Asset>;
}

export const emptyDoc = (): Doc => ({ name: 'Unbenannt', nodes: {}, roots: [], world: { ...DEFAULT_WORLD }, look: { ...DEFAULT_LOOK }, output: { ...DEFAULT_OUTPUT }, assets: {} });

export function defaultDoc(): Doc {
  let { doc } = insertCharacter(emptyDoc());
  for (const n of [
    createNode('plane', { scale: [12, 1, 12] }),
    createNode('sun'),
    createNode('camera', { position: [2.5174, 1.8377, 4.0287], rotation: [-10, 32, 0], props: { fov: 30 } }),
  ]) doc = insertNode(doc, n);
  return doc;
}

const childIds = (doc: Doc, parent: string | null) => (parent ? doc.nodes[parent].children : doc.roots);

function withChildren(doc: Doc, parent: string | null, children: string[]): Doc {
  return parent
    ? { ...doc, nodes: { ...doc.nodes, [parent]: { ...doc.nodes[parent], children } } }
    : { ...doc, roots: children };
}

export function insertNode(doc: Doc, node: SceneNode, parent: string | null = null, after?: string): Doc {
  const next = { ...doc, nodes: { ...doc.nodes, [node.id]: { ...node, parent } } };
  const list = [...childIds(doc, parent)];
  const at = after ? list.indexOf(after) + 1 : list.length;
  list.splice(at, 0, node.id);
  return withChildren(next, parent, list);
}

export function updateNode(doc: Doc, id: string, patch: Partial<SceneNode>): Doc {
  return doc.nodes[id] ? { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], ...patch } } } : doc;
}

export const isInside = (doc: Doc, id: string, ancestor: string): boolean => {
  for (let n: string | null = id; n; n = doc.nodes[n].parent) if (n === ancestor) return true;
  return false;
};

/** Reihenfolge wie im Outliner. */
export function flatten(doc: Doc, ids: string[] = doc.roots): string[] {
  return ids.flatMap((id) => [id, ...flatten(doc, doc.nodes[id].children)]);
}

/** Entfernt IDs, deren Vorfahre ebenfalls ausgewählt ist: der nimmt sie ohnehin mit. */
export function topLevel(doc: Doc, ids: string[]): string[] {
  const set = new Set(ids);
  return flatten(doc).filter((id) => {
    if (!set.has(id)) return false;
    for (let p = doc.nodes[id].parent; p; p = doc.nodes[p].parent) if (set.has(p)) return false;
    return true;
  });
}

/** Wie topLevel, aber ohne Körperteile: Die gehören fest zu ihrer Figur. */
const detachable = (doc: Doc, ids: string[]) => topLevel(doc, ids).filter((id) => doc.nodes[id].type !== 'bone');

export const isLocked = (doc: Doc, id: string): boolean => {
  for (let n: string | null = id; n; n = doc.nodes[n].parent) if (doc.nodes[n].locked) return true;
  return false;
};

const ONE: Vec3 = [1, 1, 1];
const scaling = (s: Vec3) => new Matrix4().makeScale(...s);

/** Die Größe eines Körperteils gilt nur für es selbst: Was daran hängt, rückt mit den Gelenken mit, wird aber nicht verzerrt.
 *  Liefert den Faktor für die Position von allem, was an `parent` hängt. */
export const jointScale = (doc: Doc, parent: string | null | undefined): Vec3 => {
  const n = parent ? doc.nodes[parent] : undefined;
  return n?.type === 'bone' ? n.scale : ONE;
};

/** Lage im System des Elternteils, wie sie die Kinder erben. */
const frameStep = (doc: Doc, n: SceneNode) => {
  const by = jointScale(doc, n.parent);
  return composeMatrix({ position: n.position.map((v, i) => v * by[i]) as Vec3, rotation: n.rotation, scale: n.type === 'bone' ? ONE : n.scale });
};

/** Das System, in dem die Kinder von `id` liegen. */
export function frameMatrix(doc: Doc, id: string | null): Matrix4 {
  const m = new Matrix4();
  for (let n = id; n; n = doc.nodes[n].parent) {
    if (isBent(doc.nodes[n])) m.premultiply(bendMatrix(doc.nodes[n]));
    m.premultiply(frameStep(doc, doc.nodes[n]));
  }
  return m;
}

export function worldMatrix(doc: Doc, id: string | null): Matrix4 {
  if (!id) return new Matrix4();
  const n = doc.nodes[id], m = frameMatrix(doc, n.parent).multiply(frameStep(doc, n));
  return n.type === 'bone' ? m.multiply(scaling(n.scale)) : m;
}

/** Rechnet einen Punkt der Welt in die Position um, die ein Kind von `parent` dort hätte. */
export function localPoint(doc: Doc, parent: string | null, world: Vector3): Vec3 {
  const by = jointScale(doc, parent);
  return world.clone().applyMatrix4(frameMatrix(doc, parent).invert()).toArray().map((v, i) => v / by[i]) as Vec3;
}

/** Position, Drehung und Größe, mit denen ein Knoten unter `parent` die Weltlage `world` einnimmt. */
export function localTransform(doc: Doc, parent: string | null, world: Matrix4, nearRotation?: Vec3): Transform {
  const t = decomposeMatrix(frameMatrix(doc, parent).invert().multiply(world), nearRotation);
  const by = jointScale(doc, parent);
  return { ...t, position: tidyVec(t.position.map((v, i) => v / by[i]) as Vec3) };
}

/** `frame`: Lage des Körperteils ohne seine Größe. */
function unionBone(out: Box3, n: SceneNode, frame: Matrix4) {
  const pixels = scaling(n.scale.map((s) => s / 16) as Vec3);
  for (const { min, max, moved } of halves(n)) {
    const m = moved ? frame.clone().multiply(bendMatrix(n)) : frame.clone();
    out.union(new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(m.multiply(pixels)));
  }
}

/** Höhe des tiefsten Punkts einer Figur, ohne das, was sie trägt. */
export function figureBottom(doc: Doc, characterId: string): number {
  const out = new Box3();
  for (const id of flatten(doc, [characterId])) {
    const n = doc.nodes[id];
    if (n.type === 'bone' && ownerOf(doc, id) === characterId) unionBone(out, n, frameMatrix(doc, n.parent).multiply(frameStep(doc, n)));
  }
  return out.min.y;
}
const ownerOf = (doc: Doc, id: string | null): string | null => (id && doc.nodes[id].type === 'bone' ? ownerOf(doc, doc.nodes[id].parent) : id);

const blockBox = (min: Vec3, max: Vec3) => new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(scaling([16, 16, 16]));

/** Hülle aller Flächen unterhalb von `ids`, gemessen im Koordinatensystem `frame` (Welt → Zielsystem). */
export function boundsOf(doc: Doc, ids: string[], frame: Matrix4): Box3 | null {
  const out = new Box3();
  const visit = (id: string, parent: Matrix4) => {
    const n = doc.nodes[id];
    const inner = parent.clone().multiply(frameStep(doc, n));
    const m = inner;
    let box: Box3 | null = null;
    if (n.cube) box = new Box3(new Vector3(...n.cube.min), new Vector3(...n.cube.max));
    if (n.type === 'box') box = new Box3(new Vector3(-8, -8, -8), new Vector3(8, 8, 8));
    // Ohne die Bildpunkte zu kennen: Ein Item ist etwa einen Block groß und wächst vom Griff aus.
    if (n.type === 'item') box = n.props.hold === 'tool' ? new Box3(new Vector3(-4, -4, -1), new Vector3(12, 12, 1)) : new Box3(new Vector3(-8, -4, -1), new Vector3(8, 12, 1));
    if (n.type === 'text') { const b = textBox(textStyle(n.props)); box = new Box3(new Vector3(...b.min), new Vector3(...b.max)).applyMatrix4(scaling([16, 16, 16])); }
    if (n.cells) { const b = cellBox(n.cells); if (b) box = blockBox(b.min, b.max); }
    if (n.type === 'plant') { const b = plantBox(n.props); box = blockBox(b.min, b.max); }
    if (n.type === 'shaft') box = blockBox([-0.5, 0, -0.5], [0.5, 1, 0.5]);
    if (n.type === 'effect') { const b = effectBox(n.props); box = blockBox(b.min, b.max); }
    if (n.type === 'clouds' || n.type === 'moon') box = blockBox([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]);
    if (n.type === 'water') box = blockBox([-0.5, -1, -0.5], [0.5, 0, 0.5]);
    if (n.type === 'stage') box = new Box3(new Vector3(-8, 0, -8), new Vector3(8, STAGE.height * 16, 8));
    if (n.type === 'plane') box = new Box3(new Vector3(-8, 0, -8), new Vector3(8, 0, 8));
    if (n.type === 'bone') { unionBone(out, n, inner); inner.multiply(bendMatrix(n)); }
    if (box) out.union(box.applyMatrix4(m.clone().scale(new Vector3(1 / 16, 1 / 16, 1 / 16))));
    for (const c of n.children) visit(c, inner);
  };
  for (const id of topLevel(doc, ids)) visit(id, frame.clone().multiply(frameMatrix(doc, doc.nodes[id].parent)));
  return out.isEmpty() ? null : out;
}

export function removeNodes(doc: Doc, ids: string[]): Doc {
  for (const id of detachable(doc, ids)) {
    const { parent } = doc.nodes[id];
    const gone = new Set(flatten(doc, [id]));
    doc = withChildren(doc, parent, childIds(doc, parent).filter((c) => c !== id));
    doc = { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([k]) => !gone.has(k))) };
  }
  return doc;
}

export function uniqueName(doc: Doc, name: string): string {
  const used = new Set(Object.values(doc.nodes).map((n) => n.name));
  if (!used.has(name)) return name;
  const base = name.replace(/ \d+$/, '');
  let i = 2;
  while (used.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

export function duplicateNodes(doc: Doc, ids: string[]): { doc: Doc; copies: string[] } {
  const copies: string[] = [];
  for (const id of detachable(doc, ids)) {
    const map = new Map(flatten(doc, [id]).map((old) => [old, newId()]));
    const nodes = { ...doc.nodes };
    for (const [old, fresh] of map) {
      // Die Kopie eines einzelnen Tierteils ist kein Teil des Tieres mehr.
      const { rig, ...plain } = doc.nodes[old], src = { ...plain, ...(rig && !doc.nodes[id].rig && { rig }) };
      nodes[fresh] = {
        ...src, id: fresh, props: { ...src.props },
        parent: old === id ? src.parent : map.get(src.parent!)!,
        children: src.children.map((c) => map.get(c)!),
      };
    }
    const copy = map.get(id)!;
    nodes[copy].name = uniqueName(doc, doc.nodes[id].name);
    const { parent } = doc.nodes[id];
    const list = [...childIds(doc, parent)];
    list.splice(list.indexOf(id) + 1, 0, copy);
    doc = withChildren({ ...doc, nodes }, parent, list);
    copies.push(copy);
  }
  return { doc, copies };
}

/** Hängt Knoten um, ohne dass sie sich in der Szene bewegen. `before: null` = ans Ende. */
export function moveNodes(doc: Doc, ids: string[], parent: string | null, before: string | null = null): Doc {
  const moving = detachable(doc, ids).filter((id) => !doc.nodes[id].rig);
  if (!moving.length || (parent && moving.some((id) => isInside(doc, parent, id)))) return doc;
  const target = childIds(doc, parent);
  let at = before ? target.indexOf(before) : -1;
  while (at >= 0 && moving.includes(target[at])) at++;
  const anchor = at >= 0 ? target[at] : undefined;

  let next = doc;
  for (const id of moving) {
    const node = doc.nodes[id];
    next = withChildren(next, node.parent, childIds(next, node.parent).filter((c) => c !== id));
    if (node.parent !== parent) {
      next = updateNode(next, id, { parent, ...localTransform(doc, parent, worldMatrix(doc, id), node.rotation) });
    }
  }
  const list = [...childIds(next, parent)];
  list.splice(anchor ? list.indexOf(anchor) : list.length, 0, ...moving);
  return withChildren(next, parent, list);
}

export function groupNodes(doc: Doc, ids: string[]): { doc: Doc; group: string | null } {
  const members = detachable(doc, ids).filter((id) => !doc.nodes[id].rig);
  if (!members.length) return { doc, group: null };
  const first = doc.nodes[members[0]];
  const parent = members.every((id) => doc.nodes[id].parent === first.parent) ? first.parent : null;
  // Drehpunkt der Gruppe = sichtbare Mitte: So dreht sich ein gruppiertes Rad sofort um seine Achse.
  const inv = frameMatrix(doc, parent).invert();
  const box = boundsOf(doc, members, inv);
  const mid = new Vector3();
  if (box) box.getCenter(mid);
  else for (const id of members) mid.addScaledVector(new Vector3().setFromMatrixPosition(worldMatrix(doc, id)).applyMatrix4(inv), 1 / members.length);
  const group = createNode('group', { name: uniqueName(doc, 'Gruppe'), position: tidyVec(localPoint(doc, parent, mid.applyMatrix4(frameMatrix(doc, parent)))) });
  return { doc: moveNodes(insertNode(doc, group, parent), members, group.id), group: group.id };
}

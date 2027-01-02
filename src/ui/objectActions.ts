import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { setCrack } from '../core/cracks';
import { cameraPose, depthOf, renderCameraId, setCameraPose } from '../core/camera';
import { figureBottom, boundsOf, isInside, isLocked, updateNode, worldMatrix, type Doc } from '../core/doc';
import { copyNodes, movable, pasteNodes, shift, turnTo, ungroup, type Clip } from '../core/clip';
import { getPose, setPoseOnGround, type Pose } from '../core/character';
import { isHeroGear } from '../core/hero';
import { NODE_DEFS, type SceneNode } from '../core/nodes';
import { useStore } from '../core/store';
import { stage } from '../render/stage';
import { surfaceBelow } from '../viewport/ground';

/** Zwischenablage. Sie gilt über alle offenen Projekte. */
export const clipboard: { clip: Clip | null; pose: Pose | null } = { clip: null, pose: null };

const state = () => useStore.getState();
const open = (d: Doc) => movable(d, state().selection).filter((id) => !isLocked(d, id));

export function copy() {
  const clip = copyNodes(state().doc, state().selection);
  if (clip) clipboard.clip = clip;
  return !!clip;
}
export function cut() {
  const { doc, selection, set, select, removeSelected } = state(), ids = open(doc);
  // Nur was sich auch entfernen lässt; sonst läge Gesperrtes doppelt vor.
  if (!ids.length) return;
  if (ids.length !== selection.length) select(ids);
  set({ cell: null });
  if (copy()) { removeSelected(); select([]); }
}
export function paste(at: Vector3 | null = null) {
  const { clip } = clipboard, { doc, selection, apply, select } = state();
  if (!clip) return;
  const next = pasteNodes(doc, clip, selection[selection.length - 1] ?? null, at);
  apply(() => next.doc);
  select(next.ids);
}
export function dissolve(id: string) {
  const next = ungroup(state().doc, id);
  state().apply(() => next.doc);
  state().select(next.ids);
}

/** Setzt jedes Objekt auf das, was unter ihm liegt: Bau, Boden oder sonst die Höhe 0. */
export function toGround() {
  const { doc, apply } = state();
  let next = doc;
  for (const id of open(doc)) {
    const box = boundsOf(doc, [id], new Matrix4());
    if (!box || NODE_DEFS[doc.nodes[id].type].isHelper) continue;
    const bottom = doc.nodes[id].type === 'character' ? figureBottom(doc, id) : box.min.y;
    // Figuren stehen auf ihren Füßen, ein breiter Hut oder ein Schwert zählt nicht mit.
    const mid = doc.nodes[id].type === 'character' ? new Vector3().setFromMatrixPosition(worldMatrix(doc, id)) : box.getCenter(new Vector3());
    next = shift(next, [id], new Vector3(0, surfaceBelow(mid.x, mid.z, box.max.y, [id]) - bottom, 0));
  }
  apply(() => next);
}

const eye = (doc: Doc) => { const cam = renderCameraId(doc); return cam ? cameraPose(doc, cam).position : stage.current?.camera.position.clone() ?? null; };
export function toCamera() {
  state().apply((d) => { const to = eye(d); return to ? open(d).filter((id) => !NODE_DEFS[d.nodes[id].type].isHelper).reduce((x, id) => turnTo(x, id, to), d) : d; });
}
const centerOf = (d: Doc, ids: string[]) => (boundsOf(d, ids, new Matrix4()) ?? new Box3().setFromCenterAndSize(new Vector3().setFromMatrixPosition(worldMatrix(d, ids[0])), new Vector3())).getCenter(new Vector3());
/** Dreht die Render-Kamera, bis die Auswahl in der Bildmitte liegt. Ihr Platz bleibt. */
export function aimCamera() {
  state().apply((d) => {
    const cam = renderCameraId(d);
    if (!cam || isLocked(d, cam)) return d;
    const { position } = cameraPose(d, cam), to = centerOf(d, state().selection);
    return to.distanceTo(position) < 1e-3 ? d : setCameraPose(d, cam, { position, quaternion: new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position, to, new Vector3(0, 1, 0))) });
  });
}
export function focusHere(point: Vector3 | null) {
  state().apply((d) => {
    const cam = renderCameraId(d);
    if (!cam || isLocked(d, cam)) return d;
    const f = depthOf(cameraPose(d, cam), point ?? centerOf(d, state().selection));
    return f > 0.1 ? updateNode(d, cam, { props: { ...d.nodes[cam].props, dof: true, focusOn: 'distance', focus: Math.min(200, Math.round(f * 1000) / 1000) } }) : d;
  });
}

const all = (d: Doc, change: (n: SceneNode) => Partial<SceneNode> | null): Doc => ({ ...d, nodes: Object.fromEntries(Object.entries(d.nodes).map(([id, n]) => [id, { ...n, ...change(n) }])) });
export const resetTurn = () => state().apply((d) => state().selection.filter((id) => !isLocked(d, id)).reduce((x, id) => updateNode(x, id, { rotation: d.nodes[id].rig?.rest[1] ?? [0, 0, 0] }), d));
export const resetSize = () => state().apply((d) => state().selection.filter((id) => !isLocked(d, id)).reduce((x, id) => updateNode(x, id, { scale: d.nodes[id].rig?.rest[2] ?? [1, 1, 1] }), d));
export const isTurned = (n: SceneNode) => n.rotation.some((v, i) => Math.abs(v - (n.rig?.rest[1][i] ?? 0)) > 1e-4);
export const isSized = (n: SceneNode) => n.scale.some((v, i) => Math.abs(v - (n.rig?.rest[2][i] ?? 1)) > 1e-4);

/** Blendet alles aus, was nicht zur Auswahl gehört. Licht und Kameras bleiben. */
export const showOnly = () => state().apply((d) => all(d, (n) => (n.parent || NODE_DEFS[n.type].isHelper || state().selection.some((id) => isInside(d, id, n.id)) ? null : { visible: false })));
export const showAll = () => state().apply((d) => all(d, (n) => (n.visible || (n.gear && !isHeroGear(d, n.id)) ? null : { visible: true })));
export const someHidden = (d: Doc) => Object.values(d.nodes).some((n) => !n.visible && (!n.gear || isHeroGear(d, n.id)));
export const setLocked = (locked: boolean) => state().apply((d) => state().selection.reduce((x, id) => updateNode(x, id, { locked }), d));

export const copyPose = (figure: string) => { clipboard.pose = getPose(state().doc, figure); };
export const pastePose = (figure: string) => { const { pose } = clipboard; if (pose) state().apply((d) => setPoseOnGround(d, figure, pose)); };

export const removeBlock = (id: string, key: string) => state().apply((d) => { const { [key]: _, ...cells } = d.nodes[id].cells!; return updateNode(d, id, { cells, cracks: setCrack(d.nodes[id].cracks, key, null) }); });
export const buildWith = (id: string, key: string) => state().set({ building: id, cell: null, build: { ...state().build, mode: 'add', block: state().doc.nodes[id].cells![key] } });

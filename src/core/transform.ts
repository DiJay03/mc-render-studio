import { Matrix4, Quaternion, Vector3 } from 'three';
import { flatten, frameMatrix, isLocked, jointScale, localPoint, topLevel, updateNode, worldMatrix, type Doc } from './doc';
import { degFromQuat, quatFromDeg, safeScale, tidyVec } from './math';
import { NODE_DEFS, type SceneNode, type Vec3 } from './nodes';

export interface GizmoPose { position: Vector3; quaternion: Quaternion; scale: Vector3 }
export type GizmoMode = 'translate' | 'rotate' | 'scale';

/** Modellteile wachsen aus ihrer sichtbaren Mitte: Ihr Drehpunkt liegt in Blockbench oft weit daneben. */
const anchor = ({ cube }: SceneNode) => (cube ? new Vector3(...cube.min).add(new Vector3(...cube.max)).divideScalar(32) : new Vector3());

/** Wo der Gizmo für diesen Knoten sitzt. Gedreht wird immer um den Drehpunkt. */
export const gizmoPoint = (doc: Doc, id: string, mode: GizmoMode) =>
  (mode === 'rotate' ? new Vector3() : anchor(doc.nodes[id])).applyMatrix4(worldMatrix(doc, id));

/** Was der Gizmo wirklich verändert. Beim Verschieben und Drehen nimmt der Torso Kopf und Arme mit,
 *  seine Größe erben sie aber nicht: Dann zählt jedes ausgewählte Körperteil selbst. */
export function gizmoTargets(doc: Doc, ids: string[], mode: GizmoMode): string[] {
  const top = topLevel(doc, ids);
  if (mode === 'scale') {
    const set = new Set(ids), all = new Set(top);
    for (const id of flatten(doc)) {
      const n = doc.nodes[id];
      if (set.has(id) && n.type === 'bone' && n.parent && all.has(n.parent) && doc.nodes[n.parent].type === 'bone') all.add(id);
    }
    return [...all].filter((id) => !isLocked(doc, id));
  }
  return top.filter((id) => !isLocked(doc, id));
}

/** Ändert die Größe. `at` ist die Weltposition, an der der Ankerpunkt danach liegt; ohne Angabe bleibt er stehen. */
export function setScale(doc: Doc, id: string, scale: Vec3, at = gizmoPoint(doc, id, 'scale')): Doc {
  const node = doc.nodes[id], next = safeScale(tidyVec(scale)), by = jointScale(doc, node.parent);
  const offset = anchor(node).multiply(new Vector3(...next)).applyQuaternion(quatFromDeg(node.rotation));
  const p = at.clone().applyMatrix4(frameMatrix(doc, node.parent).invert()).sub(offset);
  return updateNode(doc, id, { scale: next, position: tidyVec(p.toArray().map((v, i) => v / by[i]) as Vec3) });
}

/** Überträgt eine Gizmo-Bewegung auf alle ausgewählten Objekte.
 *  `base` ist der Stand bei Beginn der Bewegung, so summieren sich keine Rundungsfehler auf. */
export function applyGizmo(
  base: Doc, ids: string[], mode: GizmoMode, start: GizmoPose, now: GizmoPose,
): Doc {
  const mat = (p: GizmoPose) => new Matrix4().compose(p.position, p.quaternion, p.scale);
  const delta = mat(now).multiply(mat(start).invert());
  const turn = now.quaternion.clone().multiply(start.quaternion.clone().invert());
  let doc = base;
  for (const id of gizmoTargets(base, ids, mode)) {
    const node = base.nodes[id], bone = node.type === 'bone';
    if (mode === 'scale') {
      const f = now.scale.toArray(), scale = node.scale.map((n, i) => n * f[i]) as Vec3;
      // Körperteile wachsen in ihrem Gelenk, auch wenn mehrere ausgewählt sind.
      if (bone) doc = updateNode(doc, id, { scale: safeScale(tidyVec(scale)) });
      else doc = setScale(doc, id, NODE_DEFS[node.type].scalable ? scale : node.scale, gizmoPoint(base, id, mode).applyMatrix4(delta));
      continue;
    }
    const worldPos = new Vector3().setFromMatrixPosition(worldMatrix(base, id)).applyMatrix4(delta);
    const position = bone && mode === 'rotate' ? node.position : tidyVec(localPoint(base, node.parent, worldPos));
    if (mode === 'translate') doc = updateNode(doc, id, { position });
    if (mode === 'rotate') {
      const pq = new Quaternion(), q = new Quaternion(), v = new Vector3(), s = new Vector3();
      frameMatrix(base, node.parent).decompose(v, pq, s);
      worldMatrix(base, id).decompose(v, q, s);
      const local = pq.invert().multiply(turn.clone().multiply(q));
      doc = updateNode(doc, id, { position, rotation: degFromQuat(local, node.rotation) });
    }
  }
  return doc;
}

import { Box3, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { boundsOf, flatten, localTransform, updateNode, worldMatrix, type Doc } from './doc';
import { NODE_DEFS, type PropValue, type Vec3 } from './nodes';
import type { Preset } from './preset';

/** Kamera, aus der gerendert wird. */
export function renderCameraId(doc: Doc): string | null {
  if (doc.nodes[doc.output.camera]?.type === 'camera') return doc.output.camera;
  return flatten(doc).find((id) => doc.nodes[id].type === 'camera') ?? null;
}

export interface Pose { position: Vector3; quaternion: Quaternion }

export function cameraPose(doc: Doc, id: string): Pose {
  const position = new Vector3(), quaternion = new Quaternion();
  worldMatrix(doc, id).decompose(position, quaternion, new Vector3());
  return { position, quaternion };
}

export function setCameraPose(doc: Doc, id: string, pose: Pose): Doc {
  const world = new Matrix4().compose(pose.position, pose.quaternion, new Vector3(1, 1, 1));
  const { position, rotation } = localTransform(doc, doc.nodes[id].parent, world, doc.nodes[id].rotation);
  return updateNode(doc, id, { position, rotation });
}

export const forwardOf = (q: Quaternion) => new Vector3(0, 0, -1).applyQuaternion(q);
/** Entfernung entlang der Blickrichtung. Das ist das Maß für die Schärfeebene. */
export const depthOf = (pose: Pose, point: Vector3) => point.clone().sub(pose.position).dot(forwardOf(pose.quaternion));

export function makeCamera(doc: Doc, id: string): PerspectiveCamera {
  const cam = new PerspectiveCamera(doc.nodes[id].props.fov as number, doc.output.width / doc.output.height, 0.05, 500);
  const pose = cameraPose(doc, id);
  cam.position.copy(pose.position);
  cam.quaternion.copy(pose.quaternion);
  cam.updateMatrixWorld();
  return cam;
}

/** Vertikaler Blickwinkel, bei dem `part` des ursprünglichen Bildes die volle Höhe füllt. */
export const scaleFov = (fov: number, part: number) =>
  MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(fov) / 2) * part));

/* ---------- Tiefenschärfe ---------- */

export interface Lens { focus: number; radius: number }

const heads = (doc: Doc) => flatten(doc).filter((id) => doc.nodes[id].type === 'bone' && doc.nodes[id].props.part === 'head');

export function focusDistance(doc: Doc, id: string): number {
  const { focusOn, focus } = doc.nodes[id].props;
  if (focusOn !== 'face') return focus as number;
  const pose = cameraPose(doc, id), look = forwardOf(pose.quaternion);
  let best = { off: Infinity, depth: focus as number };
  for (const h of heads(doc)) {
    // Mitte des Gesichts: 4 Pixel über und 4 Pixel vor dem Halsgelenk.
    const face = new Vector3(0, 0.25, 0.25).applyMatrix4(worldMatrix(doc, h));
    const depth = depthOf(pose, face), off = face.sub(pose.position).angleTo(look);
    if (depth > 0.05 && off < best.off) best = { off, depth };
  }
  return best.depth;
}

export function lensOf(doc: Doc, id: string): Lens | null {
  const { dof, aperture } = doc.nodes[id].props;
  return dof && (aperture as number) > 0 ? { focus: focusDistance(doc, id), radius: aperture as number } : null;
}

/* ---------- Bewegen in der Kamera-Ansicht ---------- */

/** Worum es im Bild geht: Figuren samt den Modellen, die sie berühren (etwa ein Fahrrad). Weiter entfernte Modelle sind Kulisse.
 *  Ohne Figur zählen alle Modelle. Nur ohne beides zählen Würfel, Items und Schrift, denn die sind meist Beiwerk. */
export function subjectBounds(doc: Doc): Box3 {
  const shown: string[] = [];
  const visit = (id: string) => {
    const n = doc.nodes[id];
    if (!n.visible) return;
    if (['character', 'model', 'box', 'item', 'text', 'cube'].includes(n.type)) shown.push(id); else n.children.forEach(visit);
  };
  doc.roots.forEach(visit);
  let main = shown.filter((id) => !['box', 'item', 'text'].includes(doc.nodes[id].type));
  const figures = main.filter((id) => doc.nodes[id].type === 'character').flatMap((id) => boundsOf(doc, [id], new Matrix4()) ?? []);
  if (figures.length) main = main.filter((id) => {
    const box = doc.nodes[id].type === 'character' ? null : boundsOf(doc, [id], new Matrix4());
    return !box || figures.some((f) => f.intersectsBox(box));
  });
  if (main.length) shown.splice(0, shown.length, ...main);
  return (shown.length ? boundsOf(doc, shown, new Matrix4()) : null) ?? new Box3(new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 2, 0.5));
}

const centers = new WeakMap<Doc, Vector3>();
/** Mitte des Motivs. Lampen mit „Zielt auf Figur“ fragen sie oft ab. */
export function subjectCenter(doc: Doc): Vector3 {
  let c = centers.get(doc);
  if (!c) centers.set(doc, (c = subjectBounds(doc).getCenter(new Vector3())));
  return c;
}

/** Zielpunkt einer Lampe in ihren eigenen Koordinaten. */
export function aimOf(doc: Doc, id: string): Vector3 {
  const ahead = new Vector3(0, 0, -1);
  if (!doc.nodes[id].props.aim) return ahead;
  const at = subjectCenter(doc).clone().applyMatrix4(worldMatrix(doc, id).invert());
  return at.length() > 0.01 ? at : ahead;
}

export const pivotDistance = (doc: Doc, pose: Pose) => Math.max(0.5, depthOf(pose, subjectCenter(doc)));

/** Dreht um den Punkt in Entfernung `distance` vor der Kamera. Eine Neigung zur Seite bleibt erhalten. */
export function orbitPose(pose: Pose, distance: number, yaw: number, pitch: number): Pose {
  const look = forwardOf(pose.quaternion);
  const pivot = pose.position.clone().addScaledVector(look, distance);
  const side = new Vector3().crossVectors(look, new Vector3(0, 1, 0));
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0).applyQuaternion(pose.quaternion);
  const up = Math.asin(MathUtils.clamp(look.y, -1, 1)), limit = MathUtils.degToRad(89);
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
    .multiply(new Quaternion().setFromAxisAngle(side.normalize(), MathUtils.clamp(up + pitch, Math.min(up, -limit), Math.max(up, limit)) - up));
  const quaternion = turn.multiply(pose.quaternion).normalize();
  return { quaternion, position: pivot.addScaledVector(forwardOf(quaternion), -distance) };
}

export const movePose = (pose: Pose, x: number, y: number, forward: number): Pose =>
  ({ quaternion: pose.quaternion, position: pose.position.clone().add(new Vector3(x, y, -forward).applyQuaternion(pose.quaternion)) });

/* ---------- Presets ---------- */

/** Einstellung relativ zum Motiv. Winkel in Grad, `yaw` 0 = von vorne auf die Figur, positiv = von ihrer linken Seite. */
interface Shot { kind: 'shot'; yaw: number; pitch: number; roll: number; fov: number; on: 'all' | 'head' }
const SAVED = ['fov', 'dof', 'focusOn', 'focus', 'aperture'] as const;
interface Fixed { kind: 'fixed'; position: Vec3; rotation: Vec3; props: Record<string, PropValue> }
export type CameraPreset = Shot | Fixed;

const shot = (name: string, yaw: number, pitch: number, fov: number, on: Shot['on'] = 'all', roll = 0): Preset<CameraPreset> =>
  ({ name, value: { kind: 'shot', yaw, pitch, roll, fov, on } });
export const BUILTIN_SHOTS: Preset<CameraPreset>[] = [
  shot('Vorne', 0, 4, 30), shot('Halbprofil', 32, 10, 30), shot('Seite', 90, 4, 30), shot('Held', 24, -10, 55),
  shot('Porträt', 24, 4, 25, 'head'), shot('Von oben', 35, 40, 30), shot('Gekippt', 28, 2, 45, 'all', 12),
];

export function getCameraPreset(doc: Doc, id: string): CameraPreset {
  const n = doc.nodes[id];
  return { kind: 'fixed', position: n.position, rotation: n.rotation, props: Object.fromEntries(SAVED.map((k) => [k, n.props[k]])) };
}

export function applyCameraPreset(doc: Doc, id: string, p: CameraPreset): Doc {
  const n = doc.nodes[id];
  if (p.kind === 'fixed') return updateNode(doc, id, { position: p.position, rotation: p.rotation, props: { ...n.props, ...p.props } });

  const figure = flatten(doc).find((x) => doc.nodes[x].type === 'character');
  const box = subjectBounds(doc);
  if (p.on === 'head' && figure) {
    const face = boundsOf(doc, [heads(doc)[0]], new Matrix4())!;
    const size = face.getSize(new Vector3());
    // Etwas Schulter gehört zum Porträt.
    box.copy(face.expandByVector(size.clone().multiplyScalar(0.12)));
    box.min.y -= size.y * 0.35;
  }
  const front = new Vector3(0, 0, 1);
  if (figure) front.transformDirection(worldMatrix(doc, figure)).setY(0);
  const yaw = MathUtils.degToRad(p.yaw) + (front.lengthSq() > 1e-6 ? Math.atan2(front.x, front.z) : 0);
  const quaternion = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -MathUtils.degToRad(p.pitch)))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(p.roll)));

  // So nah heran, dass alle Ecken mit etwas Rand ins Bild passen.
  const tanV = Math.tan(MathUtils.degToRad(p.fov) / 2) * 0.88, tanH = (tanV * doc.output.width) / doc.output.height;
  const center = box.getCenter(new Vector3()), inverse = quaternion.clone().invert();
  let distance = 0.3;
  for (let i = 0; i < 8; i++) {
    const c = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center).applyQuaternion(inverse);
    distance = Math.max(distance, c.z + Math.abs(c.x) / tanH, c.z + Math.abs(c.y) / tanV);
  }
  const position = center.addScaledVector(forwardOf(quaternion), -distance);
  doc = setCameraPose(doc, id, { position, quaternion });
  return updateNode(doc, id, { props: { ...n.props, fov: p.fov } });
}

/** Gespeicherte Presets sind immer feste Kamerastellungen. */
export function readCameraPreset(v: unknown): CameraPreset | null {
  const o = v as Partial<Fixed> | null;
  const vec = (x: unknown) => Array.isArray(x) && x.length === 3 && x.every(Number.isFinite);
  if (typeof o !== 'object' || o === null || o.kind !== 'fixed' || !vec(o.position) || !vec(o.rotation) || typeof o.props !== 'object' || !o.props) return null;
  const props: Record<string, PropValue> = {};
  for (const f of NODE_DEFS.camera.fields) {
    const x = o.props[f.key];
    if (f.kind === 'number' && typeof x === 'number' && Number.isFinite(x)) props[f.key] = MathUtils.clamp(x, f.min, f.max);
    else if (f.kind === 'bool' && typeof x === 'boolean') props[f.key] = x;
    else if (f.kind === 'choice' && f.options.some((c) => c.value === x)) props[f.key] = x!;
    else return null;
  }
  return { kind: 'fixed', position: o.position as Vec3, rotation: o.rotation as Vec3, props };
}

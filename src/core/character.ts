import { BEND_PARTS, MAX_BEND, type BendPart } from './bend';
import { figureBottom, frameMatrix, insertNode, updateNode, type Doc } from './doc';
import { tidyVec } from './math';
import { Matrix4, Vector3 } from 'three';
import { createNode, type SceneNode, type Vec3 } from './nodes';
import { PART_DEFS, PARTS, type Part } from './skin';

/** Drehung je Körperteil und wie weit Gelenke gebeugt sind, in Grad. */
export type Pose = Record<Part, Vec3> & { bend: Record<BendPart, number> };

export const pivotOf = (part: Part) => PART_DEFS[part].pivot.map((n) => n / 16) as Vec3;

/** Figur samt Knochen. Kopf und Arme hängen am Torso, damit sie beim Vorbeugen mitgehen. */
export function insertCharacter(doc: Doc, over: Partial<SceneNode> = {}): { doc: Doc; id: string } {
  const root = createNode('character', over);
  doc = insertNode(doc, root);
  const bone = (part: Part, parent: string) => {
    const node = createNode('bone', { name: PART_DEFS[part].label, position: pivotOf(part), props: { part } });
    doc = insertNode(doc, node, parent);
    return node.id;
  };
  const body = bone('body', root.id);
  for (const part of PARTS) if (part !== 'body') bone(part, PART_DEFS[part].parent === 'body' ? body : root.id);
  return { doc, id: root.id };
}

/** Die Figur, zu der ein Knochen gehört. */
export function characterOf(doc: Doc, id: string): SceneNode | null {
  for (let n: SceneNode | undefined = doc.nodes[id]; n; n = n.parent ? doc.nodes[n.parent] : undefined) {
    if (n.type === 'character') return n;
    if (n.type !== 'bone') return null;
  }
  return null;
}

export function bonesOf(doc: Doc, characterId: string): Partial<Record<Part, string>> {
  const out: Partial<Record<Part, string>> = {};
  const scan = (id: string) => {
    for (const c of doc.nodes[id].children) {
      const n = doc.nodes[c];
      if (n.type !== 'bone') continue;
      out[n.props.part as Part] = c;
      scan(c);
    }
  };
  scan(characterId);
  return out;
}

export function getPose(doc: Doc, characterId: string): Pose {
  const bones = bonesOf(doc, characterId);
  return {
    ...Object.fromEntries(PARTS.map((p) => [p, bones[p] ? doc.nodes[bones[p]].rotation : [0, 0, 0]])) as Record<Part, Vec3>,
    bend: Object.fromEntries(BEND_PARTS.map((p) => [p, bones[p] ? doc.nodes[bones[p]].props.bend : 0])) as Pose['bend'],
  };
}

export function setPose(doc: Doc, characterId: string, pose: Pose): Doc {
  const bones = bonesOf(doc, characterId);
  for (const p of PARTS) if (bones[p]) {
    const { props } = doc.nodes[bones[p]];
    doc = updateNode(doc, bones[p], { rotation: pose[p], props: { ...props, bend: p === 'head' ? 0 : pose.bend[p] } });
  }
  return doc;
}

/** Hebt oder senkt die Figur, bis ihr tiefster Punkt auf der Höhe `y` liegt. */
export function standAt(doc: Doc, characterId: string, y: number): Doc {
  const lift = y - figureBottom(doc, characterId), { parent, position } = doc.nodes[characterId];
  if (!Number.isFinite(lift) || Math.abs(lift) < 1e-6) return doc;
  const by = new Vector3(0, lift, 0).applyMatrix4(new Matrix4().extractRotation(frameMatrix(doc, parent)).invert());
  const size = new Vector3().setFromMatrixScale(frameMatrix(doc, parent));
  return updateNode(doc, characterId, { position: tidyVec(position.map((v, i) => v + by.getComponent(i) / size.getComponent(i)) as Vec3) });
}

/** Wechselt die Pose so, dass die Figur weder einsinkt noch schwebt: Ihr tiefster Punkt bleibt auf derselben Höhe. */
export const setPoseOnGround = (doc: Doc, characterId: string, pose: Pose): Doc =>
  // Sitzt sie auf einem Fahrrad oder in einer Gruppe, bestimmt das ihren Platz.
  (doc.nodes[characterId].parent ? setPose(doc, characterId, pose) : standAt(setPose(doc, characterId, pose), characterId, figureBottom(doc, characterId)));

/** Tauscht die ganze Haltung seitenverkehrt: Drehung, Versatz und Größe. */
export function mirrorFigure(doc: Doc, characterId: string): Doc {
  const bones = bonesOf(doc, characterId), before = doc;
  doc = setPose(doc, characterId, mirrorPose(getPose(doc, characterId)));
  const other: Partial<Record<Part, Part>> = { armR: 'armL', armL: 'armR', legR: 'legL', legL: 'legR' };
  for (const p of PARTS) {
    const from = bones[other[p] ?? p];
    if (!bones[p] || !from) continue;
    const { position: [x, y, z], scale } = before.nodes[from];
    doc = updateNode(doc, bones[p], { position: [x && -x, y, z], scale });
  }
  return doc;
}

const REST_SCALE: Vec3 = [1, 1, 1];
export const isReshaped = (n: SceneNode) =>
  n.scale.some((v) => v !== 1) || pivotOf(n.props.part as Part).some((v, i) => Math.abs(v - n.position[i]) > 1e-6);

/** Setzt Versatz und Größe aller Körperteile zurück. Die Pose bleibt. */
export function resetShape(doc: Doc, characterId: string): Doc {
  for (const [part, id] of Object.entries(bonesOf(doc, characterId))) doc = updateNode(doc, id, { position: pivotOf(part as Part), scale: REST_SCALE });
  return doc;
}

export function mirrorPose(pose: Pose): Pose {
  const flip = ([x, y, z]: Vec3): Vec3 => [x, y && -y, z && -z];
  return { head: flip(pose.head), body: flip(pose.body), armR: flip(pose.armL), armL: flip(pose.armR), legR: flip(pose.legL), legL: flip(pose.legR),
    bend: { body: pose.bend.body, armR: pose.bend.armL, armL: pose.bend.armR, legR: pose.bend.legL, legL: pose.bend.legR } };
}

const pose = (p: Partial<Record<Part, Vec3>>, bend: Partial<Pose['bend']> = {}): Pose => ({
  head: [0, 0, 0], body: [0, 0, 0], armR: [0, 0, 0], armL: [0, 0, 0], legR: [0, 0, 0], legL: [0, 0, 0], ...p,
  bend: { body: 0, armR: 0, armL: 0, legR: 0, legL: 0, ...bend },
});

/** x < 0 schwingt Gliedmaßen nach vorn, z hebt sie seitlich (rechts negativ, links positiv). */
export const BUILTIN_POSES: { name: string; pose: Pose }[] = [
  { name: 'Neutral', pose: pose({}) },
  { name: 'Lässig', pose: pose({ head: [4, -14, 0], body: [0, 6, 0], armR: [10, 0, -6], armL: [-12, 0, 6], legR: [-8, 6, -3], legL: [8, -8, 4] }) },
  { name: 'Gehen', pose: pose({ armR: [32, 0, -4], armL: [-32, 0, 4], legR: [-28, 0, 0], legL: [28, 0, 0] }) },
  { name: 'Rennen', pose: pose({ head: [-14, 0, 0], body: [18, -8, 0], armR: [58, 0, -12], armL: [-95, 0, 14], legR: [-68, 0, 0], legL: [58, 0, 0] }) },
  { name: 'Freudensprung', pose: pose({ head: [-4, 12, -8], body: [4, -8, 6], armR: [-14, 0, -52], armL: [-18, 0, 140], legR: [-62, 14, 0], legL: [12, 0, 4] }) },
  { name: 'Winken', pose: pose({ head: [0, -8, 6], armR: [-10, 0, -152], armL: [6, 0, 8], legL: [0, 0, 3], legR: [0, 0, -3] }) },
  { name: 'Sitzen', pose: pose({ armR: [-32, 0, -4], armL: [-32, 0, 4], legR: [-86, 12, 0], legL: [-86, -12, 0] }) },
  { name: 'Radfahren', pose: pose({ head: [-6, 0, 0], body: [8, 0, 0], armR: [-54, 0, 0], armL: [-54, 0, 0], legR: [-48, 0, -9], legL: [-10, 0, 9] }) },
  { name: 'Kampfbereit', pose: pose({ head: [4, 28, 0], body: [8, -28, 0], armR: [-72, 18, 0], armL: [-48, -22, 14], legR: [22, -14, -5], legL: [-24, -14, 5] }) },
  { name: 'Schleichen', pose: pose({ head: [-24, 6, 0], body: [20, 0, 0], armR: [-14, 0, -6], armL: [4, 0, 8], legR: [-50, 4, -3], legL: [-22, -4, 3] }, { body: 10, armR: 42, armL: 30, legR: 62, legL: 58 }) },
  { name: 'Sprinten', pose: pose({ head: [-18, 0, 0], body: [18, -12, 0], armR: [52, 0, -10], armL: [-46, 0, 8], legR: [-78, 0, 0], legL: [34, 0, 0] }, { body: 8, armR: 85, armL: 95, legR: 72, legL: 48 }) },
  { name: 'Graben', pose: pose({ head: [6, 14, 0], body: [16, -16, 0], armR: [-46, -14, 0], armL: [-62, 34, 0], legR: [-40, 6, -4], legL: [18, -4, 5] }, { body: 20, armR: 18, armL: 34, legR: 42, legL: 16 }) },
  { name: 'Angreifen', pose: pose({ head: [2, 22, 0], body: [6, -26, 0], armR: [-105, 15, 0], armL: [-34, 0, 22], legR: [26, -8, -4], legL: [-52, 6, 4] }, { body: -8, armR: 35, armL: 72, legR: 14, legL: 46 }) },
  { name: 'Bogen spannen', pose: pose({ head: [0, 0, 0], body: [0, 0, 0], armR: [-90, 6, 0], armL: [-90, -53, 0], legR: [4, 6, -3], legL: [-6, -4, 4] }) },
  { name: 'Armbrust zielen', pose: pose({ armR: [-88, 14, 0], armL: [-84, -36, 0], legR: [6, 6, -3], legL: [-8, -4, 4] }) },
  { name: 'Zeigen', pose: pose({ head: [0, -14, 0], body: [0, 10, 0], armR: [-90, 12, 0], armL: [14, 0, 40], legR: [0, 0, -4], legL: [2, -8, 5] }, { armL: 12 }) },
  { name: 'Jubeln', pose: pose({ head: [-14, 0, 4], body: [-4, 0, 0], armR: [-8, 0, -146], armL: [-8, 0, 146], legR: [-6, 0, -8], legL: [4, 0, 8] }, { armR: 16, armL: 16, legR: 10 }) },
  // Rechts stützt, links am Kinn: So steckt nichts im Gesicht, was die Figur rechts hält.
  { name: 'Nachdenken', pose: pose({ head: [12, 12, -4], armR: [-24, 20, 0], armL: [-52, -30, 0], legR: [-6, 8, -4], legL: [0, -4, 3] }, { body: 4, armR: 50, armL: 108 }) },
  { name: 'Knien', pose: pose({ head: [6, 0, 0], body: [6, 0, 0], armR: [-44, 0, -4], armL: [6, 0, 8], legR: [-88, 0, -2], legL: [2, 0, 3] }, { armR: 30, armL: 14, legR: 88, legL: 90 }) },
  { name: 'Klettern', pose: pose({ head: [-24, 0, 0], body: [4, 0, 0], armR: [-164, 0, -8], armL: [-116, 0, 10], legR: [-78, 0, -6], legL: [-10, 0, 4] }, { armR: 14, armL: 68, legR: 92, legL: 24 }) },
  { name: 'Schwimmen', pose: pose({ head: [-68, 0, 0], body: [76, 0, 0], armR: [-172, 0, -8], armL: [24, 0, 12], legR: [66, 0, -3], legL: [88, 0, 3] }, { body: -8, armR: 10, armL: 24, legR: 10, legL: 24 }) },
  { name: 'Fliegen', pose: pose({ head: [-46, 0, 0], body: [64, 0, 0], armR: [16, 0, -64], armL: [16, 0, 64], legR: [70, 0, -7], legL: [76, 0, 7] }, { body: -10, legR: 6, legL: 14 }) },
  { name: 'T-Pose', pose: pose({ armR: [0, 0, -90], armL: [0, 0, 90] }) },
];

/** Posen aus älteren Versionen kennen noch keine Gelenke. */
const readBend = (v: any) => Object.fromEntries(BEND_PARTS.map((p) => [p, Number.isFinite(v?.[p]) ? Math.min(MAX_BEND, Math.max(-MAX_BEND, v[p])) : 0])) as Pose['bend'];

/** Prüft fremde Daten (Browser-Speicher, importierte Datei). */
export function readPoses(data: unknown): { name: string; pose: Pose }[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((e) => {
    const ok = e && typeof e.name === 'string' && e.name.trim() && e.pose && PARTS.every((p) => {
      const v = e.pose[p];
      return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    });
    return ok ? [{ name: e.name.trim(), pose: { ...(Object.fromEntries(PARTS.map((p) => [p, [...e.pose[p]]])) as Record<Part, Vec3>), bend: readBend(e.pose.bend) } }] : [];
  });
}

import { Matrix4, Quaternion, Vector3 } from 'three';
import { bonesOf, characterOf } from './character';
import { boundsOf, insertNode, moveNodes, uniqueName, updateNode, worldMatrix, type Doc } from './doc';
import { jointsOf, ownerOf } from './mobRig';
import { degFromQuat } from './math';
import type { SceneNode, Vec3 } from './nodes';
import { partBox, type Part } from './skin';

/** Feste Plätze an einer Figur. Der Drehpunkt des Objekts landet genau dort. */
export const SLOTS = {
  handR: { label: 'Rechte Hand', part: 'armR' },
  handL: { label: 'Linke Hand', part: 'armL' },
  head: { label: 'Kopf', part: 'head' },
  back: { label: 'Rücken', part: 'body' },
} satisfies Record<string, { label: string; part: Part }>;
export type Slot = keyof typeof SLOTS;

/** Die Spitze eines schräg gezeichneten Werkzeugs zeigt nach vorn, seine flache Seite nach außen, die Klinge einer Axt nach unten. */
const TOOL_IN_HAND = degFromQuat(new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(new Vector3(0, 1, 1).normalize(), new Vector3(0, -1, 1).normalize(), new Vector3(1, 0, 0)),
));

/** Eine Armbrust zeigt in dieselbe Richtung, liegt aber waagerecht. */
const CROSSBOW_IN_HAND = degFromQuat(new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(new Vector3(-1, 1, 0).normalize(), new Vector3(-1, -1, 0).normalize(), new Vector3(0, 0, 1)),
));
const turnFor = (hold: unknown): Vec3 | null => (hold === 'tool' || hold === 'bow' ? TOOL_IN_HAND : hold === 'crossbow' ? CROSSBOW_IN_HAND : null);

export function attachTo(doc: Doc, id: string, characterId: string, slot: Slot): Doc {
  const part = SLOTS[slot].part;
  const bone = bonesOf(doc, characterId)[part];
  if (!bone) return doc;
  const moved = moveNodes(doc, [id], bone);
  if (moved.nodes[id].parent !== bone) return doc;
  const { min, size } = partBox(part, doc.nodes[characterId].props.model === 'slim');
  const at = { handR: [0.5, 0.12, 0.5], handL: [0.5, 0.12, 0.5], head: [0.5, 1, 0.5], back: [0.5, 0.5, 0] }[slot];
  const { type, props } = doc.nodes[id];
  const turn = type === 'item' ? turnFor(props.hold) : null;
  if (turn && slot !== 'head') {
    // Etwas höher in der Faust, sonst schaut der Stiel unten heraus.
    if (slot !== 'back') return updateNode(moved, id, { position: min.map((m, i) => (m + size[i] * [0.5, 0.17, 0.5][i]) / 16) as Vec3, rotation: turn });
    // Auf dem Rücken: Griff über der rechten Schulter, Spitze nach links unten.
    return updateNode(moved, id, { position: [-0.22, 0.72, -(2.5 + (props.thickness as number) / 2) / 16], rotation: [180, 0, 0] });
  }
  return updateNode(moved, id, {
    position: min.map((m, i) => (m + size[i] * at[i]) / 16) as Vec3,
    // Was aufrecht modelliert ist (Schwert, Fackel), zeigt in der Hand nach vorn.
    rotation: slot === 'back' || slot === 'head' ? [0, 0, 0] : [90, 0, 0],
  });
}

/** Legt ein Item wieder richtig in die Hand, in der es schon liegt. */
export function regrip(doc: Doc, id: string): Doc {
  const { parent } = doc.nodes[id];
  const figure = parent && doc.nodes[parent].type === 'bone' && characterOf(doc, parent);
  const slot = figure && (Object.keys(SLOTS) as Slot[]).find((s) => SLOTS[s].part === doc.nodes[parent].props.part);
  return figure && slot ? attachTo(doc, id, figure.id, slot) : doc;
}

/** Ein Tier nimmt es in die Hand, sonst ins Maul. Ist ein Körperteil ausgewählt, kommt es dorthin. */
function giveToMob(doc: Doc, id: string, target: string): Doc {
  const mob = ownerOf(doc, target);
  if (!mob) return doc;
  const joints = jointsOf(doc, mob), named = (r: RegExp) => joints.find((j) => r.test(j.rig!.key)), on = doc.nodes[target].rig ? (doc.nodes[target].type === 'cube' ? doc.nodes[doc.nodes[target].parent!] : doc.nodes[target]) : named(/(^|\/)right_arm$/) ?? named(/(^|\/)(real_)?head$/) ?? joints[0];
  if (!on) return doc;
  const box = boundsOf(doc, on.children.filter((c) => doc.nodes[c].type === 'cube'), worldMatrix(doc, on.id).invert()), arm = /arm$/.test(on.rig!.key), moved = moveNodes(doc, [id], on.id);
  if (!box || moved.nodes[id].parent !== on.id) return doc;
  const at = (i: number, k: number) => box.min.getComponent(i) + (box.max.getComponent(i) - box.min.getComponent(i)) * k;
  return updateNode(moved, id, { position: (arm ? [at(0, 0.5), at(1, 0.17), at(2, 0.5)] : [at(0, 0.5), at(1, 0.15), at(2, 1)]) as Vec3, rotation: arm && turnFor(doc.nodes[id].props.hold) ? turnFor(doc.nodes[id].props.hold)! : arm ? [90, 0, 0] : [0, 0, 0], scale: [1, 1, 1] });
}

/** Neues Item: Gehört `target` zu einer Figur, kommt es in deren Hand, am liebsten in eine freie. */
export function placeItem(doc: Doc, node: SceneNode, target: string | null): Doc {
  doc = insertNode(doc, { ...node, name: uniqueName(doc, node.name) });
  const figure = target && doc.nodes[target] ? characterOf(doc, target) : null;
  if (!figure) return target && doc.nodes[target] ? giveToMob(doc, node.id, target) : doc;
  const bones = bonesOf(doc, figure.id);
  const full = (part: Part) => !!bones[part] && doc.nodes[bones[part]].children.some((c) => ['item', 'model'].includes(doc.nodes[c].type));
  const slot: Slot = target === bones.armL ? 'handL' : target === bones.armR || !full('armR') || full('armL') ? 'handR' : 'handL';
  return attachTo(doc, node.id, figure.id, slot);
}

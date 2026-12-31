import { Matrix4, Quaternion, Vector3 } from 'three';
import { bonesOf, characterOf } from './character';
import { insertNode, moveNodes, uniqueName, updateNode, type Doc } from './doc';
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

export function attachTo(doc: Doc, id: string, characterId: string, slot: Slot): Doc {
  const part = SLOTS[slot].part;
  const bone = bonesOf(doc, characterId)[part];
  if (!bone) return doc;
  const moved = moveNodes(doc, [id], bone);
  if (moved.nodes[id].parent !== bone) return doc;
  const { min, size } = partBox(part, doc.nodes[characterId].props.model === 'slim');
  const at = { handR: [0.5, 0.12, 0.5], handL: [0.5, 0.12, 0.5], head: [0.5, 1, 0.5], back: [0.5, 0.5, 0] }[slot];
  const { type, props } = doc.nodes[id];
  if (type === 'item' && props.hold === 'tool' && slot !== 'head') {
    // Etwas höher in der Faust, sonst schaut der Stiel unten heraus.
    if (slot !== 'back') return updateNode(moved, id, { position: min.map((m, i) => (m + size[i] * [0.5, 0.17, 0.5][i]) / 16) as Vec3, rotation: TOOL_IN_HAND });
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

/** Neues Item: Gehört `target` zu einer Figur, kommt es in deren Hand, am liebsten in eine freie. */
export function placeItem(doc: Doc, node: SceneNode, target: string | null): Doc {
  doc = insertNode(doc, { ...node, name: uniqueName(doc, node.name) });
  const figure = target && doc.nodes[target] ? characterOf(doc, target) : null;
  if (!figure) return doc;
  const bones = bonesOf(doc, figure.id);
  const full = (part: Part) => !!bones[part] && doc.nodes[bones[part]].children.some((c) => ['item', 'model'].includes(doc.nodes[c].type));
  const slot: Slot = target === bones.armL ? 'handL' : target === bones.armR || !full('armR') || full('armL') ? 'handR' : 'handL';
  return attachTo(doc, node.id, figure.id, slot);
}

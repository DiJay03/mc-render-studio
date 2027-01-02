import { Matrix4, Vector3 } from 'three';
import type { Direction } from './bbmodel';
import { CORNERS } from './cubeGeometry';
import type { Doc } from './doc';
import { quatFromDeg } from './math';
import { jointsOf } from './mobRig';
import type { SceneNode, Vec3 } from './nodes';
import type { PixelImage } from './pixels';

/** Der Kopf eines Tieres, gerade von vorn und von beiden Seiten gesehen. Maße in Modellpixeln, x nach rechts und y nach unten.
 *  `right` ist seine rechte Seite; nebeneinander gelegt ergeben right, front und left das aufgeklappte Gesicht. */
export const VIEWS = ['right', 'front', 'left'] as const;
export type View = (typeof VIEWS)[number];
const SIDE: Record<View, { side: Direction; across: [number, number]; deep: [number, number] }> = {
  right: { side: 'west', across: [2, 1], deep: [0, -1] }, front: { side: 'south', across: [0, 1], deep: [2, 1] }, left: { side: 'east', across: [2, -1], deep: [0, 1] },
};
export interface HeadFace {
  cube: string; side: Direction; view: View;
  /** Ecke links oben und die beiden Kanten in der Ansicht */
  at: [number, number]; s: [number, number]; t: [number, number];
  depth: number; image: PixelImage; uv: [number, number][];
  lit: boolean; /** Ragt vor dem Gesicht heraus; Augen und Mund liegen dahinter. */ nose: boolean; /** Auge oder Mund als eigener Würfel */ part: boolean;
}
export interface Head { id: string; /** Breite und Höhe je Ansicht */ size: Record<View, [number, number]>; /** je Ansicht von vorn nach hinten */ faces: Record<View, HeadFace[]>; /** Rasterpunkte je Pixel */ fine: number }

const last = (n: SceneNode) => n.rig!.key.split('/').pop()!.split('#')[0];
const ORDER = ['center_head', 'head', 'real_head', 'body', 'cube', 'root'];
/** Wo das Gesicht nicht am Kopf sitzt. */
const FIRST: Record<string, string[]> = { goat: ['nose'], silverfish: ['segment0'], endermite: ['segment0'], magma_cube: ['cube3', 'cube0'], armadillo: ['head_cube', 'head'] };
/** Diese schauen im Modell nach hinten. */
const TURNED = new Set(['shulker']), BEHIND: Partial<Record<Direction, Direction>> = { west: 'east', south: 'north', east: 'west' };
/** Ihre Nase hängt frei vor dem Gesicht. Bei anderen gehört die Schnauze dazu. */
const NOSED = /villager|trader|witch|pillager|vindicator|evoker|illusioner|iron_golem/;
/** Hier sitzen die Augen an eigenen Teilen neben dem Kopf. */
const WHOLE = new Set(['magma_cube', 'slime']), EYED = new Set(['frog']);
/** Rüstung und Getragenes gehören nicht zum Gesicht. */
const WORN = /#(armor|trim|equipment|saddle|helmet)/;
const cubesOf = (doc: Doc, n: SceneNode) => n.children.map((c) => doc.nodes[c]).filter((c) => c?.type === 'cube' && c.cube && c.rig && !WORN.test(c.rig.key));
/** Die Haut geht vor; Hüllen und leuchtende Schichten darüber sind etwas größer. */
const mainOf = (list: SceneNode[]) => { const skin = list.filter((c) => /#skin/.test(c.rig!.key)); const all = skin.length ? skin : list, most = Math.max(...all.map(wide)); return all.find((c) => wide(c) >= most * 0.75)!; };
/** Flache Teile wie Geweihe sind nie das Gesicht. */
const wide = (c: SceneNode) => (c.cube!.max[2] - c.cube!.min[2] < 0.5 ? 0.01 : 1) * (c.cube!.max[0] - c.cube!.min[0]) * (c.cube!.max[1] - c.cube!.min[1]);

/** Gelenk mit dem Gesicht. */
export function headJoint(doc: Doc, mob: string): SceneNode | null {
  // Bei manchen Jungtieren steckt der Kopf eine Ebene tiefer, etwa als „head_r1“.
  const joints = jointsOf(doc, mob).filter((j) => cubesOf(doc, j).length > 0), named = (j: SceneNode, name: string) => last(j) === name || last(j) === `${name}_r1`;
  for (const name of [...(FIRST[doc.nodes[mob].mob!.look.id] ?? []), ...ORDER]) { const hit = joints.find((j) => named(j, name)); if (hit) return hit; }
  return joints.sort((a, b) => Math.max(...cubesOf(doc, b).map(wide)) - Math.max(...cubesOf(doc, a).map(wide)))[0] ?? null;
}

/** Liest den Kopf in seiner Grundhaltung, also unabhängig davon, wie das Tier gerade steht. `imageOf` liefert die Pixel eines Bildes. */
export function readHead(doc: Doc, mob: string, imageOf: (asset: string) => PixelImage | null): Head | null {
  const joint = headJoint(doc, mob), kind = doc.nodes[mob].mob!.look.id;
  if (!joint) return null;
  const sliced = WHOLE.has(kind) && !!doc.nodes[joint.parent!], top = sliced ? doc.nodes[joint.parent!] : joint;
  const per = 1 / unitOf(doc, mob, joint, imageOf);
  const list: { node: SceneNode; m: Matrix4; nose: boolean }[] = [];
  const walk = (n: SceneNode, m: Matrix4, nose: boolean) => {
    for (const c of cubesOf(doc, n)) if (c.visible) list.push({ node: c, m, nose });
    for (const k of n.children) {
      const kid = doc.nodes[k];
      if (kid?.type !== 'group' || !kid.rig || !kid.visible) continue;
      const [at, rot, size] = kid.rig.rest;
      walk(kid, m.clone().multiply(new Matrix4().compose(new Vector3(...at).multiplyScalar(16), quatFromDeg(rot), new Vector3(...size))), nose || (NOSED.test(kind) && /nose/.test(last(kid))));
    }
  };
  const turned = TURNED.has(kind);
  walk(top, new Matrix4().makeScale(per, per, per).multiply(new Matrix4().makeRotationY(turned ? Math.PI : 0)), false);
  if (!list.length) return null;
  const main = mainOf(cubesOf(doc, joint)), mains = list.filter((l) => l.node === main || (sliced && /#skin/.test(l.node.rig!.key)) || (EYED.has(kind) && /eye/.test(last(doc.nodes[l.node.parent!]))));
  const lo = [0, 1, 2].map((a) => Math.min(...mains.map(({ node, m }) => corner(node, m, 0)[a]))), hi = [0, 1, 2].map((a) => Math.max(...mains.map(({ node, m }) => corner(node, m, 1)[a])));
  // Das Raster liegt auf dem Hauptquader, damit seine Pixel genau auf Felder fallen. Was übersteht, bekommt ganze Felder dazu.
  const from = corner(main, mains.find((l) => l.node === main)?.m ?? new Matrix4(), 0), to = corner(main, mains.find((l) => l.node === main)?.m ?? new Matrix4(), 1);
  for (const a of [0, 1, 2]) { lo[a] = from[a] - Math.ceil(from[a] - lo[a] - 0.05); hi[a] = to[a] + Math.ceil(hi[a] - to[a] - 0.05); }
  const faces = { right: [], front: [], left: [] } as Head['faces'], size = {} as Head['size'];
  let fine = 4;
  for (const view of VIEWS) {
    const { side: seen, across: [ax, dir], deep: [dz, sign] } = SIDE[view], side = turned ? BEHIND[seen]! : seen;
    size[view] = [Math.max(1, Math.ceil(hi[ax] - lo[ax] - 0.3)), Math.max(1, Math.ceil(hi[1] - lo[1] - 0.3))];
    // Ungerade Maße sitzen mittig.
    const pad = (size[view][0] - (hi[ax] - lo[ax])) / 2, flat = (v: Vector3): [number, number] => { const p = v.toArray(); return [(dir > 0 ? p[ax] - lo[ax] : hi[ax] - p[ax]) + pad, hi[1] - p[1]]; };
    for (const { node, m, nose } of list) {
      const face = node.cube!.faces[side], image = face && imageOf(face.asset);
      if (!face || !image) continue;
      const c = CORNERS[side].map((k) => new Vector3(...(k.map((v, a) => (v ? node.cube!.max : node.cube!.min)[a]) as Vec3)).applyMatrix4(m));
      const normal = c[1].clone().sub(c[0]).cross(c[3].clone().sub(c[0])).normalize().getComponent(dz) * -sign;
      if (normal < 0.9) continue;
      const [a, b, , d] = c.map(flat), at = a, s: [number, number] = [b[0] - a[0], b[1] - a[1]], t: [number, number] = [d[0] - a[0], d[1] - a[1]];
      if (Math.abs(s[0] * t[1] - s[1] * t[0]) < 1e-6) continue;
      const [x1, y1, x2, y2] = face.uv, raw: [number, number][] = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], uv = [0, 1, 2, 3].map((i) => raw[(i + 4 - face.turn) % 4]);
      faces[view].push({ cube: node.id, side, view, at, s, t, depth: c.reduce((n, v) => n + v.getComponent(dz) * sign, 0) / 4, image, uv, lit: (node.props.glow as number) > 0, nose, part: /eye|mouth/.test(last(doc.nodes[node.parent!])) });
      const grain = (Math.hypot((uv[1][0] - uv[0][0]) * image.width, (uv[1][1] - uv[0][1]) * image.height)) / Math.hypot(...s);
      if (grain > 4.5) fine = Math.max(fine, Math.min(16, 2 ** Math.round(Math.log2(grain))));
    }
    // Gleich weit vorn: Die spätere Schicht liegt im Spiel über der früheren.
    faces[view] = faces[view].map((f, i) => ({ f, i })).sort((p, q) => (Math.abs(q.f.depth - p.f.depth) > 0.01 ? q.f.depth - p.f.depth : q.i - p.i)).map(({ f }) => f);
  }
  return { id: joint.id, size, faces, fine };
}
/** Ältere Projekte kennen die Größe eines Modellpixels noch nicht. Dann verrät sie die Zahl der Bildpunkte auf dem Gesicht. */
function unitOf(doc: Doc, mob: string, joint: SceneNode, imageOf: (asset: string) => PixelImage | null): number {
  const known = doc.nodes[mob].mob!.unit, main = mainOf(cubesOf(doc, joint)), face = main?.cube!.faces.south, image = face && imageOf(face.asset);
  if (!image) return known || 1;
  const across = Math.abs(face!.uv[2] - face!.uv[0]) * image.width, size = main.cube!.max[0] - main.cube!.min[0];
  // Auch geschrumpfte und aufgeblähte Köpfe bekommen ein Raster, das zu ihren Bildpunkten passt.
  const texels = across / 2 ** Math.max(0, Math.round(Math.log2((across / size) * (known ?? 1)))), fits = !known || Math.abs(texels - size / known) < 1.3;
  return fits ? size / texels : known;
}
const corner = (n: SceneNode, m: Matrix4, which: 0 | 1) => {
  const a = new Vector3(...n.cube!.min).applyMatrix4(m), b = new Vector3(...n.cube!.max).applyMatrix4(m);
  return (which ? a.max(b) : a.min(b)).toArray();
};

/** Stelle einer Fläche unter einem Punkt der Ansicht, je 0–1. */
export function placeOn(f: HeadFace, x: number, y: number): [number, number] | null {
  const det = f.s[0] * f.t[1] - f.s[1] * f.t[0], px = x - f.at[0], py = y - f.at[1], s = (px * f.t[1] - py * f.t[0]) / det, t = (f.s[0] * py - f.s[1] * px) / det;
  return s < 0 || t < 0 || s > 1 || t > 1 ? null : [s, t];
}
/** Stelle im Bild, als Index auf den ersten Farbwert. */
export function texelOf(f: HeadFace, [s, t]: [number, number]): number {
  const u = f.uv[0][0] + s * (f.uv[1][0] - f.uv[0][0]) + t * (f.uv[3][0] - f.uv[0][0]), v = f.uv[0][1] + s * (f.uv[1][1] - f.uv[0][1]) + t * (f.uv[3][1] - f.uv[0][1]);
  const cap = (n: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(n * max + 1e-5)));
  return (cap(v, f.image.height) * f.image.width + cap(u, f.image.width)) * 4;
}
/** Alle deckenden Flächen unter einem Punkt, von vorn nach hinten. */
export function stackAt(head: Head, view: View, x: number, y: number): { face: HeadFace; texel: number }[] {
  const out: { face: HeadFace; texel: number }[] = [];
  for (const face of head.faces[view]) { const p = placeOn(face, x, y); if (!p) continue; const texel = texelOf(face, p); if (face.image.data[texel + 3] > 250) out.push({ face, texel }); }
  return out;
}

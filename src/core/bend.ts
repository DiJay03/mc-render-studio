import { BufferAttribute, BufferGeometry, MathUtils, Matrix4 } from 'three';
import type { SceneNode, Vec3 } from './nodes';
import { partBox, type Part } from './skin';

/** Ellbogen, Knie und Taille: Eine Hälfte des Körperteils dreht sich um eine waagerechte Achse in seiner Mitte.
 *  `y` in Pixeln über dem Drehpunkt des Teils. Positiv gebeugt heißt: so, wie es sich natürlich anfühlt. */
interface Joint { label: string; y: number; sign: 1 | -1; moves: 'top' | 'bottom' }
const elbow: Joint = { label: 'Ellbogen beugen', y: -4, sign: -1, moves: 'bottom' };
const knee: Joint = { label: 'Knie beugen', y: -6, sign: 1, moves: 'bottom' };
export const JOINTS = {
  body: { label: 'Taille beugen', y: 6, sign: 1, moves: 'top' } as Joint, armR: elbow, armL: elbow, legR: knee, legL: knee,
};
export type BendPart = keyof typeof JOINTS;
export const BEND_PARTS = Object.keys(JOINTS) as BendPart[];
export const MAX_BEND = 135;

export const jointOf = (n: SceneNode): Joint | undefined => (n.type === 'bone' ? JOINTS[n.props.part as BendPart] : undefined);
const angle = (n: SceneNode) => MathUtils.degToRad((jointOf(n)?.sign ?? 1) * (n.props.bend as number));
export const isBent = (n: SceneNode) => !!jointOf(n) && n.props.bend !== 0;

/** Lage der bewegten Hälfte im System des Körperteils (ohne dessen Größe). Was am Teil hängt, folgt ihr. */
export function bendFrame(n: SceneNode): { position: Vec3; angle: number } {
  if (!isBent(n)) return { position: [0, 0, 0], angle: 0 };
  const a = angle(n), y = (jointOf(n)!.y / 16) * n.scale[1];
  return { position: [0, y - y * Math.cos(a), -y * Math.sin(a)], angle: a };
}
export const bendMatrix = (n: SceneNode) => {
  const { position, angle } = bendFrame(n);
  return new Matrix4().makeRotationX(angle).setPosition(...position);
};

/** Beide Hälften als Quader in Pixeln, für Hüllen. */
export function halves(n: SceneNode, slim = false): { min: Vec3; max: Vec3; moved: boolean }[] {
  const { min, size } = partBox(n.props.part as Part, slim), max = min.map((m, i) => m + size[i]) as Vec3, joint = jointOf(n);
  if (!joint || !isBent(n)) return [{ min, max, moved: false }];
  return [{ min, max: [max[0], joint.y, max[2]], moved: joint.moves === 'bottom' }, { min: [min[0], joint.y, min[2]], max, moved: joint.moves === 'top' }];
}

/** Zerlegt die Geometrie eines Körperteils am Gelenk. Beide Hälften enden auf der Winkelhalbierenden:
 *  Außen werden die Pixel länger, innen kürzer, und es bleibt keine Lücke. Jeweils sechs Ecken sind ein Rechteck. */
export function splitAtJoint(geometry: BufferGeometry, n: SceneNode): { rest: BufferGeometry; moved: BufferGeometry } {
  const joint = jointOf(n)!, { min, size } = partBox(n.props.part as Part, false);
  const J = joint.y / 16, HALF = (Math.max(joint.y - min[1], min[1] + size[1] - joint.y)) / 16;
  // Die Größe wirkt nach dem Verformen, deshalb muss die Schräge sie vorwegnehmen.
  const slope = (Math.tan(angle(n) / 2) * n.scale[2]) / n.scale[1];
  const source = Object.entries(geometry.attributes) as [string, BufferAttribute][];
  const pos = geometry.getAttribute('position') as BufferAttribute, nor = geometry.getAttribute('normal') as BufferAttribute;
  const picks = [0, 1].map(() => [[], []] as number[][]);
  for (const { start, count, materialIndex } of geometry.groups) for (let q = start; q < start + count; q += 6) {
    let mid = 0;
    for (let i = 0; i < 6; i++) mid += pos.getY(q + i) / 6;
    // Waagerechte Wände genau am Gelenk gehören zu dem Pixel, dessen Seite sie sind.
    const top = mid - nor.getY(q) * 0.001 > J;
    picks[top === (joint.moves === 'top') ? 1 : 0][materialIndex!].push(q);
  }
  const [rest, moved] = picks.map((groups, half) => {
    const g = new BufferGeometry(), quads = groups.flat();
    for (const [name, a] of source) {
      const out = new Float32Array(quads.length * 6 * a.itemSize);
      quads.forEach((q, i) => out.set((a.array as Float32Array).subarray(q * a.itemSize, (q + 6) * a.itemSize), i * 6 * a.itemSize));
      g.setAttribute(name, new BufferAttribute(out, a.itemSize));
    }
    const p = g.getAttribute('position') as BufferAttribute;
    const dir = (half === 1) === (joint.moves === 'top') ? 1 : -1;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), near = Math.min(1, Math.max(0, 1 - ((y - J) * dir) / HALF));
      const shift = Math.min(0.94 * HALF, Math.max(-0.94 * HALF, slope * p.getZ(i)));
      p.setY(i, y + near * (half ? shift : -shift));
    }
    flatNormals(g);
    let at = 0;
    groups.forEach((list, m) => { if (list.length || m === 0) g.addGroup(at, list.length * 6, m); at += list.length * 6; });
    return g;
  });
  return { rest, moved };
}

function flatNormals(g: BufferGeometry) {
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array as Float32Array;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az] = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], [bx, by, bz] = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const c = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...c);
    // Zusammengedrückte Dreiecke behalten ihre alte Richtung.
    if (l > 1e-9) for (let k = 0; k < 9; k++) n[i + k] = c[k % 3] / l;
  }
}

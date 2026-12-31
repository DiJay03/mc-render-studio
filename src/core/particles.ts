import { BufferGeometry, Euler, Float32BufferAttribute, Vector3 } from 'three';
import type { Vec3 } from './nodes';

/** Kleiner Zufallsgenerator: gleiche Startzahl, gleiche Verteilung. So sieht jeder Export gleich aus. */
export function random(seed: number) {
  let a = Math.imul(seed + 1, 0x9e3779b9) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Schwebende Würfelchen in einem Quader der Größe `area`. `size` = Kantenlänge der größten in Blöcken. */
export function buildParticles(count: number, size: number, area: Vec3, seed: number): BufferGeometry {
  const rnd = random(seed), pos: number[] = [], nor: number[] = [], turn = new Euler(), v = new Vector3();
  for (let i = 0; i < count; i++) {
    const at = area.map((a) => (rnd() - 0.5) * a) as Vec3;
    turn.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3);
    const half = (size / 2) * (0.35 + 0.65 * rnd() ** 2);
    for (let axis = 0; axis < 3; axis++) for (const dir of [-1, 1]) {
      const [t, u] = dir > 0 ? [(axis + 1) % 3, (axis + 2) % 3] : [(axis + 2) % 3, (axis + 1) % 3];
      const normal = v.set(0, 0, 0).setComponent(axis, dir).applyEuler(turn).toArray();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        v.set(0, 0, 0).setComponent(axis, dir).setComponent(t, a).setComponent(u, b).multiplyScalar(half).applyEuler(turn);
        pos.push(v.x + at[0], v.y + at[1], v.z + at[2]);
        nor.push(...normal);
      }
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('normal', new Float32BufferAttribute(nor, 3));
}

import { BufferGeometry, Float32BufferAttribute } from 'three';

export const STAGE = { height: 0.6, radius: 0.22 };

/** Studio-Bühne: Boden, der in einer Rundung in die Rückwand übergeht. Breite und Tiefe 1. */
export function buildStage(): BufferGeometry {
  const { height, radius } = STAGE, steps = 24;
  const profile: [z: number, y: number, nz: number, ny: number][] = [[0.5, 0, 0, 1]];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    profile.push([-0.5 + radius - Math.sin(a) * radius, radius - Math.cos(a) * radius, Math.sin(a), Math.cos(a)]);
  }
  profile.push([-0.5, height, 1, 0]);
  const pos: number[] = [], nor: number[] = [], index: number[] = [];
  profile.forEach(([z, y, nz, ny], i) => {
    pos.push(-0.5, y, z, 0.5, y, z);
    nor.push(0, ny, nz, 0, ny, nz);
    if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  return new BufferGeometry().setIndex(index).setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('normal', new Float32BufferAttribute(nor, 3));
}

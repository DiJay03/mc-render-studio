import { BufferAttribute, BufferGeometry } from 'three';
import type { Direction } from './bbmodel';
import type { CubeData } from './nodes';

/** Ecken von außen gesehen: oben links, oben rechts, unten rechts, unten links (0 = min, 1 = max je Achse). */
export const CORNERS: Record<Direction, [number, number, number][]> = {
  north: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]],
  south: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]],
  east: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]],
  west: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]],
  up: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]],
  down: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]],
};
const NORMALS: Record<Direction, [number, number, number]> = {
  north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0],
};

/** Geometrie aller Flächen, die dieselbe Textur benutzen. */
export function buildCube(cube: CubeData, asset: string): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [];
  for (const d of Object.keys(CORNERS) as Direction[]) {
    const face = cube.faces[d];
    if (!face || face.asset !== asset) continue;
    const [x1, y1, x2, y2] = face.uv;
    const uv = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
    for (const i of [0, 3, 2, 0, 2, 1]) {
      pos.push(...CORNERS[d][i].map((c, a) => (c ? cube.max[a] : cube.min[a]) / 16));
      nor.push(...NORMALS[d]);
      // Jede Vierteldrehung schiebt die Texturecken im Uhrzeigersinn weiter.
      uvs.push(...uv[(i + 4 - face.turn) % 4]);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  return g;
}

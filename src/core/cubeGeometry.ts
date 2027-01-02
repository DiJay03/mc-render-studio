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

/** Abstand der Rückseiten in Blöcken, sonst werfen sie Schattenstreifen auf die Vorderseite. */
const DEEP = 0.01;
/** Welche Flächen auch von hinten zu sehen sind. Bei flachen Teilen nur die, denen die Gegenseite fehlt. */
const backsOf = ({ min, max, faces }: CubeData): Direction[] => (Object.keys(faces) as Direction[]).filter((d) => { const a = NORMALS[d].findIndex((n) => n !== 0); return Math.abs(max[a] - min[a]) > 1e-4 || !faces[OPPOSITE[d]]; });
const OPPOSITE: Record<Direction, Direction> = { north: 'south', south: 'north', east: 'west', west: 'east', up: 'down', down: 'up' };
/** Geometrie aller Flächen, die dieselbe Textur benutzen. `open` = Rückseiten sind durch Löcher oder offene Seiten zu sehen. */
export function buildCube(cube: CubeData, asset: string, open = false): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [];
  // Rückseiten zuerst: Bei durchscheinenden Bildern liegen sie hinter den Vorderseiten.
  const all = Object.keys(CORNERS) as Direction[], backs = open ? backsOf(cube) : [];
  for (const [d, back] of [...backs.map((d) => [d, true] as const), ...all.map((d) => [d, false] as const)]) {
    const face = cube.faces[d];
    if (!face || face.asset !== asset) continue;
    const [x1, y1, x2, y2] = face.uv;
    const uv = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
    for (const i of back ? [0, 2, 3, 0, 1, 2] : [0, 3, 2, 0, 2, 1]) {
      pos.push(...CORNERS[d][i].map((c, a) => (c ? cube.max[a] : cube.min[a]) / 16 - (back ? NORMALS[d][a] * DEEP : 0)));
      nor.push(...NORMALS[d].map((n) => (back ? -n : n)));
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

import { BufferAttribute, BufferGeometry, Vector3, type Matrix4 } from 'three';
import type { Vec3 } from './nodes';

/** Sammelt Rechtecke. Materialgruppe 0 = deckend, 1 = durchscheinend, wie bei Items. */
export class Quads {
  private parts = [0, 1].map(() => ({ pos: [] as number[], nor: [] as number[], col: [] as number[] }));
  /** Seite eines Quaders: Achse 0–2, Richtung ±1. */
  face(min: Vec3, max: Vec3, axis: number, dir: 1 | -1, color: number[], move?: Matrix4) {
    const [t, u] = dir > 0 ? [(axis + 1) % 3, (axis + 2) % 3] : [(axis + 2) % 3, (axis + 1) % 3];
    const part = this.parts[color[3] < 1 ? 1 : 0], n = [0, 0, 0];
    n[axis] = dir;
    const normal = move ? new Vector3(...n).transformDirection(move).toArray() : n;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const p = [0, 0, 0];
      p[axis] = (dir > 0 ? max : min)[axis];
      p[t] = (a ? max : min)[t];
      p[u] = (b ? max : min)[u];
      part.pos.push(...(move ? new Vector3(...p).applyMatrix4(move).toArray() : p));
      part.nor.push(...normal);
      part.col.push(...color);
    }
  }
  /** Ganzer Quader, mit `move` gedreht und verschoben. */
  box(min: Vec3, max: Vec3, color: number[], move?: Matrix4) {
    for (let axis = 0; axis < 3; axis++) for (const dir of [1, -1] as const) this.face(min, max, axis, dir, color, move);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    for (const [key, name, n] of [['pos', 'position', 3], ['nor', 'normal', 3], ['col', 'color', 4]] as const) {
      const [a, b] = this.parts.map((p) => p[key]), all = new Float32Array(a.length + b.length);
      all.set(a);
      all.set(b, a.length);
      g.setAttribute(name, new BufferAttribute(all, n));
    }
    const [a, b] = this.parts.map((p) => p.pos.length / 3);
    if (a) g.addGroup(0, a, 0);
    if (b) g.addGroup(a, b, 1);
    return g;
  }
}

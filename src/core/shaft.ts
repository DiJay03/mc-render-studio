import { BufferAttribute, BufferGeometry } from 'three';
import { hash } from './noise';
import { LINEAR, mix, rgb } from './pixels';
import type { PropValue } from './nodes';

/** Lichtsäule: durchscheinende Wände, die unten hell sind und nach oben auslaufen. Steht auf y = 0 und ist 1 × 1 × 1 groß, die Größe kommt vom Objekt. */
export function buildShaft(p: Record<string, PropValue>): BufferGeometry {
  const [flare, fade, rays, steps, floor, alpha, seed] = ['flare', 'fade', 'rays', 'steps', 'floor', 'opacity', 'seed'].map((k) => p[k] as number);
  const corners: [number, number][] = p.form === 'round' ? Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * Math.PI * 2) * 0.5, Math.sin((i / 24) * Math.PI * 2) * 0.5]) : [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
  const from = rgb(p.color as string), to = rgb(p.color2 as string), rows = steps > 0 ? steps : 24, cols = p.form === 'round' ? 2 : 16;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const colorAt = (y: number, dim: number) => {
    const c = mix(from, to, y).map((v) => LINEAR[v]);
    // Direkt über dem Boden am hellsten, dann gleichmäßig schwächer.
    return [...c, Math.min(1, (alpha / 100) * dim * ((1 - y) ** (0.35 + fade / 28) + 0.5 * Math.exp(-y * 30)))];
  };
  const quad = (pts: number[][], colors: number[][]) => {
    const n = pos.length / 3;
    pts.forEach((q, i) => { pos.push(...q); col.push(...colors[i]); });
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const wide = (y: number) => 1 + flare * y;
  corners.forEach(([x0, z0], s) => {
    const [x1, z1] = corners[(s + 1) % corners.length];
    for (let c = 0; c < cols; c++) {
      const a = c / cols, b = (c + 1) / cols, dim = 1 - (rays / 100) * 0.9 * hash(c, s, seed + 70), long = 1 - (rays / 100) * 0.6 * hash(c, s, seed + 71);
      const at = (t: number, y: number) => [(x0 + (x1 - x0) * t) * wide(y * long), y * long, (z0 + (z1 - z0) * t) * wide(y * long)];
      for (let r = 0; r < rows; r++) {
        const y0 = r / rows, y1 = (r + 1) / rows, low = colorAt(y0, dim), high = steps > 0 ? low : colorAt(y1, dim);
        quad([at(a, y0), at(b, y0), at(b, y1), at(a, y1)], [low, low, high, high]);
      }
    }
  });
  if (floor > 0) {
    const c = [...from.map((v) => LINEAR[v]), Math.min(1, floor / 100)];
    corners.forEach(([x0, z0], s) => { const [x1, z1] = corners[(s + 1) % corners.length]; quad([[0, 0.004, 0], [x0, 0.004, z0], [x1, 0.004, z1], [0, 0.004, 0]], [c, c, c, c]); });
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)).setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

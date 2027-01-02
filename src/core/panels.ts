import { BufferAttribute, BufferGeometry, Color, DataTexture, NearestFilter, SRGBColorSpace } from 'three';
import type { PixelImage } from './pixels';
import { both, type Panel } from './shapes';
import type { Drawn } from './things';

const MAX_SHEET = 8192, GAP = 1;
/** Ordnet Bilder beliebiger Größe in Zeilen auf einer Fläche an. */
export function packSheet(images: PixelImage[]): { width: number; height: number; at: Map<PixelImage, [number, number]> } {
  const list = [...images].sort((a, b) => b.height - a.height), area = list.reduce((s, i) => s + (i.width + 2 * GAP) * (i.height + 2 * GAP), 0), at = new Map<PixelImage, [number, number]>();
  const width = Math.min(MAX_SHEET, Math.max(16, ...list.map((i) => i.width + 2 * GAP), Math.ceil(Math.sqrt(area) * 1.1)));
  let x = 0, y = 0, row = 0;
  for (const i of list) {
    const w = i.width + 2 * GAP, h = i.height + 2 * GAP;
    if (x + w > width) { x = 0; y += row; row = 0; }
    at.set(i, [x + GAP, y + GAP]);
    x += w; row = Math.max(row, h);
  }
  return { width, height: Math.max(1, y + row), at };
}

const halves = new WeakMap<PixelImage, boolean>();
/** Hat das Bild halb durchsichtige Stellen? */
export function hazy(i: PixelImage): boolean {
  let h = halves.get(i);
  if (h === undefined) { h = false; for (let k = 3; k < i.data.length && !h; k += 4) h = i.data[k] > 12 && i.data[k] < 243; halves.set(i, h); }
  return h;
}
export function hazyAt(i: PixelImage, uv: number[]): boolean {
  if (!hazy(i)) return false;
  const us = uv.filter((_, k) => k % 2 === 0), vs = uv.filter((_, k) => k % 2), span = (l: number[], n: number) => [Math.max(0, Math.floor(Math.min(...l) * n + 0.01)), Math.min(n, Math.ceil(Math.max(...l) * n - 0.01))], [x0, x1] = span(us, i.width), [y0, y1] = span(vs, i.height);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const a = i.data[(y * i.width + x) * 4 + 3]; if (a > 12 && a < 243) return true; }
  return false;
}
/** Gibt es auf diesem Ausschnitt einen Bildpunkt, für den `test` gilt? Manche Flächen liegen mit Absicht neben dem Bild; dort wiederholt es sich. */
function anyAt({ width: w, height: h, data }: PixelImage, uv: number[], test: (alpha: number) => boolean): boolean {
  const span = (k: number, n: number) => { const v = uv.filter((_, i) => i % 2 === k).map((x) => x * n); return [Math.floor(Math.min(...v) + 0.01), Math.ceil(Math.max(...v) - 0.01)]; }, [x0, x1] = span(0, w), [y0, y1] = span(1, h), wrap = (v: number, n: number) => ((v % n) + n) % n;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (test(data[(wrap(y, h) * w + wrap(x, w)) * 4 + 3])) return true;
  return false;
}
/** Ist auf diesem Ausschnitt gar nichts zu sehen? */
export const blankAt = (i: PixelImage, uv: number[]) => !anyAt(i, uv, (a) => a > 4);
/** Sieht man durch diesen Ausschnitt hindurch? */
export const holeAt = (i: PixelImage, uv: number[]) => anyAt(i, uv, (a) => a <= 12);
/** Die Flächen eines Quaders so, wie das Spiel sie zeichnet: Durch Löcher und offene Seiten sieht man die Rückseiten der anderen. */
export function openPanels(list: Panel[]): Panel[] {
  const seen = list.filter((q) => { const [a, b] = [0, 1, 2].reduce((s, k) => { const u = q.p[3 + k] - q.p[k], v = q.p[9 + k] - q.p[k]; return [s[0] + u * u, s[1] + v * v]; }, [0, 0]); return a * b > 1e-14 && !blankAt(q.image, q.uv); });
  // Zwei Seiten eines flachen Teils decken sich gegenseitig ab.
  const middle = (q: Panel) => [0, 1, 2].map((k) => (q.p[k] + q.p[6 + k]) / 2), flat = seen.length === 2 && middle(seen[0]).every((v, k) => Math.abs(v - middle(seen[1])[k]) < 1e-5);
  return flat || (seen.length === 6 && !seen.some((q) => holeAt(q.image, q.uv))) ? seen : both(seen);
}
const FACING = { center: 1, vertical: 2, horizontal: 3 };
const tone = new Color();

/** Ein Netz aus Flächen mit eigenen Bildern. Gruppen: 0 deckend oder ausgeschnitten, 1 durchscheinend, 2 leuchtend. */
export function buildPanels(list: Drawn[]): { geometry: BufferGeometry; texture: DataTexture } {
  const all = list.flatMap((d) => d.panels.map((q) => ({ q, d }))), sheet = packSheet([...new Set(all.map(({ q }) => q.image))]), { width, at } = sheet, height = Math.min(MAX_SHEET, sheet.height);
  const pixels = new Uint8Array(width * height * 4);
  for (const [i, [x, y]] of at) for (let r = -GAP; r < i.height + GAP; r++) {
    // Der Rand wiederholt die äußeren Bildpunkte, damit an Kanten nie ein Nachbarbild durchscheint.
    const from = Math.min(i.height - 1, Math.max(0, r)) * i.width * 4, to = ((y + r) * width + x) * 4;
    if (y + r >= height) break;
    pixels.set(i.data.subarray(from, from + i.width * 4), to);
    pixels.set(i.data.subarray(from, from + 4), to - 4);
    pixels.set(i.data.subarray(from + (i.width - 1) * 4, from + i.width * 4), to + i.width * 4);
  }
  const groups: typeof all[] = [[], [], []];
  for (const e of all) groups[e.q.sheer || hazyAt(e.q.image, e.q.uv) ? 1 : e.q.lit ? 2 : 0].push(e);
  const n = all.length, pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 12).fill(1), index = new Uint32Array(n * 6), board = list.some((d) => d.face), off = board ? new Float32Array(n * 12) : null, face = board ? new Float32Array(n * 8) : null;
  const geometry = new BufferGeometry();
  let k = 0;
  groups.forEach((g, m) => {
    if (g.length) geometry.addGroup(k * 6, g.length * 6, m);
    for (const { q, d } of g) {
      const { p } = q, a = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], b = [p[9] - p[3], p[10] - p[4], p[11] - p[5]], c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...c) || 1, [sx, sy] = at.get(q.image)!;
      if (q.color) tone.setRGB(...q.color, SRGBColorSpace);
      for (let i = 0; i < 4; i++) {
        const o = (k * 4 + i) * 3, w = (k * 4 + i) * 2;
        if (off && d.at) { pos.set(d.at, o); off.set(p.slice(i * 3, i * 3 + 3), o); face!.set([FACING[d.face!], ((d.yaw ?? 0) * Math.PI) / 180], w); } else pos.set(p.slice(i * 3, i * 3 + 3), o);
        nor[o] = c[0] / l; nor[o + 1] = c[1] / l; nor[o + 2] = c[2] / l;
        uv[w] = (sx + q.uv[i * 2] * q.image.width) / width; uv[w + 1] = (sy + q.uv[i * 2 + 1] * q.image.height) / height;
        if (q.color) col.set([tone.r, tone.g, tone.b], o);
      }
      index.set([0, 1, 2, 0, 2, 3].map((i) => k * 4 + i), k * 6);
      k++;
    }
  });
  geometry.setAttribute('position', new BufferAttribute(pos, 3)).setAttribute('normal', new BufferAttribute(nor, 3)).setAttribute('uv', new BufferAttribute(uv, 2)).setAttribute('color', new BufferAttribute(col, 3)).setIndex(new BufferAttribute(index, 1));
  if (off) geometry.setAttribute('offset', new BufferAttribute(off, 3)).setAttribute('facing', new BufferAttribute(face!, 2));
  const texture = new DataTexture(pixels, width, height);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return { geometry, texture };
}

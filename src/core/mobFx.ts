import type { Dot } from './billboards';
import type { Vec3 } from './nodes';
import { blankImage, type PixelImage } from './pixels';
import type { Pose } from './shapes';
import { Vector3 } from 'three';

/** Ein Partikel. Ort in Blöcken vom Standpunkt aus: rechts, oben, nach vorn. */
export interface Puff { tex: string; at: Vec3; size: number; roll?: number; color?: Vec3; alpha?: number; lit?: boolean; /** Ausschnitt eines Blockbilds, 0–15 */ crop?: number }
/** Partikel gleicher Bildgröße liegen in einem gemeinsamen Bild nebeneinander. */
export interface FxSheet { image: PixelImage; count: number; dots: Dot[]; lit: boolean }

/** Immer dieselbe Zufallsfolge für dieselbe Zahl: So zeigt jeder Zeitpunkt immer dasselbe Bild. */
export function dice(seed: number): () => number {
  let a = Math.imul(seed + 1, 0x9e3779b1) | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export type Roll = () => number;
/** Wie ein Partikel startet und sich verändert. Geschwindigkeit in Blöcken je Tick. */
export interface Seed {
  tex: string | string[]; p: Vec3; v?: Vec3; life: number; size: number; color?: Vec3; alpha?: number; lit?: boolean; crop?: number; roll?: number;
  /** Fallen und Abbremsen je Tick */ g?: number; drag?: number; floor?: boolean;
  /** Größe und Ort über die Lebenszeit 0–1 */ grow?: (k: number) => number; path?: (k: number) => Vec3; fade?: boolean;
}
function where(s: Seed, age: number): Vec3 {
  if (s.path) return s.path(age / s.life);
  const p = [...s.p] as Vec3, v = [...(s.v ?? [0, 0, 0])] as Vec3, { g = 0, drag = 0.98, floor = true } = s, low = Math.min(0.05, s.p[1]);
  for (let left = age; left > 0; left--) {
    const d = Math.min(1, left);
    v[1] -= g * d;
    for (let i = 0; i < 3; i++) p[i] += v[i] * d;
    if (floor && p[1] < low) { p[1] = low; v[0] *= 0.7; v[2] *= 0.7; v[1] = 0; }
    for (let i = 0; i < 3; i++) v[i] *= drag ** d;
  }
  return p;
}
/** Alle Partikel, die zum Zeitpunkt t zu sehen sind, wenn von `from` bis `to` je Tick `per` Stück entstehen. */
export function spray(t: number, from: number, to: number, per: number, make: (r: Roll, born: number) => Seed, seed = 1, longest = 60): Puff[] {
  const out: Puff[] = [];
  for (let k = Math.max(Math.ceil(from), Math.floor(t - longest)); k <= Math.min(t, to); k++) for (let i = 0; i < per; i++) {
    // Seltene Partikel kommen in gleichen Abständen.
    if (per - i < 1 && Math.floor((k + 1) * (per - i)) === Math.floor(k * (per - i))) continue;
    const r = dice(seed * 7919 + k * 131 + i);
    const s = make(r, k), age = t - k, step = age / s.life;
    if (step >= 1) continue;
    const list = Array.isArray(s.tex) ? s.tex : [s.tex];
    out.push({ tex: list[Math.min(list.length - 1, Math.floor(step * list.length))], at: where(s, age), size: s.size * (s.grow?.(step) ?? 1), roll: s.roll, color: s.color, alpha: (s.alpha ?? 1) * (s.fade ? 1 - step : 1), lit: s.lit, crop: s.crop });
  }
  return out;
}

/* ---------- Die Partikel des Spiels ---------- */
const row = (name: string, n: number, back = false) => Array.from({ length: n }, (_, i) => `particle/${name}_${back ? n - 1 - i : i}`);
const GENERIC = row('generic', 8, true), SPELL = row('spell', 8, true), EFFECT = row('effect', 8, true);
export const around = (r: Roll, w: number, h: number, y = 0): Vec3 => [(r() - 0.5) * w, y + r() * h, (r() - 0.5) * w];
const some = (r: Roll) => r() * 2 - 1, grey = (n: number): Vec3 => [n, n, n], base = (r: Roll) => 0.1 * (r() * 0.5 + 0.5) * 4;
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const jitter = (r: Roll, by: number): Vec3 => [some(r) * by, some(r) * by, some(r) * by];

export const P = {
  block: (tex: string, r: Roll, p: Vec3, v: Vec3 = [0, 0, 0]): Seed => {
    const d = jitter(r, 0.4), l = Math.hypot(...d) || 1, k = ((r() + r() + 1) * 0.06) / l;
    return { tex, p, v: plus(v, [d[0] * k, d[1] * k + 0.1, d[2] * k]), life: 4 / (r() * 0.9 + 0.1), size: base(r) / 2, color: grey(0.6), crop: Math.floor(r() * 16), g: 0.04 };
  },
  poof: (r: Roll, p: Vec3, v: Vec3 = [0, 0, 0]): Seed => ({ tex: GENERIC, p, v: plus(v, jitter(r, 0.05)), life: 16 / (r() * 0.8 + 0.2) + 2, size: base(r) * 1.4, color: grey(0.7 + r() * 0.3), g: -0.004, drag: 0.9 }),
  smoke: (r: Roll, p: Vec3, big = 1, shade = 0.3): Seed => ({ tex: GENERIC, p, v: [some(r) * 0.01, 0.02 + r() * 0.03, some(r) * 0.01], life: (8 / (r() * 0.8 + 0.2)) * big ** 0.5, size: base(r) * 0.75 * big, color: grey(r() * shade), g: -0.004, drag: 0.96 }),
  cloud: (r: Roll, p: Vec3, v: Vec3 = [0, 0, 0], color: Vec3 = [1, 1, 1], alpha = 1): Seed => ({ tex: GENERIC, p, v: plus(v, jitter(r, 0.02)), life: 8 / (r() * 0.8 + 0.3) * 2.5, size: base(r) * 1.9, color, alpha, drag: 0.96 }),
  heart: (r: Roll, p: Vec3): Seed => ({ tex: 'particle/heart', p, v: [some(r) * 0.01, 0.1, some(r) * 0.01], life: 16, size: 0.45, drag: 0.86, lit: true, grow: (k) => Math.min(1, k * 32) }),
  angry: (r: Roll, p: Vec3): Seed => ({ ...P.heart(r, p), tex: 'particle/angry' }),
  happy: (r: Roll, p: Vec3): Seed => ({ tex: 'particle/glint', p, v: jitter(r, 0.01), life: 20 / (r() * 0.8 + 0.2), size: 0.1 + r() * 0.1, lit: true }),
  note: (r: Roll, p: Vec3): Seed => { const k = r() * 6.283, c = (o: number) => Math.max(0, Math.sin(k + o) * 0.65 + 0.35); return { tex: 'particle/note', p, v: [0, 0.2, 0], life: 12, size: 0.42, drag: 0.66, color: [c(0), c(2.094), c(4.189)], lit: true }; },
  splash: (r: Roll, p: Vec3, v: Vec3 = [0, 0, 0]): Seed => ({ tex: `particle/splash_${Math.floor(r() * 4)}`, p, v: plus(v, [some(r) * 0.06, 0.1 + r() * 0.12, some(r) * 0.06]), life: 8 / (r() * 0.8 + 0.2), size: 0.1 + r() * 0.08, g: 0.04 }),
  bubble: (r: Roll, p: Vec3): Seed => ({ tex: 'particle/bubble', p, v: [some(r) * 0.02, 0.03, some(r) * 0.02], life: 8 / (r() * 0.8 + 0.2), size: 0.05 + r() * 0.12, g: -0.002, drag: 0.85 }),
  portal: (r: Roll, p: Vec3, v: Vec3): Seed => { const f = r() * 0.6 + 0.4; return { tex: row('generic', 8)[Math.floor(r() * 8)], p, life: 40 + r() * 10, size: 0.1 + r() * 0.04, color: [f * 0.9, f * 0.3, f], lit: true, grow: (k) => 1 - (1 - k) ** 2, path: (k) => { const n = 1 - (-k + k * k * 2); return [p[0] + v[0] * n, p[1] + v[1] * n + (1 - k), p[2] + v[2] * n]; } }; },
  spell: (r: Roll, p: Vec3, color: Vec3, kind: 'spell' | 'effect' = 'effect'): Seed => ({ tex: kind === 'spell' ? SPELL : EFFECT, p, v: [some(r) * 0.01, 0.03 + r() * 0.03, some(r) * 0.01], life: 8 / (r() * 0.8 + 0.2), size: base(r) * 0.75, color, g: -0.004, drag: 0.96 }),
  ink: (r: Roll, p: Vec3, v: Vec3, color: Vec3, lit = false): Seed => ({ tex: GENERIC, p, v: plus(v, jitter(r, 0.05)), life: 12 / (r() * 0.8 + 0.2), size: 1, color, lit, drag: 0.92, floor: false }),
  flame: (r: Roll, p: Vec3): Seed => ({ tex: 'particle/flame', p, v: [some(r) * 0.01, some(r) * 0.01 + 0.01, some(r) * 0.01], life: 8 / (r() * 0.8 + 0.2) + 4, size: base(r), lit: true, drag: 0.96, grow: (k) => 1 - k * k * 0.5 }),
  dragon: (r: Roll, p: Vec3, v: Vec3): Seed => ({ tex: ['particle/generic_5', 'particle/generic_6', 'particle/generic_7'], p, v, life: 20 / (r() * 0.8 + 0.2), size: base(r) * 0.75 * 2, color: [0.72 + r() * 0.16, 0, 0.82 + r() * 0.16], lit: true, drag: 0.96 }),
  glow: (r: Roll, p: Vec3): Seed => ({ tex: 'particle/glow', p, v: jitter(r, 0.015), life: 8 / (r() * 0.8 + 0.2) * 3, size: 0.15 + r() * 0.1, color: r() < 0.5 ? [0.6, 1, 0.8] : [0.08, 0.4, 0.4], lit: true, fade: true }),
  blast: (r: Roll, p: Vec3, big = 2): Seed => ({ tex: row('explosion', 16), p, life: 6 + Math.floor(r() * 4), size: big * 2, color: grey(r() * 0.6 + 0.4), lit: true }),
  gust: (r: Roll, p: Vec3, big = 2): Seed => ({ tex: row('gust', 12), p, life: 12 + Math.floor(r() * 4), size: big, lit: true }),
  boom: (p: Vec3): Seed => ({ tex: row('sonic_boom', 16), p, life: 16, size: 3, lit: true }),
  crit: (r: Roll, p: Vec3, v: Vec3): Seed => ({ tex: 'particle/critical_hit', p, v, life: 10 / (r() * 0.8 + 0.6), size: 0.15 + r() * 0.1, color: grey(0.6 + r() * 0.3), g: 0.02, drag: 0.7 }),
  spark: (r: Roll, p: Vec3, v: Vec3 = [0, 0, 0]): Seed => ({ tex: row('glitter', 8, true), p, v, life: 30 + r() * 12, size: 0.25, lit: true, drag: 0.91, g: 0.0005 }),
  drop: (tex: string, r: Roll, p: Vec3, color?: Vec3): Seed => ({ tex, p, life: 16 / (r() * 0.8 + 0.2), size: 0.16, color, g: 0.007 }),
  dot: (r: Roll, p: Vec3, color: Vec3, size = 0.08, v: Vec3 = [0, 0, 0]): Seed => ({ tex: 'particle/generic_0', p, v, life: 20 / (r() * 0.8 + 0.2), size, color, drag: 0.99 }),
};
/** Ein Wurf: ein Bild fliegt von `from` los. */
export const throwOne = (t: number, start: number, tex: string, from: Vec3, v: Vec3, { size = 0.5, g = 0.03, life = 24, lit = false } = {}): Puff[] => spray(t, start, start, 1, () => ({ tex, p: from, v, life, size, g, lit, drag: 0.99 }));

/* ---------- Bilder dazu ---------- */
const stored = new WeakMap<PixelImage, PixelImage[]>();
/** Zerlegt ein Blockbild in 16 kleine Stücke, wie beim Abbauen. */
function pieces(image: PixelImage): PixelImage[] {
  let list = stored.get(image);
  if (!list) {
    const s = Math.max(1, image.width >> 2), rows = Math.max(1, Math.min(image.width, image.height) / s);
    list = Array.from({ length: 16 }, (_, n) => { const out = blankImage(s, s), x0 = (n % 4) * s, y0 = (Math.floor(n / 4) % rows) * s; for (let y = 0; y < s; y++) out.data.set(image.data.subarray(((y0 + y) * image.width + x0) * 4, ((y0 + y) * image.width + x0 + s) * 4), y * s * 4); return out; });
    stored.set(image, list);
  }
  return list;
}
const SERIES: Record<string, number> = { generic: 8, spell: 8, effect: 8, glitter: 8, explosion: 16, gust: 12, sonic_boom: 16, splash: 4 };
async function series(tex: string, face: (tex: string) => Promise<PixelImage | null>): Promise<PixelImage[]> {
  const m = tex.match(/^particle\/(\w+)_\d+$/), all = m && SERIES[m[1]] ? Array.from({ length: SERIES[m[1]] }, (_, i) => `particle/${m[1]}_${i}`) : [tex];
  return (await Promise.all(all.map(face))).filter((i): i is PixelImage => !!i);
}
const sheets = new Map<string, FxSheet['image']>(), ids = new WeakMap<PixelImage, number>();
let next = 0;
const idOf = (i: PixelImage) => { let n = ids.get(i); if (!n) ids.set(i, (n = ++next)); return n; };
/** Legt die Bilder zusammen und stellt die Partikel an ihren Platz. `pose` = Standpunkt, nach vorn zeigt −z. */
export async function buildFx(puffs: Puff[], pose: Pose, scale: number, face: (tex: string) => Promise<PixelImage | null>): Promise<FxSheet[]> {
  const groups = new Map<string, { frames: PixelImage[]; dots: Dot[]; lit: boolean }>(), at = new Vector3(), round = (n: number) => Math.round(n * 1000) / 1000;
  for (const p of puffs) {
    const whole = await face(p.tex), image = whole && (p.crop === undefined ? whole : pieces(whole)[p.crop]);
    if (!image || !(p.size > 0.001)) continue;
    const key = `${image.width}x${image.height}${p.lit ? '!' : ''}`, g = groups.get(key) ?? { frames: [], dots: [], lit: !!p.lit };
    groups.set(key, g);
    // Immer die ganze Bilderfolge: So entsteht nicht für jeden Zeitpunkt ein neues Gesamtbild.
    if (!g.frames.includes(image)) for (const i of p.crop === undefined ? await series(p.tex, face) : pieces(whole)) if (!g.frames.includes(i) && i.width === image.width && i.height === image.height) g.frames.push(i);
    const frame = g.frames.indexOf(image);
    at.set(p.at[0], p.at[1], -p.at[2]).applyMatrix4(pose.m);
    g.dots.push({ at: at.toArray().map(round) as Vec3, width: round(p.size * scale), height: round(p.size * scale * (image.height / image.width)), roll: p.roll ?? 0, frame, color: [...(p.color ?? [1, 1, 1]), p.alpha ?? 1].map(round) as Dot['color'] });
  }
  return [...groups.values()].map(({ frames, dots, lit }) => {
    // Feste Reihenfolge, damit dieselben Bilder auch dasselbe Gesamtbild ergeben.
    const order = frames.map((f, i) => [idOf(f), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i), key = order.map((i) => idOf(frames[i])).join(), { width: w, height: h } = frames[0];
    let image = sheets.get(key);
    if (!image) {
      image = blankImage(w * frames.length, h);
      order.forEach((f, n) => { for (let y = 0; y < h; y++) image!.data.set(frames[f].data.subarray(y * w * 4, (y + 1) * w * 4), (y * w * frames.length + n * w) * 4); });
      if (sheets.size > 300) sheets.clear();
      sheets.set(key, image);
    }
    return { image, count: frames.length, lit, dots: dots.map((d) => ({ ...d, frame: order.indexOf(d.frame) })) };
  });
}

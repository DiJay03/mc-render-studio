import { Color, Vector3, type BufferGeometry } from 'three';
import { cellAt, materialOf, type Cells } from './blocks';
import type { PropValue, Vec3 } from './nodes';
import { parseOrigin } from './packBlocks';
import type { PixelImage } from './pixels';
import { rgb } from './pixels';

/** So viele Lichter rechnet der Shader je Bild. Gibt es mehr, zählen die hellsten und nächsten. */
export const MAX_LIGHTS = 24;
/** Auf so viele Stellen verteilt sich das Licht eines Objekts höchstens. */
const PER_OBJECT = 4;

type Rgb = [number, number, number];
/** Ein Stück Oberfläche: Mitte in Blöcken, Farbe (sRGB 0–1), Fläche. */
export interface Spot { at: Vec3; color: Rgb; area: number }
/** Eine leuchtende Stelle eines Objekts: Farbe linear. */
export interface Point { at: Vec3; color: Rgb; weight: number; /** Flackern dieser Stelle, 0–1 */ dim?: number }
/** Steht in userData.lights. Alles mit demselben `owner` gehört zu einem Objekt und teilt sich dessen Stärke. */
export interface Source {
  owner: string; points: Point[]; shine: number; aura: number; size: number;
  /** Eigene Farbe statt der aus dem Modell */
  color: string | null;
  /** Lichtstelle von Hand statt aus den Pixeln */
  anchor?: boolean;
  /** Nur Ersatz, wenn das Objekt keine leuchtenden Pixel hat */
  spare?: boolean;
  /** Jede Stelle hat die volle Stärke (Blöcke) */
  each?: boolean;
  /** Licht kommt von einer echten Lampe mit Schatten */
  real?: boolean;
}
export interface Light { owner: string; at: Vector3; color: Rgb; shine: number; aura: number; size: number; real: boolean }

const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const luminance = (c: Rgb) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
/** Wie sehr eine Farbe nach Licht aussieht: hell oder kräftig. Graues Metall und Holz bleiben weit unten. */
export const heat = (c: Rgb) => { const max = Math.max(...c); return luminance(c) * 0.75 + (max - Math.min(...c)) * 0.25; };
const apart = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 1.7321;

/** Oberfläche einer Form. Ohne `image` stehen die Farben an den Ecken. */
export function spotsOf(geometry: BufferGeometry, image: PixelImage | null, plain: Rgb = [1, 1, 1]): Spot[] {
  const pos = geometry.getAttribute('position'), col = geometry.getAttribute('color'), uv = geometry.getAttribute('uv'), index = geometry.index, count = index ? index.count : pos.count, out: Spot[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3();
  for (let i = 0; i + 2 < count; i += 3) {
    const [u, v, w] = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    a.fromBufferAttribute(pos, u); b.fromBufferAttribute(pos, v); c.fromBufferAttribute(pos, w);
    const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
    if (area < 1e-9) continue;
    if (!image || !uv) {
      if (col && col.itemSize > 3 && col.getW(u) < 0.05) continue;
      p.copy(a).add(b).add(c).divideScalar(3);
      out.push({ at: p.toArray(), color: col ? [srgb(col.getX(u)), srgb(col.getY(u)), srgb(col.getZ(u))] : plain, area });
      continue;
    }
    // Die Textur wird in einem Raster abgetastet, das zu ihren Pixeln passt.
    const size = Math.max(...[[u, v], [u, w], [v, w]].map(([m, n]) => Math.max(Math.abs(uv.getX(m) - uv.getX(n)) * image.width, Math.abs(uv.getY(m) - uv.getY(n)) * image.height)));
    const n = Math.min(24, Math.max(1, Math.round(size)));
    for (let s = 0; s < n; s++) for (let t = 0; t < n - s; t++) for (const d of t < n - s - 1 ? [1 / 3, 2 / 3] : [1 / 3]) {
      const k = (s + d) / n, l = (t + d) / n, m = 1 - k - l;
      const x = Math.min(image.width - 1, Math.max(0, Math.floor((uv.getX(u) * m + uv.getX(v) * k + uv.getX(w) * l) * image.width))), y = Math.min(image.height - 1, Math.max(0, Math.floor((uv.getY(u) * m + uv.getY(v) * k + uv.getY(w) * l) * image.height))), o = (y * image.width + x) * 4;
      if (image.data[o + 3] < 13) continue;
      p.set(0, 0, 0).addScaledVector(a, m).addScaledVector(b, k).addScaledVector(c, l);
      out.push({ at: p.toArray(), color: [image.data[o] / 255, image.data[o + 1] / 255, image.data[o + 2] / 255], area: area / (n * n) });
    }
  }
  return out;
}

/** Findet die Farbe, die an einem Modell leuchtet (Scheibe der Laterne, Gesicht des Kürbisses), und wie ähnlich andere Pixel ihr sein dürfen. */
export function detectGlow(spots: Spot[]): { glowColor: string; glowRange: number } {
  const all = { glowColor: '#ffffff', glowRange: 100 }, total = spots.reduce((s, q) => s + q.area, 0);
  if (!total) return all;
  const sorted = spots.map((q) => ({ ...q, heat: heat(q.color) })).sort((a, b) => b.heat - a.heat), mean = sorted.reduce((s, q) => s + q.heat * q.area, 0) / total;
  // Ein einzelner heller Punkt soll nicht allein bestimmen, wie hell „hell“ ist.
  let sum = 0;
  const top = sorted.find((q) => (sum += q.area) >= total * 0.02)!.heat;
  if (top - mean < 0.04) return all;
  const cut = top - (top - mean) * 0.4, lit = sorted.filter((q) => q.heat >= cut), dark = sorted.filter((q) => q.heat < cut);
  const weight = lit.reduce((s, q) => s + q.area, 0), center = [0, 1, 2].map((i) => lit.reduce((s, q) => s + q.color[i] * q.area, 0) / weight) as Rgb;
  // So weit, dass fast alles Helle dabei ist, aber kaum Dunkles.
  const near = lit.map((q) => ({ d: apart(q.color, center), area: q.area })).sort((a, b) => a.d - b.d);
  let best = 0.08, score = -Infinity;
  for (let r = 0.08; r <= 0.5; r += 0.02) {
    const inside = near.reduce((s, q) => s + (q.d < r * 0.9 ? q.area : 0), 0) / weight, wrong = dark.reduce((s, q) => s + (apart(q.color, center) < r * 0.9 ? q.area : 0), 0) / weight;
    if (inside - wrong * 1.5 > score + 1e-3) { score = inside - wrong * 1.5; best = r; }
  }
  return { glowColor: `#${center.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`, glowRange: Math.round(best * 100) };
}

/** Fasst leuchtende Flächen zu wenigen Stellen zusammen. Bei `range` 100 % zählt alles, Helles aber mehr. */
export function pointsOf(spots: Spot[], color: string, range: number, cell = 0.25): Point[] {
  const like = rgb(color).map((v) => v / 255) as Rgb, r = range / 100, bins = new Map<string, Point>();
  for (const q of spots) {
    // Gleiche Rechnung wie im Shader, damit Licht und leuchtende Pixel zusammenpassen.
    const off = r >= 1 ? 0 : apart(q.color, like), t = Math.min(1, Math.max(0, (off - r * 0.8) / (r * 0.2))), on = r >= 1 ? 1 : 1 - t * t * (3 - 2 * t), h = heat(q.color), w = on * q.area * h * h;
    if (w < 1e-7) continue;
    const key = q.at.map((v) => Math.floor(v / cell)).join(), c = q.color.map(linear) as Rgb, b = bins.get(key);
    if (!b) bins.set(key, { at: [...q.at], color: c, weight: w });
    else { const k = w / (b.weight + w); for (let i = 0; i < 3; i++) { b.at[i] += (q.at[i] - b.at[i]) * k; b.color[i] += (c[i] - b.color[i]) * k; } b.weight += w; }
  }
  return [...bins.values()];
}

/** Lichtfarbe: volle Helligkeit und etwas kräftiger als die Pixel, sonst wirkt das Licht blass. */
const vivid = (c: Rgb): Rgb => { const max = Math.max(...c, 1e-4); return c.map((v) => Math.pow(v / max, 1.25)) as Rgb; };
const toRgb = (hex: string): Rgb => { const c = new Color(hex); return [c.r, c.g, c.b]; };

/** Verteilt ein Objekt auf höchstens `max` Stellen: erst weit auseinander liegende suchen, dann den Rest der nächsten zuschlagen. */
function cluster(points: Point[], max: number, gap: number): Point[] {
  const far = (a: Point, b: Point) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
  const seeds = [points.reduce((a, b) => (b.weight > a.weight ? b : a))];
  while (seeds.length < max) {
    const next = points.reduce((best, p) => { const d = Math.min(...seeds.map((s) => far(s, p))); return d > best.d ? { p, d } : best; }, { p: points[0], d: gap });
    if (next.d <= gap) break;
    seeds.push(next.p);
  }
  const out: (Point | null)[] = seeds.map(() => null);
  for (const p of points) {
    const n = seeds.reduce((best, s, i) => (far(s, p) < far(seeds[best], p) ? i : best), 0), b = out[n];
    if (!b) { out[n] = { at: [...p.at], color: [...p.color], weight: p.weight, dim: p.dim }; continue; }
    const k = p.weight / (b.weight + p.weight);
    for (let i = 0; i < 3; i++) { b.at[i] += (p.at[i] - b.at[i]) * k; b.color[i] += (p.color[i] - b.color[i]) * k; }
    b.weight += p.weight;
  }
  return out.filter((p) => !!p);
}

/** Alle Lichter eines Bildes. Die Stellen von `sources` liegen schon in Weltkoordinaten. */
export function gatherLights(sources: Source[], eye: Vec3): Light[] {
  const owners = new Map<string, Source[]>(), out: Light[] = [];
  for (const s of sources) if (s.shine > 0 || s.aura > 0) owners.set(s.owner, [...(owners.get(s.owner) ?? []), s]);
  for (const [owner, list] of owners) {
    const [s] = list, lamp = { owner, size: s.size, real: list.some((l) => l.real) }, seen = list.filter((l) => !l.anchor && !l.spare).flatMap((l) => l.points), anchor = list.find((l) => l.anchor), spare = list.find((l) => l.spare);
    const colorOf = (p: Point) => (s.color ? toRgb(s.color) : vivid(p.color));
    if (s.each) { for (const p of seen) out.push({ ...lamp, at: new Vector3(...p.at), color: colorOf(p), shine: s.shine * p.weight * (p.dim ?? 1), aura: s.aura * Math.sqrt(p.weight) * (p.dim ?? 1) }); continue; }
    const total = seen.reduce((n, p) => n + p.weight, 0);
    const own = anchor ? anchor.points.map((p) => ({ ...p, color: total ? [0, 1, 2].map((i) => seen.reduce((n, q) => n + q.color[i] * q.weight, 0) / total) as Rgb : p.color })) : total ? cluster(seen, lamp.real ? 1 : PER_OBJECT, 0.3) : spare?.points ?? [];
    const sum = own.reduce((n, p) => n + p.weight, 0);
    for (const p of own) out.push({ ...lamp, at: new Vector3(...p.at), color: colorOf(p), shine: (s.shine * p.weight) / sum, aura: s.aura * Math.sqrt(p.weight / sum) });
  }
  if (out.length <= MAX_LIGHTS) return out;
  const rank = (l: Light) => (l.shine + l.aura * 2) / (4 + l.at.distanceToSquared(new Vector3(...eye)));
  return out.map((l) => [rank(l), l] as const).sort((a, b) => b[0] - a[0]).slice(0, MAX_LIGHTS).map(([, l]) => l);
}

/** Helligkeit beim Flackern, 1 = volle Stärke. `at` läuft von 0 bis 100 % und schließt sich ohne Sprung. */
export function flickerAt(amount: number, at: number, seed = 0): number {
  const t = (at / 100) * Math.PI * 2, wave = 0.5 * Math.sin(t * 3 + seed * 1.7) + 0.3 * Math.sin(t * 7 + seed * 2.9) + 0.2 * Math.sin(t * 13 + seed * 4.1);
  return 1 - (amount / 100) * (0.35 - 0.35 * wave);
}

/* ---------- Blöcke ---------- */

const WARM = '#ffb04a', SOUL = '#45d8ff';
/** Docht je nach Anzahl der Kerzen, in Sechzehnteln */
const WICKS: Record<string, Vec3[]> = { 1: [[8, 8, 8]], 2: [[6, 7, 8], [10, 8, 7]], 3: [[8, 5, 10], [6, 7, 8], [9, 8, 7]], 4: [[7, 5, 9], [10, 7, 9], [6, 7, 6], [9, 8, 6]] };
export interface BlockLight { color: string; /** Lichtstufe im Spiel, 0–1 */ level: number; at: Vec3; flames: Vec3[]; soul: boolean }
const LEVELS: [RegExp, string, number, Vec3?][] = [
  [/soul_(wall_)?torch|soul_lantern|soul_campfire|soul_fire/, SOUL, 0.7], [/redstone_(wall_)?torch/, '#ff3a1c', 0.5], [/redstone_lamp/, '#ffb75e', 1],
  [/copper_(wall_)?torch|copper_lantern/, '#7dff9a', 0.9], [/torch|lantern$|campfire|^fire$/, WARM, 0.95], [/^sea_lantern|conduit|beacon/, '#bff4ff', 1], [/^end_rod/, '#fff2e0', 0.95],
  [/glowstone|shroomlight/, '#ffc46a', 1], [/jack_o_lantern/, '#ffb52e', 1], [/ochre_froglight/, '#ffe08a', 1], [/verdant_froglight/, '#b9ff9a', 1], [/pearlescent_froglight/, '#ffc2ee', 1],
  [/nether_portal/, '#a24dff', 0.75], [/crying_obsidian|respawn_anchor/, '#9a3dff', 0.6], [/amethyst_cluster/, '#c58aff', 0.35], [/sea_pickle/, '#c8ff8a', 0.6], [/magma_block/, '#ff6a1c', 0.3], [/glow_lichen/, '#9fffd0', 0.4],
  [/cave_vines/, '#ffb24a', 0.9], [/furnace|smoker/, '#ff9a3c', 0.85], [/copper_bulb/, '#ffb97a', 0.9], [/candle/, WARM, 0.5], [/^lava/, '#ff7a1c', 1],
];
const OWN: Record<string, [string, number]> = { lava: ['#ff7a1c', 1], lamp: ['#ffc46a', 1], crystal: ['#8affef', 1] };
/** Leuchtet dieser Block im Spiel, und wo? */
export function blockLight(cell: string, origin: string | null): BlockLight | null {
  const material = materialOf(cell);
  if (!origin) { const own = OWN[material]; return own ? { color: own[0], level: own[1], at: [0.5, 0.5, 0.5], flames: [], soul: false } : null; }
  const [id, p] = parseOrigin(origin);
  if (p.lit === 'false' || /^(redstone_lamp|furnace|blast_furnace|smoker|.*copper_bulb|.*candle(_cake)?)$/.test(id) && p.lit !== 'true') return null;
  if (/cave_vines/.test(id) && p.berries !== 'true' || id === 'respawn_anchor' && !(Number(p.charges) > 0) || id === 'sea_pickle' && p.waterlogged === 'false') return null;
  const hit = LEVELS.find(([name]) => name.test(id));
  if (!hit) return null;
  const count = /candle/.test(id) ? (/_cake$/.test(id) ? '1' : p.candles ?? '1') : '', soul = /soul_/.test(id);
  // Eine Fackel an der Wand steht schräg, ihr Kopf ist zur Raummitte geneigt.
  const way = ({ north: [0, 1], south: [0, -1], west: [1, 0], east: [-1, 0] } as Record<string, [number, number]>)[p.facing ?? ''], wall = /wall_torch/.test(id) && way;
  const head: Vec3 = wall ? [0.5 + way[0] * 0.27, 0.86, 0.5 + way[1] * 0.27] : [0.5, 0.69, 0.5];
  const flames: Vec3[] = count ? (WICKS[count] ?? WICKS[1]).map((w) => [w[0] / 16, w[1] / 16 + (/_cake$/.test(id) ? 0.5 : 0), w[2] / 16] as Vec3) : /torch/.test(id) && !/redstone/.test(id) ? [head] : [];
  const at: Vec3 = /lantern$/.test(id) && !/jack|sea/.test(id) ? [0.5, p.hanging === 'true' ? 0.34 : 0.28, 0.5] : count ? [0.5, flames.reduce((s, f) => s + f[1], 0) / flames.length + 0.08, 0.5] : /torch/.test(id) ? head : /campfire|^(soul_)?fire$/.test(id) ? [0.5, 0.45, 0.5] : [0.5, 0.5, 0.5];
  return { color: hit[1], level: count ? 0.2 * Number(count) : hit[2], at, flames, soul };
}

/** Leuchtende Stellen eines Baus. Zusammenhängendes wie ein Lavasee wird zu wenigen Lichtern. */
export function blockPoints(cells: Cells, originOf: (cell: string) => string | null, flicker: number, at: number): Point[] {
  const known = new Map<string, BlockLight | null>(), bins = new Map<string, Point & { n: number }>();
  for (const [key, cell] of Object.entries(cells)) {
    let l = known.get(cell);
    if (l === undefined) known.set(cell, (l = blockLight(cell, originOf(cell))));
    if (!l) continue;
    const pos = cellAt(key), full = l.at.every((v) => v === 0.5), bin = full ? pos.map((v) => Math.floor(v / 3)).join() + l.color : key, old = bins.get(bin), here = pos.map((v, i) => v + l.at[i]) as Vec3;
    if (!old) { bins.set(bin, { at: here, color: toRgb(l.color), weight: l.level, n: 1, dim: flickerAt(flicker, at, pos[0] * 3.1 + pos[1] * 5.3 + pos[2] * 7.7) }); continue; }
    old.n++;
    for (let i = 0; i < 3; i++) old.at[i] += (here[i] - old.at[i]) / old.n;
    old.weight = l.level * Math.pow(old.n, 0.35);
  }
  return [...bins.values()].map(({ n, ...p }) => p);
}
/** Dochte und Fackelköpfe eines Baus, an denen im Spiel eine Flamme sitzt. */
export function blockFlames(cells: Cells, originOf: (cell: string) => string | null): { at: Vec3; soul: boolean }[] {
  return Object.entries(cells).flatMap(([key, cell]) => { const l = blockLight(cell, originOf(cell)), pos = cellAt(key); return l ? l.flames.map((f) => ({ at: f.map((v, i) => v + pos[i]) as Vec3, soul: l.soul })) : []; });
}

/* ---------- Voreinstellungen ---------- */

type Props = Record<string, PropValue>;
const OFF: Props = { glow: 0, glowRange: 100, glowColor: '#ffffff', halo: 0, shine: 0, aura: 0, auraSize: 1.5, shineAuto: true, shineColor: '#ffb04a', source: 'pixels', shineShadow: false, flicker: 0, fxAt: 0, flame: 0, sparks: 0 };
/** `detect` = vorher die leuchtenden Pixel suchen, sonst leuchtet das ganze Objekt. */
export const LIGHT_PRESETS: Record<string, { label: string; title: string; detect: boolean; props: Props }> = {
  lantern: { label: 'Laterne', title: 'Die hellen Pixel leuchten und geben warmes Licht ab', detect: true, props: { glow: 1.5, shine: 7, aura: 0.5, auraSize: 1.8, flicker: 12 } },
  candle: { label: 'Kerze', title: 'Flamme oben auf dem Objekt, flackerndes Licht', detect: false, props: { shine: 5, aura: 0.6, auraSize: 1.2, shineAuto: false, shineColor: '#ffa53c', source: 'top', flicker: 30, flame: 1 } },
  embers: { label: 'Glut', title: 'Heiße Stellen glühen, Funken steigen auf', detect: true, props: { glow: 2, shine: 6, aura: 0.45, auraSize: 1.6, shineAuto: false, shineColor: '#ff6a1c', flicker: 25, sparks: 24 } },
  soul: { label: 'Seelenfeuer', title: 'Kaltes blaues Leuchten', detect: true, props: { glow: 1.3, shine: 6, aura: 0.6, auraSize: 2, shineAuto: false, shineColor: '#3fd6ff', halo: 0.5, haloColor: '#3fd6ff', flicker: 15, sparks: 10 } },
  toxic: { label: 'Giftig', title: 'Das ganze Objekt strahlt giftgrün', detect: false, props: { glow: 0.25, shine: 8, enchanted: true, glint: 1.6, glintColor: '#6dff1f', aura: 0.55, auraSize: 2.4, shineAuto: false, shineColor: '#6dff1f', halo: 0.9, haloColor: '#6dff1f', sparks: 18 } },
  magic: { label: 'Magie', title: 'Das ganze Objekt strahlt violett', detect: false, props: { glow: 0.2, shine: 7, enchanted: true, glint: 1.6, glintColor: '#b44dff', aura: 0.55, auraSize: 2.2, shineAuto: false, shineColor: '#b44dff', halo: 0.9, haloColor: '#b44dff', sparks: 18 } },
};
/** Was eine Voreinstellung an einem Objekt ändert. Felder, die es nicht hat, bleiben weg. */
export function presetProps(name: string, have: Props, found: { glowColor: string; glowRange: number } | null): Props {
  // Der farbige Schimmer gehört zur Voreinstellung. Eine Verzauberung in eigener Farbe bleibt dagegen.
  const own = Object.values(LIGHT_PRESETS).some((q) => q.props.glintColor === have.glintColor);
  const p = LIGHT_PRESETS[name], all: Props = { ...OFF, ...(own && { enchanted: false, glint: 1, glintColor: '#9a4dff' }), ...p?.props, ...(p?.detect && found) };
  return Object.fromEntries(Object.entries(all).filter(([k]) => k in have));
}

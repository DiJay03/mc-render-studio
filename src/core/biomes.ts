import { BIOMES, type Tint } from './packBlocks';
import { LINEAR } from './pixels';

/** Welches Biom über welcher Spalte liegt. `data` enthält je Spalte ein Zeichen, erst x, dann z. */
export interface Biomes { x: number; z: number; w: number; d: number; names: string[]; data: string; /** Angaben zu Biomen aus Datenpaketen der Welt */ own?: Record<string, BiomeLook> }
/** Was aus der Beschreibung eines Bioms für die Farben zählt. */
export interface BiomeLook { temperature: number; downfall: number; grass?: string; leaves?: string; dry?: string; water?: string; shade?: 'swamp' | 'dark_forest' }
export type BiomeTint = Extract<Tint, 'grass' | 'leaves' | 'dry' | 'water'>;
export const isBiomeTint = (t: Tint | undefined): t is BiomeTint => !!t && t[0] !== '#';
/** Farben je Spalte, linear und 0 bis 1. */
export type Tints = Pick<Biomes, 'x' | 'z' | 'w' | 'd'> & Record<BiomeTint, Float32Array>;

const FIRST = 48, MAX_NAMES = 2000, NAME = /^[a-z0-9_.-]+:[a-z0-9_./-]{1,100}$/, HEX = /^#[0-9a-f]{6}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Ältere Nummern der Biome (bis 1.17). */
const NUMBERS: Record<number, string> = Object.fromEntries([
  ...'ocean plains desert windswept_hills forest taiga swamp river nether_wastes the_end frozen_ocean frozen_river snowy_plains snowy_plains mushroom_fields mushroom_fields beach desert forest taiga windswept_hills jungle jungle sparse_jungle deep_ocean stony_shore snowy_beach birch_forest birch_forest dark_forest snowy_taiga snowy_taiga old_growth_pine_taiga old_growth_pine_taiga windswept_forest savanna savanna_plateau badlands wooded_badlands badlands small_end_islands end_midlands end_highlands end_barrens warm_ocean lukewarm_ocean cold_ocean deep_lukewarm_ocean deep_lukewarm_ocean deep_cold_ocean deep_frozen_ocean'.split(' ').entries(),
  [127, 'the_void'], [129, 'sunflower_plains'], [130, 'desert'], [131, 'windswept_gravelly_hills'], [132, 'flower_forest'], [133, 'taiga'], [134, 'swamp'], [140, 'ice_spikes'], [149, 'jungle'], [151, 'sparse_jungle'], [155, 'old_growth_birch_forest'], [156, 'old_growth_birch_forest'], [157, 'dark_forest'], [158, 'snowy_taiga'],
  [160, 'old_growth_spruce_taiga'], [161, 'old_growth_spruce_taiga'], [162, 'windswept_gravelly_hills'], [163, 'windswept_savanna'], [164, 'windswept_savanna'], [165, 'eroded_badlands'], [166, 'wooded_badlands'], [167, 'badlands'], [168, 'bamboo_jungle'], [169, 'bamboo_jungle'], [170, 'soul_sand_valley'], [171, 'crimson_forest'], [172, 'warped_forest'], [173, 'basalt_deltas'], [174, 'dripstone_caves'], [175, 'lush_caves'],
]);
/** Vor 1.18 hießen manche Biome anders. */
const RENAMED: Record<string, string> = {
  mountains: 'windswept_hills', mountain_edge: 'windswept_hills', wooded_mountains: 'windswept_forest', gravelly_mountains: 'windswept_gravelly_hills', modified_gravelly_mountains: 'windswept_gravelly_hills', snowy_tundra: 'snowy_plains', snowy_mountains: 'snowy_plains', jungle_edge: 'sparse_jungle', modified_jungle_edge: 'sparse_jungle', modified_jungle: 'jungle',
  stone_shore: 'stony_shore', giant_tree_taiga: 'old_growth_pine_taiga', giant_spruce_taiga: 'old_growth_spruce_taiga', tall_birch_forest: 'old_growth_birch_forest', tall_birch_hills: 'old_growth_birch_forest', shattered_savanna: 'windswept_savanna', shattered_savanna_plateau: 'windswept_savanna', wooded_badlands_plateau: 'wooded_badlands', badlands_plateau: 'badlands', mushroom_field_shore: 'mushroom_fields',
};
export const biomeByNumber = (n: number) => `minecraft:${NUMBERS[n & 255] ?? 'plains'}`;
export function biomeName(v: string): string {
  const name = v.includes(':') ? v : `minecraft:${v}`, short = name.replace('minecraft:', ''), now = RENAMED[short] ?? RENAMED[short.replace(/_hills$/, '')];
  return now ? `minecraft:${now}` : name;
}
/** Ähnlichstes Biom aus der eigenen Auswahl, wenn die Dateien des Spiels fehlen. */
export function similarBiome(name: string): string {
  if (Object.hasOwn(BIOMES, name)) return name;
  const n = name.replace(/^[^:]*:/, '');
  const found = ([[/swamp/, 'swamp'], [/cherry/, 'cherry'], [/snow|ice_|frozen|grove|jagged|slopes/, 'snowy'], [/desert|savanna|badlands|nether|crimson|warped|soul_sand|basalt/, 'desert'], [/jungle|mushroom/, 'jungle'], [/taiga|windswept|stony|cold/, 'taiga'], [/forest/, 'forest']] as const).find(([r]) => r.test(n));
  return found?.[1] ?? 'plains';
}

const color = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? `#${(v & 0xffffff).toString(16).padStart(6, '0')}` : typeof v === 'string' && HEX.test(v.toLowerCase()) ? v.toLowerCase() : undefined);
/** Liest „worldgen/biome/….json“. */
export function readLook(json: unknown): BiomeLook | null {
  if (!isObj(json)) return null;
  const e = isObj(json.effects) ? json.effects : {}, unit = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d), shade = e.grass_color_modifier;
  const all: Partial<BiomeLook> = { grass: color(e.grass_color), leaves: color(e.foliage_color), dry: color(e.dry_foliage_color), water: color(e.water_color), shade: shade === 'swamp' || shade === 'dark_forest' ? shade : undefined };
  return { temperature: unit(json.temperature, 0.8), downfall: unit(json.downfall, 0.4), ...Object.fromEntries(Object.entries(all).filter(([, v]) => v)) };
}
/** Farbänderungen, die das Spiel für manche Biome fest eingebaut hat. */
export function shaded(hex: string, shade: BiomeLook['shade']): string {
  if (shade === 'swamp') return '#6a7039';
  return shade === 'dark_forest' ? `#${(((parseInt(hex.slice(1), 16) & 0xfefefe) + 0x28340a) >> 1).toString(16).padStart(6, '0')}` : hex;
}

/** Baut die Karte aus Namen je Spalte. Spalten ohne Angabe bekommen das häufigste Biom. */
export function makeBiomes(x: number, z: number, w: number, d: number, at: ArrayLike<string | null | undefined>): Biomes | null {
  const names: string[] = [], index = new Map<string, number>(), count: number[] = [], ids = new Int32Array(w * d).fill(-1);
  for (let i = 0; i < w * d; i++) {
    const n = at[i];
    if (!n || !NAME.test(n)) continue;
    let k = index.get(n);
    if (k === undefined) { if (names.length >= MAX_NAMES) continue; index.set(n, (k = names.push(n) - 1)); count.push(0); }
    ids[i] = k;
    count[k]++;
  }
  if (!names.length) return null;
  const main = count.indexOf(Math.max(...count));
  return { x, z, w, d, names, data: Array.from(ids, (k) => String.fromCharCode(FIRST + (k < 0 ? main : k))).join('') };
}
const mains = new WeakMap<Biomes, string>();
/** Das häufigste Biom */
export function mainBiome(b: Biomes): string {
  let m = mains.get(b);
  if (!m) { const count = new Map<string, number>(); for (const c of b.data) count.set(c, (count.get(c) ?? 0) + 1); mains.set(b, (m = b.names[[...count].sort((p, q) => q[1] - p[1])[0][0].charCodeAt(0) - FIRST])); }
  return m;
}
export const biomeAt = (b: Biomes, x: number, z: number) => b.names[b.data.charCodeAt(Math.min(b.d - 1, Math.max(0, z - b.z)) * b.w + Math.min(b.w - 1, Math.max(0, x - b.x))) - FIRST];

/** Prüft Angaben aus einer Projektdatei. */
export function checkBiomes(v: unknown): Biomes | null {
  if (!isObj(v)) return null;
  const { x, z, w, d, names, data } = v, whole = (n: unknown, max: number): n is number => Number.isInteger(n) && Math.abs(n as number) <= max;
  if (!whole(x, 2048) || !whole(z, 2048) || !whole(w, 1024) || !whole(d, 1024) || w < 1 || d < 1 || typeof data !== 'string' || data.length !== w * d) return null;
  if (!Array.isArray(names) || !names.length || names.length > MAX_NAMES || !names.every((n) => typeof n === 'string' && NAME.test(n))) return null;
  for (let i = 0; i < data.length; i++) if (!names[data.charCodeAt(i) - FIRST]) return null;
  const own = Object.fromEntries(Object.entries(isObj(v.own) ? v.own : {}).flatMap(([n, l]) => {
    if (!names.includes(n) || !isObj(l)) return [];
    const look = readLook({ ...l, effects: { grass_color: l.grass, foliage_color: l.leaves, dry_foliage_color: l.dry, water_color: l.water, grass_color_modifier: l.shade } });
    return look ? [[n, look]] : [];
  }));
  return { x, z, w, d, names: names as string[], data, ...(Object.keys(own).length > 0 && { own }) };
}

const linear = (v: number) => { const i = Math.min(254, Math.floor(v)), f = v - i; return LINEAR[i] * (1 - f) + LINEAR[i + 1] * f; };
/** Farben je Spalte, wie im Spiel über 5 × 5 Blöcke gemittelt. `colors` = Farbe je Name. */
export function blendTints(b: Biomes, colors: Record<BiomeTint, string[]>): Tints {
  const { w, d } = b, out = { x: b.x, z: b.z, w, d } as Tints, R = 2;
  for (const kind of ['grass', 'leaves', 'dry', 'water'] as const) {
    const rgb = colors[kind].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))), from = new Float32Array(w * d * 3), mid = new Float32Array(w * d * 3), to = new Float32Array(w * d * 3);
    for (let i = 0; i < w * d; i++) from.set(rgb[b.data.charCodeAt(i) - FIRST], i * 3);
    const pass = (src: Float32Array, dst: Float32Array, step: number, n: number, other: number, lines: number) => {
      for (let l = 0; l < lines; l++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let o = -R; o <= R; o++) sum += src[(l * other + Math.min(n - 1, Math.max(0, i + o)) * step) * 3 + c];
        dst[(l * other + i * step) * 3 + c] = sum / (R * 2 + 1);
      }
    };
    pass(from, mid, 1, w, w, d);
    pass(mid, to, w, d, 1, w);
    for (let i = 0; i < to.length; i++) to[i] = linear(to[i]);
    out[kind] = to;
  }
  return out;
}
/** Stelle in den Farblisten; außerhalb gilt der nächste Rand. */
export const tintIndex = (t: Tints, x: number, z: number) => (Math.min(t.d - 1, Math.max(0, z - t.z)) * t.w + Math.min(t.w - 1, Math.max(0, x - t.x))) * 3;

import { BufferAttribute, BufferGeometry, DataTexture, NearestFilter, SRGBColorSpace } from 'three';
import { hash, smooth } from './noise';
import { blankImage, mix, rgb, type PixelImage } from './pixels';
import type { Panel } from './shapes';
import { guessOrigin, parseOrigin, type PackLook } from './packBlocks';
import type { Quad } from './models';
import { tintIndex, type BiomeTint, type Tints } from './biomes';
import type { Vec3 } from './nodes';

/** Gesetzte Blöcke: „x,y,z“ → Material, wahlweise mit „|“ und Form. Block (0,0,0) reicht von 0 bis 1.
 *  Material: Vorlage aus BLOCKS, Verweis auf ein eigenes Bild oder ein Muster mit Farben wie „planks~7a5836“.
 *  Form: „b“ + Kisten zu je sechs Ziffern (0–g = 0–16), „x“ = gekreuzte Flächen, „ax“/„az“ = liegender Stamm, „n“ = nur mit den Modellen des Spiels sichtbar.
 *  Dahinter steht nach einem weiteren „|“ bei Blöcken aus Minecraft ihr Name im Spiel; damit findet ein Texturepack die richtigen Bilder. */
export type Cells = Record<string, string>;
export const MAX_CELLS = 400000;
export const MAX_COORD = 256;
export const cellKey = (c: readonly number[]) => c.join();
export const cellAt = (key: string) => key.split(',').map(Number) as Vec3;
export const materialOf = (cell: string) => { const i = cell.indexOf('|'); return i < 0 ? cell : cell.slice(0, i); };
export const formOf = (cell: string) => cell.split('|')[1] ?? '';
export const isCross = (cell: string) => formOf(cell) === 'x';
export const isPart = (cell: string) => formOf(cell)[0] === 'b';
const origins = new Map<string, string | null>();
/** Name des Blocks im Spiel samt Eigenschaften, notfalls aus dem Muster erschlossen. */
export function originOfCell(cell: string): string | null {
  let o = origins.get(cell);
  if (o === undefined) {
    const [material, form = '', name] = cell.split('|');
    const axis = form === 'ax' ? 'x' : form === 'az' ? 'z' : null, guess = name || guessOrigin(material);
    if (origins.size > 50000) origins.clear();
    origins.set(cell, (o = guess && !name && axis ? `${guess}[axis=${axis}]` : guess));
  }
  return o;
}

type Color = string | [number, number, number, number];
/** Pixel eines 16 × 16 großen Bildes, y von oben. */
type Paint = (x: number, y: number) => Color;
interface BlockDef {
  label: string;
  /** glass = durchscheinend, glow = leuchtet selbst */
  kind?: 'glass' | 'glow';
  side: Paint; top?: Paint; bottom?: Paint;
  /** Jede Seite zufällig drehen, damit sich das Muster nicht wiederholt. Mit eigener Oberseite werden die Seiten nur gespiegelt. */
  turn?: boolean;
}

const shade = (hex: string, by: number) => '#' + mix(rgb(hex), by > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(by)).map((v) => v.toString(16).padStart(2, '0')).join('');
/** Ruhige Fläche mit wenigen Flecken, wie in gemalten Minecraft-Bildern. */
const flecks = (base: string, seed: number, dark = 0.12, light = 0.1, amount = 0.2): Paint => (x, y) => {
  const n = hash(x >> 1, y >> 1, seed) * 0.6 + hash(x, y, seed + 1) * 0.4;
  return n < amount ? shade(base, -dark) : n > 1 - amount ? shade(base, light) : base;
};
/** Ziegel: `w` × `h` Pixel, jede zweite Reihe versetzt, helle Ober- und dunkle Unterkante. */
const bricks = (base: string, joint: string, w: number, h: number, seed: number): Paint => (x, y) => {
  const row = Math.floor(y / h), at = (x + (row % 2) * (w >> 1)) % 16, col = Math.floor(at / w);
  if (y % h === h - 1 || at % w === w - 1) return joint;
  const own = shade(base, (hash(col, row, seed) - 0.5) * 0.18);
  return y % h === 0 ? shade(own, 0.12) : hash(x, y, seed) < 0.1 ? shade(own, -0.1) : own;
};
const cobble = (base: string, joint: string, seed: number, moss?: string): Paint => (x, y) => {
  let first = 99, second = 99, id = 0;
  for (let cy = -1; cy <= 4; cy++) for (let cx = -1; cx <= 4; cx++) {
    const [mx, my] = [(cx + 4) % 4, (cy + 4) % 4];
    const d = Math.hypot(x + 0.5 - (cx + 0.2 + hash(mx, my, seed) * 0.6) * 4, (y + 0.5 - (cy + 0.2 + hash(mx, my, seed + 1) * 0.6) * 4) * 1.2);
    if (d < first) { second = first; first = d; id = my * 4 + mx; } else if (d < second) second = d;
  }
  if (second - first < 0.75) return joint;
  const own = moss && smooth(x / 5, y / 5, seed + 5) > 0.55 ? moss : base;
  return shade(own, (hash(id, 3, seed) - 0.5) * 0.24);
};
const planks = (base: string, seed: number): Paint => (x, y) => {
  const row = y >> 2, cut = Math.floor(hash(row, 1, seed) * 16);
  if (y % 4 === 3) return shade(base, -0.32);
  if (x === cut) return shade(base, -0.24);
  return shade(base, (hash(row, 2, seed) - 0.5) * 0.12 - (hash(x >> 2, y, seed) < 0.22 ? 0.09 : 0));
};
const bark = (base: string, seed: number): Paint => (x, y) => shade(base, hash(x, 0, seed) < 0.3 ? -0.25 : hash(x, y >> 2, seed) < 0.2 ? -0.12 : hash(x, 1, seed) > 0.8 ? 0.1 : 0);
const rings = (wood: string, rind: string): Paint => (x, y) => {
  const r = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
  return r > 7 ? rind : Math.floor(r) % 2 ? shade(wood, -0.16) : wood;
};
const leaves = (base: string, seed: number): Paint => (x, y) => {
  const n = hash(x >> 2, y >> 1, seed) * 0.6 + hash(x >> 1, y >> 1, seed + 1) * 0.4;
  return n < 0.2 ? shade(base, -0.3) : n < 0.42 ? shade(base, -0.13) : n > 0.8 ? shade(base, 0.14) : base;
};
const ore = (color: string, seed: number, stone = '#7d8289'): Paint => {
  const rock = flecks(stone, 21);
  const spots = [[3, 3], [10, 2], [6, 8], [12, 9], [3, 12], [9, 13]];
  return (x, y) => {
    for (const [sx, sy] of spots) { const dx = x - sx, dy = y - sy; if (Math.abs(dx) + Math.abs(dy) <= 1 + Math.floor(hash(sx, sy, seed) * 1.6)) return dx + dy < 0 ? shade(color, 0.45) : dx + dy > 0 ? shade(color, -0.25) : color; }
    return rock(x, y);
  };
};
const gem = (base: string): Paint => (x, y) => {
  if (x === 0 || y === 0) return shade(base, 0.45);
  if (x === 15 || y === 15) return shade(base, -0.35);
  return (x + y) % 11 < 2 ? shade(base, 0.3) : x + y > 19 ? shade(base, -0.1) : base;
};
const plain = (base: string): Paint => (x, y) => (hash(x >> 2, y >> 2, 5) < 0.18 ? shade(base, -0.04) : base);
const dirt = flecks('#8a5f3f', 11, 0.16, 0.12);
/** Oben eine Schicht mit unregelmäßigem Rand. */
const capped = (cap: Paint, below: Paint, seed: number): Paint => (x, y) => (y < 3 + Math.floor(hash(x, 0, seed) * 3) ? cap(x, y) : below(x, y));
const alpha = (p: Paint, a: number): Paint => (x, y) => { const c = p(x, y); return [...rgb(c as string), a] as Color; };
const grassTop = flecks('#74ad43', 1, 0.1, 0.09), snowTop = flecks('#eef4fb', 3, 0.05, 0.4, 0.14);

/** Selbst gezeichnete Vorlagen, bewusst ruhiger als im Spiel. */
export const BLOCKS: Record<string, BlockDef> = {
  grass: { label: 'Gras', side: capped(grassTop, dirt, 7), top: grassTop, bottom: dirt, turn: true },
  dirt: { label: 'Erde', side: dirt, turn: true },
  sand: { label: 'Sand', side: flecks('#e3cfa0', 4, 0.07, 0.25, 0.16), turn: true },
  sandstone: { label: 'Sandstein', side: (x, y) => (y < 3 || y === 9 ? shade('#d9bf8b', y === 2 || y === 9 ? -0.14 : 0.12) : flecks('#d9bf8b', 6, 0.07)(x, y)), top: flecks('#e0c997', 6, 0.06) },
  redsand: { label: 'Roter Sand', side: flecks('#c9743a', 8, 0.1, 0.1, 0.16), turn: true },
  snow: { label: 'Schnee', side: capped(snowTop, dirt, 9), top: snowTop, bottom: dirt, turn: true },
  stone: { label: 'Stein', side: flecks('#868b92', 21, 0.09, 0.08), turn: true },
  cobble: { label: 'Bruchstein', side: cobble('#8f949b', '#565a61', 31) },
  mossy: { label: 'Bemooster Bruchstein', side: cobble('#8f949b', '#4f5a48', 31, '#6f8f4a') },
  bricks: { label: 'Steinziegel', side: bricks('#8a8f97', '#5d6168', 16, 8, 41) },
  darkbricks: { label: 'Verliesziegel', side: bricks('#4b505c', '#2b2e37', 8, 8, 42) },
  redbricks: { label: 'Ziegel', side: bricks('#a9563f', '#c9b3a4', 8, 4, 43) },
  planks: { label: 'Bretter', side: planks('#bd9058', 51) },
  darkplanks: { label: 'Dunkle Bretter', side: planks('#6b4527', 52) },
  log: { label: 'Stamm', side: bark('#6d5133', 53), top: rings('#c39a62', '#5a4229') },
  birch: { label: 'Birkenstamm', side: (x, y) => (hash(x >> 2, y, 54) < 0.13 ? '#3d3b37' : shade('#dfdccf', hash(x, y, 55) < 0.2 ? -0.08 : 0)), top: rings('#d8bf8a', '#dfdccf') },
  leaves: { label: 'Laub', side: leaves('#4f8f32', 61), turn: true },
  darkleaves: { label: 'Tannengrün', side: leaves('#2f6644', 62), turn: true },
  pinkleaves: { label: 'Kirschblüten', side: leaves('#eda3c4', 63), turn: true },
  cactus: { label: 'Kaktus', side: (x, y) => (x % 4 === 3 ? '#2f6b2b' : x % 4 === 1 && y % 5 === 2 ? '#d7e3a6' : '#4d9440'), top: rings('#6bb058', '#2f6b2b') },
  gemore: { label: 'Diamanterz', side: ore('#4fd6dc', 71) },
  goldore: { label: 'Golderz', side: ore('#f2c33c', 72) },
  gold: { label: 'Goldblock', side: gem('#f2c33c') },
  gem: { label: 'Diamantblock', side: gem('#5bdbe0') },
  obsidian: { label: 'Obsidian', side: flecks('#1d1730', 73, 0.35, 0.16, 0.22) },
  white: { label: 'Beton Weiß', side: plain('#dfe3e6') },
  black: { label: 'Beton Schwarz', side: plain('#23262d') },
  red: { label: 'Beton Rot', side: plain('#b3372e') },
  blue: { label: 'Beton Blau', side: plain('#2f62b8') },
  yellow: { label: 'Beton Gelb', side: plain('#edb52c') },
  glass: { label: 'Glas', kind: 'glass', side: (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? [214, 238, 244, 235] : (x + y === 7 || x + y === 8) && x > 1 && y > 1 ? [255, 255, 255, 150] : [190, 226, 236, 38]) },
  ice: { label: 'Eis', kind: 'glass', side: alpha((x, y) => (smooth(x / 3 + y / 5, y / 2, 81) > 0.7 ? '#d8ecff' : '#8fbcf5'), 205) },
  water: { label: 'Wasser', kind: 'glass', side: alpha((x, y) => (smooth(x / 6, y / 1.6, 82) > 0.72 ? '#7fc4ee' : '#2f7fc4'), 190) },
  lava: { label: 'Lava', kind: 'glow', side: (x, y) => { const n = smooth(x / 4, y / 3, 83) * 0.7 + hash(x >> 1, y >> 1, 84) * 0.3; return n < 0.3 ? '#a82f08' : n < 0.5 ? '#df5a0c' : n < 0.72 ? '#f68a1c' : '#ffc94a'; }, turn: true },
  lamp: { label: 'Leuchtstein', kind: 'glow', side: (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? '#8a6233' : hash(x >> 2, y >> 2, 85) < 0.4 ? '#ffdf8a' : hash(x >> 1, y >> 1, 86) < 0.3 ? '#d99a3c' : '#f8c265') },
  crystal: { label: 'Leuchtkristall', kind: 'glow', side: (x, y) => (smooth(x / 3, y / 3, 87) > 0.62 ? '#e9fffb' : hash(x >> 1, y >> 1, 88) < 0.35 ? '#25b5c4' : '#5fe6e4') },
};

/** Pflanzen als Bild mit durchsichtigem Rand. */
const CLEAR: Color = [0, 0, 0, 0];
const tuft = (base: string, seed: number): Paint => (x, y) => {
  const top = 3 + Math.floor(hash(x >> 1, 1, seed) * 9), lean = Math.round((15 - y) / 7 * (hash(x >> 1, 2, seed) - 0.5) * 3);
  return x + lean > 0 && x + lean < 15 && (x + lean) % 2 === 0 && y >= top ? shade(base, (15 - y) / 34 - 0.22) : CLEAR;
};
const flower = (base: string): Paint => (x, y) => {
  const d = Math.abs(x - 7) + Math.abs(y - 5);
  if (d < 4) return d === 0 ? shade(base, 0.5) : shade(base, y > 5 ? -0.12 : x < 7 ? 0.12 : 0);
  return x === 7 && y > 8 ? '#4f8a36' : (y === 12 && x > 7 && x < 11) || (y === 13 && x > 4 && x < 7) ? '#5f9a3e' : CLEAR;
};
const stalks = (base: string): Paint => (x, y) => (x % 5 === 2 || x % 5 === 3 ? (y % 6 === 5 ? shade(base, -0.3) : shade(base, x % 5 === 2 ? 0.08 : -0.1)) : CLEAR);
const flame = (base: string): Paint => (x, y) => { const h = 4 + Math.floor(hash(x >> 1, 3, 9) * 7); return y < h ? CLEAR : y > h + 5 ? shade(base, 0.45) : base; };
const tinted = (base: string): Paint => (x, y) => [...rgb(shade(base, x === 0 || y === 0 || x === 15 || y === 15 ? 0.2 : 0)), x === 0 || y === 0 || x === 15 || y === 15 ? 225 : 120] as Color;

/** Muster, die sich mit beliebigen Farben zeichnen lassen. Daraus entstehen die Blöcke eingelesener Bauten. */
const STYLES: Record<string, (a: string, b: string | undefined, seed: number) => Omit<BlockDef, 'label'>> = {
  flecks: (a, _, s) => ({ side: flecks(a, s, 0.1, 0.08), turn: true }),
  plain: (a) => ({ side: plain(a) }),
  wool: (a, _, s) => ({ side: (x, y) => shade(a, (x + y) % 4 === 0 ? -0.06 : hash(x >> 1, y >> 1, s) < 0.2 ? 0.06 : 0) }),
  bricks: (a, b, s) => ({ side: bricks(a, b ?? shade(a, -0.32), 16, 8, s) }),
  tiles: (a, b, s) => ({ side: bricks(a, b ?? shade(a, -0.28), 8, 8, s) }),
  cobble: (a, b, s) => ({ side: cobble(a, b ?? shade(a, -0.35), s) }),
  planks: (a, _, s) => ({ side: planks(a, s) }),
  bark: (a, b, s) => ({ side: bark(a, s), top: b && b !== a ? rings(b, a) : bark(a, s) }),
  leaves: (a, _, s) => ({ side: leaves(a, s), turn: true }),
  ore: (a, b, s) => ({ side: ore(a, s, b) }),
  gem: (a) => ({ side: (x, y) => (x === 0 || y === 0 ? shade(a, 0.22) : x === 15 || y === 15 ? shade(a, -0.24) : hash(x >> 2, y >> 1, 5) < 0.2 ? shade(a, -0.05) : a) }),
  pillar: (a, _, s) => ({ side: (x) => (x === 0 || x === 15 ? shade(a, -0.2) : shade(a, x % 3 === 0 ? -0.1 : hash(x, 0, s) * 0.08)), top: rings(a, shade(a, -0.12)) }),
  cap: (a, b, s) => ({ side: capped(flecks(a, s), b ? flecks(b, 11, 0.16, 0.12) : dirt, 7), top: flecks(a, s, 0.1, 0.09), bottom: b ? flecks(b, 11, 0.16, 0.12) : dirt }),
  glass: (a) => ({ kind: 'glass', side: tinted(a) }),
  glow: (a, _, s) => ({ kind: 'glow', side: (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? shade(a, -0.3) : hash(x >> 1, y >> 1, s) < 0.3 ? shade(a, 0.35) : a) }),
  torch: (a) => ({ kind: 'glow', side: (_, y) => (y < 8 ? shade(a, y < 7 ? 0.5 : 0) : '#5a4126'), top: () => shade(a, 0.5) }),
  tuft: (a, _, s) => ({ kind: 'glass', side: tuft(a, s) }), flower: (a) => ({ kind: 'glass', side: flower(a) }),
  stalks: (a) => ({ kind: 'glass', side: stalks(a) }), sprite: (a) => ({ kind: 'glass', side: flame(a) }),
};
const made = new Map<string, Omit<BlockDef, 'label'> | null>();
/** Beschreibung einer Vorlage oder eines Musters, null bei eigenen Bildern und Unbekanntem. */
export function blockDef(material: string): Omit<BlockDef, 'label'> | null {
  if (Object.hasOwn(BLOCKS, material)) return BLOCKS[material];
  let d = made.get(material);
  if (d === undefined) {
    const [, style, a, b] = material.match(/^([a-z]+)~([0-9a-f]{6})(?:~([0-9a-f]{6}))?$/) ?? [];
    d = style && Object.hasOwn(STYLES, style) ? STYLES[style]('#' + a, b && '#' + b, parseInt(a, 16) % 997) : null;
    made.set(material, d);
  }
  return d;
}
export const isShape = (s: string) => /^(x|n|ax|az|b(?:[0-9a-g]{6}){1,9})$/.test(s);

const paint = (p: Paint): PixelImage => {
  const image = blankImage(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = p(x, y); image.data.set(typeof c === 'string' ? [...rgb(c), 255] : c, (y * 16 + x) * 4); }
  return image;
};
const painted = new Map<string, PixelImage[]>();
/** Bilder für oben, Seite und unten. */
export function blockFaces(block: string): PixelImage[] {
  let p = painted.get(block);
  if (!p) {
    const { side, top = side, bottom = top } = blockDef(block) ?? BLOCKS.stone;
    painted.set(block, (p = [paint(top), paint(side), paint(bottom)]));
  }
  return p;
}

type Kind = 'solid' | 'glass' | 'glow';
/** Bilder aus einem Texturepack: je Seite eine oder mehrere Varianten. */
export interface PackImages { look: PackLook; images: PixelImage[][] }
/** Fläche aus einem Modell des Spiels samt fertig eingefärbtem Bild. */
export interface GameQuad extends Quad { image: PixelImage; /** Graues Bild, das erst im Netz die Farbe seines Bioms bekommt */ shade?: BiomeTint }
export interface GameModel { parts: { weight: number; quads: GameQuad[] }[][] }
/** Ruhende Flüssigkeit, ganzes Bild der Strömung und der Ausschnitt für die Seiten. */
export type FluidImages = [still: PixelImage, flow: PixelImage, side: PixelImage];
export interface GameImages { models: Record<string, GameModel>; fluids: { water?: FluidImages; lava?: FluidImages }; /** Flächen, die das Spiel selbst zeichnet, etwa Truhen; sie liegen in einem eigenen Netz */ extras: Record<string, Panel[]>; /** Farben je Spalte, wenn die Map eigene Biome hat */ tints?: Tints }
export const NO_GAME: GameImages = { models: {}, fluids: {}, extras: {} };

/** Welche der 16 × 16 Felder einer Blockseite bedeckt sind; `full` = alle. */
interface Cover { rows: Uint16Array; full: boolean }
interface BakedQuad { shade?: BiomeTint; p: number[]; uv: number[]; n: readonly number[]; tile: number; part: number; /** Nummer in SIDES, wenn die Fläche genau auf dem Rand liegt */ side: number; cover: Cover | null }
interface Baked { id: string; parts: { weight: number; quads: BakedQuad[] }[][]; /** Je Seite: undurchsichtig bedeckt, überhaupt bedeckt */ solid: (Cover | null)[]; any: (Cover | null)[] }
export interface Atlas {
  texture: DataTexture; tile: Record<string, number>; cols: number; rows: number; size: number; kind: Record<string, Kind>;
  /** Blöcke mit Texturen aus einem Pack, nach Namen im Spiel. */
  pack: Record<string, { look: PackLook; tiles: number[][]; kind: Kind }>;
  game: Record<string, Baked>; fluids: Partial<Record<'water' | 'lava', number[]>>; extras: GameImages['extras']; tints?: Tints;
}
const MAX_ATLAS = 8192;
const seeThrough = (i: PixelImage) => i.data.some((v, k) => k % 4 === 3 && v < 250);

/** Legt alle benutzten Bilder nebeneinander in eine Textur. `own` = eigene Bilder, die schon geladen sind. */
export function buildAtlas(materials: string[], own: Record<string, PixelImage>, packed: Record<string, PackImages> = {}, real: GameImages = NO_GAME): Atlas {
  const images: PixelImage[] = [], tile: Atlas['tile'] = {}, kind: Atlas['kind'] = {}, pack: Atlas['pack'] = {};
  for (const m of materials) {
    tile[m] = images.length;
    if (own[m]) {
      images.push(own[m], own[m], own[m]);
      kind[m] = seeThrough(own[m]) ? 'glass' : 'solid';
    } else {
      // Bis ein eigenes Bild geladen ist, steht dort Stein.
      images.push(...blockFaces(m));
      kind[m] = blockDef(m)?.kind ?? 'solid';
    }
  }
  const at = new Map<PixelImage, number>(), clear = new Map<PixelImage, boolean>();
  const tileFor = (i: PixelImage) => { let n = at.get(i); if (n === undefined) at.set(i, (n = images.push(i) - 1)); return n; };
  const game: Atlas['game'] = {}, fluids: Atlas['fluids'] = {};
  for (const [origin, m] of Object.entries(real.models)) game[origin] = bakeModel(origin, m, tileFor);
  for (const k of ['water', 'lava'] as const) if (real.fluids[k]) fluids[k] = real.fluids[k].map(tileFor);
  for (const [name, p] of Object.entries(packed)) {
    const tiles = p.images.map((list) => list.map((i) => { if (!clear.has(i)) clear.set(i, seeThrough(i)); return tileFor(i); }));
    pack[name] = { look: p.look, tiles, kind: p.look.glow ? 'glow' : p.images.some((l) => l.some((i) => clear.get(i))) ? 'glass' : 'solid' };
  }
  const cols = Math.max(1, Math.ceil(Math.sqrt(images.length))), rows = Math.max(1, Math.ceil(images.length / cols));
  // Sehr feine Packs werden bei vielen Blockarten gröber, damit die Textur auf jede Grafikkarte passt.
  const size = Math.min(Math.floor(MAX_ATLAS / cols), Math.max(16, ...images.map((i) => Math.max(i.width, i.height))));
  const data = new Uint8Array(cols * rows * size * size * 4);
  images.forEach((image, n) => {
    const x0 = (n % cols) * size, y0 = Math.floor(n / cols) * size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const from = (Math.floor((y * image.height) / size) * image.width + Math.floor((x * image.width) / size)) * 4;
      data.set(image.data.subarray(from, from + 4), ((y0 + y) * cols * size + x0 + x) * 4);
    }
  });
  const texture = new DataTexture(data, cols * size, rows * size);
  Object.assign(texture, { magFilter: NearestFilter, minFilter: NearestFilter, colorSpace: SRGBColorSpace, needsUpdate: true });
  return { texture, tile, cols, rows, size, kind, pack, game, fluids, extras: real.extras, tints: real.tints };
}

/** Ecken jeder Seite gegen den Uhrzeigersinn von außen, links unten beginnend. `face`: 0 oben, 1 Seite, 2 unten. */
const SIDES: { n: Vec3; face: number; c: Vec3[] }[] = [
  { n: [1, 0, 0], face: 1, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], face: 1, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], face: 0, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], face: 2, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], face: 1, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], face: 1, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

const layers = new WeakMap<PixelImage, 0 | 1 | 3>();
/** 0 deckend, 1 durchscheinend, 3 mit Löchern. Ein paar weiche Randpixel machen ein Bild noch nicht durchscheinend. */
function layerOf(i: PixelImage): 0 | 1 | 3 {
  let l = layers.get(i);
  if (l === undefined) {
    let soft = 0, clear = 0;
    for (let k = 3; k < i.data.length; k += 4) if (i.data[k] < 12) clear++; else if (i.data[k] < 244) soft++;
    layers.set(i, (l = soft * 20 > i.data.length / 4 ? 1 : soft + clear ? 3 : 0));
  }
  return l;
}
/** Felder, die eine rechteckige Fläche auf der Blockseite bedeckt, null bei schrägen. */
function coverOf(p: number[], axis: number): Cover | null {
  const a = axis === 0 ? 2 : 0, b = axis === 1 ? 2 : 1, us = [0, 3, 6, 9].map((i) => p[i + a]), vs = [0, 3, 6, 9].map((i) => p[i + b]);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], edge = (v: number, x: number, y: number) => Math.abs(v - x) < 1e-5 || Math.abs(v - y) < 1e-5;
  if (!us.every((u) => edge(u, u0, u1)) || !vs.every((v) => edge(v, v0, v1))) return null;
  const rows = new Uint16Array(16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + 0.5) / 16 > u0 && (x + 0.5) / 16 < u1 && (y + 0.5) / 16 > v0 && (y + 0.5) / 16 < v1) rows[y] |= 1 << x;
  return { rows, full: rows.every((r) => r === 0xffff) };
}
const join = (list: Cover[]): Cover | null => {
  if (!list.length) return null;
  const rows = new Uint16Array(16);
  for (const c of list) c.rows.forEach((r, i) => { rows[i] |= r; });
  return { rows, full: rows.every((r) => r === 0xffff) };
};
const inside = (a: Cover, b: Cover | null) => !!b && (b.full || a.rows.every((r, i) => (r & ~b.rows[i]) === 0));
const BRIGHT = /(^|[/_])(fire|flame|lava|magma|lit|glow)|_bulb_lit|lamp_on/;

function bakeModel(origin: string, m: GameModel, tileFor: (i: PixelImage) => number): Baked {
  const [id, props] = parseOrigin(origin), glows = props.lit ? props.lit === 'true' : GLOWING.test(id);
  const parts = m.parts.map((part) => part.map(({ weight, quads }) => ({ weight, quads: quads.map((q): BakedQuad => {
    const axis = q.n.findIndex((v) => Math.abs(v) > 0.9999), side = axis < 0 ? -1 : axis * 2 + (q.n[axis] > 0 ? 0 : 1), edge = side % 2 ? 0 : 1;
    const flush = side >= 0 && [0, 3, 6, 9].every((i) => Math.abs(q.p[i + axis] - edge) < 1e-5), layer = q.sheer && layerOf(q.image) ? 1 : layerOf(q.image);
    const lit = q.lit || (glows && (!props.lit || BRIGHT.test(q.tex.tex) || GLOWING.test(id)));
    return { shade: q.shade, p: q.p, uv: q.uv, n: q.n, tile: tileFor(q.image), part: lit ? 2 : layer, side: flush ? side : -1, cover: flush ? coverOf(q.p, axis) : null };
  }) })));
  const first = parts.flatMap((p) => p[0].quads), on = (side: number, all: boolean) => join(first.flatMap((q, i) => (q.side === side && q.cover && (all || layerOf(m.parts.flatMap((p) => p[0].quads)[i].image) === 0) ? [q.cover] : [])));
  return { id, parts, solid: [0, 1, 2, 3, 4, 5].map((s) => on(s, false)), any: [0, 1, 2, 3, 4, 5].map((s) => on(s, true)) };
}
/** Blöcke, die im Spiel Licht geben und ganz leuchten sollen. */
const GLOWING = /^(glowstone|sea_lantern|shroomlight|.*froglight|jack_o_lantern|(.*_)?lantern|(soul_|redstone_|copper_)?(wall_)?torch|(soul_)?fire|end_rod|redstone_lamp|(.*_)?copper_bulb|beacon|nether_portal|magma_block|sea_pickle)$/;
/** Gleiche Blöcke nebeneinander zeigen ihre Innenseiten nicht. */
const MERGES = /(glass|glass_pane|_bars|^ice|frosted_ice|slime_block|honey_block|copper_grate|nether_portal|powder_snow|tripwire)$/;
/** Pflanzen stehen im Spiel leicht versetzt. Beide Hälften hoher Pflanzen bleiben zusammen. */
const LOOSE = /^(short_grass|grass|tall_grass|fern|large_fern|dandelion|golden_dandelion|torchflower|poppy|blue_orchid|allium|azure_bluet|.*_tulip|oxeye_daisy|cornflower|wither_rose|lily_of_the_valley|closed_eyeblossom|open_eyeblossom|sunflower|lilac|rose_bush|peony|pitcher_plant|bamboo|bamboo_sapling|pointed_dripstone|mangrove_propagule|hanging_roots|nether_sprouts|crimson_roots|warped_roots|warped_fungus|crimson_fungus|small_dripleaf|seagrass|bush|firefly_bush|(short|tall)_dry_grass)$/;
/** Stehen im Spiel immer im Wasser, ohne es dazuzusagen. */
const WET = /^(kelp|kelp_plant|seagrass|tall_seagrass|bubble_column|water)$/;
/** Füllstand in Neunteln, 8 = Quelle oder fallend. */
interface Fluid { kind: 'water' | 'lava'; amount: number; falls: boolean }
function fluidOf(origin: string | null): Fluid | null {
  if (!origin) return null;
  const [id, p] = parseOrigin(origin);
  if (id === 'water' || id === 'lava') { const l = Number(p.level) || 0; return { kind: id, amount: l === 0 || l >= 8 ? 8 : 8 - l, falls: l >= 8 }; }
  return p.waterlogged === 'true' || WET.test(id) ? { kind: 'water', amount: 8, falls: false } : null;
}

/** Wächst beim Anhängen. Für große Bauten viel sparsamer als normale Listen. */
class Floats {
  data = new Float32Array(1024);
  length = 0;
  push(...v: number[]) {
    if (this.length + v.length > this.data.length) { const next = new Float32Array(this.data.length * 2); next.set(this.data); this.data = next; }
    for (const x of v) this.data[this.length++] = x;
  }
}
/** Was an einer Stelle steht, aufgelöst aus dem Text in Cells. */
interface Look { material: string; kind: 'solid' | 'glass' | 'glow'; full: boolean; axis: number; cross: boolean; boxes: number[][] | null; turn: boolean; top: boolean; tile: number;
  /** Aus dem Texturepack: Bilder je Seite und Bildausschnitte für kleine Teile */
  tiles: number[][] | null; parts?: PackLook['parts'];
  /** Nach den Dateien des Spiels */
  game?: Baked; fluid?: Fluid; loose?: boolean; empty?: boolean }
function resolve(cell: string, atlas: Atlas): Look {
  const material = materialOf(cell), form = formOf(cell), def = blockDef(material), origin = originOfCell(cell), pack = origin ? atlas.pack[origin] : undefined;
  const boxes = form[0] === 'b' ? (form.slice(1).match(/.{6}/g) ?? []).map((b) => [...b].map((c) => parseInt(c, 17) / 16)) : null;
  const axis = form === 'ax' ? 0 : form === 'az' ? 2 : 1, game = origin ? atlas.game[origin] : undefined, wet = fluidOf(origin), fluid = wet && atlas.fluids[wet.kind] ? wet : undefined;
  if (game?.parts.length || (fluid && material === fluid.kind)) return { material, kind: 'solid', full: false, axis, cross: false, boxes: null, turn: false, top: false, tile: 0, tiles: null, game: game?.parts.length ? game : undefined, fluid, loose: !!game && LOOSE.test(game.id), empty: !game?.parts.length };
  const more = { fluid, empty: form === 'n' || !!(origin && atlas.extras[origin]) };
  if (pack) {
    const { look, tiles, kind } = pack, cross = !!look.cross;
    return { material, kind, full: !boxes && !cross && !more.empty, axis, cross, boxes: cross ? null : boxes, turn: !!look.turn, top: look.turn === 'top', tile: 0, tiles, parts: look.parts, ...more };
  }
  return { material, kind: atlas.kind[material], full: !boxes && form !== 'x' && !more.empty, axis, cross: form === 'x', boxes, turn: !!def?.turn, top: !!def?.top, tile: atlas.tile[material], tiles: null, ...more };
}

type Put = (corner: number[], n: readonly number[], u: number, v: number, col: number, row: number) => void;
/** Wasser und Lava mit den Höhen und der Strömung des Spiels. */
function drawFluid(own: Look, f: Fluid, beside: (side: number) => Look | undefined, near: (x: number, y: number, z: number) => Look | undefined, atlas: Atlas, put: Put) {
  const same = (l: Look | undefined) => l?.fluid?.kind === f.kind, shuts = (l: Look | undefined, side: number) => !!l && (l.game ? !!l.game.solid[side]?.full : l.full && l.kind !== 'glass');
  const firm = (l: Look | undefined) => !!l && !l.fluid && (l.game ? l.game.solid.some((c) => c?.full) : l.full);
  // 1 = darüber steht dieselbe Flüssigkeit, -1 = fester Block ohne Flüssigkeit
  const high = (x: number, z: number): number => { const l = near(x, 0, z); return same(l) ? (same(near(x, 1, z)) ? 1 : l!.fluid!.amount / 9) : firm(l) ? -1 : 0; };
  const tiles = atlas.fluids[f.kind]!, spot = (t: number) => [tiles[t] % atlas.cols, Math.floor(tiles[t] / atlas.cols)] as const, mid = high(0, 0);
  const corner = (dx: number, dz: number): number => {
    if (mid >= 1) return 1;
    const a = high(dx, 0), b = high(0, dz);
    if (a >= 1 || b >= 1) return 1;
    let sum = 0, count = 0;
    const add = (h: number) => { if (h >= 0.8) { sum += h * 10; count += 10; } else if (h >= 0) { sum += h; count++; } };
    if (a > 0 || b > 0) { const d = high(dx, dz); if (d >= 1) return 1; add(d); }
    add(mid); add(a); add(b);
    return sum / count;
  };
  // Nordwest, Südwest, Südost, Nordost
  const h = [corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)], foot = [[0, 0], [0, 1], [1, 1], [1, 0]], eps = 0.001;
  const above = beside(2), below = beside(3);
  if (!same(above) && !(Math.min(...h) >= 1 && shuts(above, 3)) && !shuts(own, 2)) {
    let fx = 0, fz = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const l = near(dx, 0, dz), level = same(l) ? l!.fluid!.amount / 9 : 0;
      let pull = 0;
      if (level > 0) pull = f.amount / 9 - level;
      else if (!firm(l)) { const under = near(dx, -1, dz); if (same(under)) pull = f.amount / 9 - (under!.fluid!.amount / 9 - 8 / 9); }
      fx += dx * pull; fz += dz * pull;
    }
    const flows = Math.hypot(fx, fz) > 1e-4, a = Math.atan2(fz, fx) - Math.PI / 2, s = Math.sin(a) * 0.25, c = Math.cos(a) * 0.25, [col, row] = spot(flows ? 1 : 0);
    const uv = flows ? [[0.5 - c - s, 0.5 - c + s], [0.5 - c + s, 0.5 + c + s], [0.5 + c + s, 0.5 + c - s], [0.5 + c - s, 0.5 - c - s]] : foot;
    const top = foot.map(([x, z], i) => [x, Math.max(eps, h[i] - eps), z]);
    const d1 = top[2].map((v, i) => v - top[0][i]), d2 = top[3].map((v, i) => v - top[1][i]), n = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]], l = Math.hypot(...n);
    for (const up of [1, -1]) for (let k = 0; k < 4; k++) { const i = up > 0 ? k : 3 - k; put(top[i], n.map((v) => (v / l) * up), uv[i][0], 1 - uv[i][1], col, row); }
  }
  if (!same(below) && !shuts(below, 2) && !shuts(own, 3)) { const [col, row] = spot(0); for (const i of [1, 0, 3, 2]) put([foot[i][0], eps, foot[i][1]], [0, -1, 0], foot[i][0], 1 - foot[i][1], col, row); }
  // Je Seite die beiden Ecken von außen gesehen links und rechts
  for (const [side, left, right] of [[0, 2, 3], [1, 0, 1], [4, 1, 2], [5, 3, 0]]) {
    const next = beside(side), { n } = SIDES[side];
    if (same(next) || shuts(next, side ^ 1) || shuts(own, side)) continue;
    const [col, row] = spot(2), at = (i: number, y: number) => [foot[i][0] - n[0] * eps, y, foot[i][1] - n[2] * eps];
    put(at(left, 0), n, 0, 0, col, row); put(at(right, 0), n, 1, 0, col, row); put(at(right, h[right]), n, 1, h[right], col, row); put(at(left, h[left]), n, 0, h[left], col, row);
  }
}

/** Nur sichtbare Seiten. Materialgruppen: 0 deckend, 1 durchscheinend, 2 leuchtend, 3 mit Löchern. `variation` 0–1 tönt jeden Block etwas anders. */
export function buildBlocks(cells: Cells, atlas: Atlas, variation: number): BufferGeometry {
  const parts = [0, 1, 2, 3].map(() => ({ pos: new Floats(), nor: new Floats(), uv: new Floats(), col: new Floats() }));
  const box = cellBox(cells), looks: Look[] = [], index: Record<string, number> = Object.create(null);
  // Nachbarn stehen in einem Raster aus Zahlen (0 = leer), Texte zu vergleichen wäre bei großen Bauten zu langsam.
  const lo = box ? box.min.map((v) => v - 1) : [0, 0, 0], dim = box ? box.max.map((v, i) => v - lo[i] + 1) : [0, 0, 0], volume = dim[0] * dim[1] * dim[2];
  const at = (x: number, y: number, z: number) => ((y - lo[1]) * dim[2] + z - lo[2]) * dim[0] + x - lo[0];
  const grid = volume < 6e7 ? new Uint16Array(volume) : null, sparse = new Map<number, number>();
  const list = Object.keys(cells);
  for (const key of list) {
    const cell = cells[key], [x, y, z] = cellAt(key), n = (index[cell] ??= looks.push(resolve(cell, atlas)));
    if (grid) grid[at(x, y, z)] = n; else sparse.set(at(x, y, z), n);
  }
  const lookAt = (i: number) => looks[((grid ? grid[i] : sparse.get(i)) ?? 0) - 1] as Look | undefined;

  for (const key of list) {
    const [x, y, z] = cellAt(key), here = at(x, y, z), look = lookAt(here)!;
    let part = parts[look.kind === 'glass' ? 1 : look.kind === 'glow' ? 2 : 0];
    const tone = 1 + (hash(x, z, y + 77) - 0.5) * 0.5 * variation;
    // Farbe des Bioms für die nächsten Flächen
    let hue: Float32Array | null = null;
    const spot = atlas.tints ? tintIndex(atlas.tints, x, z) : 0;
    const put = (corner: number[], n: readonly number[], u: number, v: number, col: number, row: number) => {
      part.pos.push(x + corner[0], y + corner[1], z + corner[2]);
      part.nor.push(n[0], n[1], n[2]);
      // Ein Hauch nach innen, damit nie das Nachbarbild durchscheint.
      part.uv.push((col + 0.001 + u * 0.998) / atlas.cols, (row + 1 - (0.001 + v * 0.998)) / atlas.rows);
      if (hue) part.col.push(tone * hue[spot], tone * hue[spot + 1], tone * hue[spot + 2]); else part.col.push(tone, tone, tone);
    };
    // `face`: 0 oben, 1 Seite, 2 unten; `side`: Nummer in SIDES, danach richten sich Texturepacks.
    const tileOf = (face: number, side: number) => {
      const list = look.tiles?.[side], tile = list ? list[list.length > 1 ? Math.floor(hash(x + 5, z - 3, y + 31) * list.length) : 0] : look.tile + face;
      return [tile % atlas.cols, Math.floor(tile / atlas.cols)];
    };
    const beside = (side: number) => { const { n } = SIDES[side]; return lookAt(here + (n[1] * dim[2] + n[2]) * dim[0] + n[0]); };
    if (look.fluid) {
      part = parts[look.fluid.kind === 'lava' ? 2 : 1];
      if (look.fluid.kind === 'water') hue = atlas.tints?.water ?? null;
      drawFluid(look, look.fluid, beside, (dx, dy, dz) => lookAt(at(x + dx, y + dy, z + dz)), atlas, put);
      hue = null;
    }
    if (look.empty) continue;
    if (look.game) {
      const dx = look.loose ? (hash(x, z, 501) - 0.5) * 0.5 : 0, dz = look.loose ? (hash(x, z, 502) - 0.5) * 0.5 : 0;
      look.game.parts.forEach((list, k) => {
        let pick = 0;
        if (list.length > 1) { let r = hash(x + 5 + k, z - 3, y + 31) * list.reduce((s, v) => s + v.weight, 0); while (pick < list.length - 1 && (r -= list[pick].weight) >= 0) pick++; }
        for (const q of list[pick].quads) {
          if (q.side >= 0) {
            const next = beside(q.side), other = q.side ^ 1;
            if (next?.game ? !!q.cover && (inside(q.cover, next.game.solid[other]) || (next.game.id === look.game!.id && MERGES.test(next.game.id) && inside(q.cover, next.game.any[other]))) : !!next && next.full && next.kind !== 'glass') continue;
          }
          part = parts[q.part];
          hue = (q.shade && atlas.tints?.[q.shade]) ?? null;
          for (let i = 0; i < 4; i++) put([q.p[i * 3] + dx, q.p[i * 3 + 1], q.p[i * 3 + 2] + dz], q.n, q.uv[i * 2], 1 - q.uv[i * 2 + 1], q.tile % atlas.cols, Math.floor(q.tile / atlas.cols));
        }
      });
      continue;
    }
    if (look.cross) {
      const [col, row] = tileOf(1, 0), a = 0.146, b = 1 - a, s = Math.SQRT1_2;
      for (const [x0, z0, x1, z1, nx, nz] of [[a, a, b, b, -s, s], [b, b, a, a, s, -s], [a, b, b, a, s, s], [b, a, a, b, -s, -s]]) {
        [[x0, 0, z0], [x1, 0, z1], [x1, 1, z1], [x0, 1, z0]].forEach((c, i) => put(c, [nx, 0, nz], UV[i][0], UV[i][1], col, row));
      }
      continue;
    }
    for (let side = 0; side < 6; side++) {
      const { n, face, c } = SIDES[side];
      const next = lookAt(here + (n[1] * dim[2] + n[2]) * dim[0] + n[0]), axis = n[0] ? 0 : n[1] ? 1 : 2, up = n[axis] > 0;
      const hidden = !!next && (next.game ? !!next.game.solid[side ^ 1]?.full : next.full) && (next.kind !== 'glass' || next.material === look.material);
      if (look.boxes) {
        const [col, row] = tileOf(face, side), fluid = next?.boxes && next.kind === 'glass' && next.material === look.material && axis !== 1;
        for (let k = 0; k < look.boxes.length; k++) {
          const b = look.boxes[k], cutout = (look.parts?.[k] ?? look.parts?.[0])?.[face === 1 ? 0 : face === 0 ? 1 : 2];
          if (b[up ? axis + 3 : axis] === (up ? 1 : 0) && (hidden || fluid)) continue;
          for (let i = 0; i < 4; i++) {
            const p = c[i].map((v, j) => b[v ? j + 3 : j]);
            if (cutout) { put(p, n, (cutout[0] + (cutout[2] - cutout[0]) * UV[i][0]) / 16, 1 - (cutout[3] - (cutout[3] - cutout[1]) * UV[i][1]) / 16, col, row); continue; }
            put(p, n, n[0] > 0 ? 1 - p[2] : n[0] < 0 ? p[2] : n[2] < 0 ? 1 - p[0] : p[0], n[1] > 0 ? 1 - p[2] : n[1] < 0 ? p[2] : p[1], col, row);
          }
        }
        continue;
      }
      if (hidden) continue;
      // Liegende Stämme zeigen die Jahresringe an den Enden, ihre Rinde läuft mit.
      const lying = look.axis !== 1, [col, row] = lying ? (axis === look.axis ? tileOf(0, 2) : tileOf(1, 0)) : tileOf(face, side);
      const chance = look.turn ? hash(x * 3 + n[0], z * 3 + n[2], y * 3 + n[1]) : 0, free = n[1] !== 0 || !look.top;
      const turn = lying ? (axis === look.axis || (look.axis === 2 && axis === 1) ? 0 : 1) : free ? Math.floor(chance * 4) : 0, flip = !lying && !free && chance > 0.5;
      for (let i = 0; i < 4; i++) { const [u, v] = UV[flip ? i ^ 1 : (i + turn) % 4]; put(c[i], n, u, v, col, row); }
    }
  }
  const g = new BufferGeometry(), quads = parts.map((p) => p.pos.length / 12), indices = new Uint32Array(quads.reduce((a, b) => a + b, 0) * 6);
  for (const [key, name, n] of [['pos', 'position', 3], ['nor', 'normal', 3], ['uv', 'uv', 2], ['col', 'color', 3]] as const) {
    const all = new Float32Array(parts.reduce((s, p) => s + p[key].length, 0));
    let to = 0;
    for (const p of parts) { all.set(p[key].data.subarray(0, p[key].length), to); to += p[key].length; }
    g.setAttribute(name, new BufferAttribute(all, n));
  }
  let vertex = 0, i = 0;
  quads.forEach((count, m) => {
    if (count) g.addGroup(i, count * 6, m);
    for (let q = 0; q < count; q++, vertex += 4) { indices.set([vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3], i); i += 6; }
  });
  g.setIndex(new BufferAttribute(indices, 1));
  return g;
}

const boxes = new WeakMap<Cells, { min: Vec3; max: Vec3 } | null>();
/** Hülle in Blöcken. */
export function cellBox(cells: Cells) {
  let box = boxes.get(cells);
  if (box === undefined) {
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const key in cells) { const c = cellAt(key); for (let i = 0; i < 3; i++) { if (c[i] < min[i]) min[i] = c[i]; if (c[i] >= max[i]) max[i] = c[i] + 1; } }
    boxes.set(cells, (box = min[0] === Infinity ? null : { min, max }));
  }
  return box;
}

export type BuildMode = 'add' | 'remove' | 'paint';
export const BRUSHES = { 1: 'Einzeln', 3: '3 × 3', 5: '5 × 5', pillar: 'Säule', tree: 'Laubbaum', fir: 'Tanne' } as const;
export type Brush = keyof typeof BRUSHES;

/** Blöcke eines Baums über dem Boden bei [0,0,0]. Jede Stelle bekommt ihren eigenen, gleichbleibenden Wuchs. */
function tree(kind: 'tree' | 'fir', seed: number): [Vec3, string][] {
  const out: [Vec3, string][] = [], rnd = (a: number, b: number) => hash(a, b, seed);
  const h = kind === 'tree' ? 4 + Math.floor(rnd(0, 0) * 2) : 6 + Math.floor(rnd(0, 0) * 3);
  for (let y = 0; y < h; y++) out.push([[0, y, 0], 'log']);
  const disc = (y: number, r: number, corners: number) => {
    for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
      if (Math.abs(x) === r && Math.abs(z) === r && r > 0 && rnd(x * 7 + y, z * 5 + y) > corners) continue;
      if (x || z || y >= h) out.push([[x, y, z], kind === 'tree' ? 'leaves' : 'darkleaves']);
    }
  };
  if (kind === 'tree') { disc(h - 2, 2, 0.6); disc(h - 1, 2, 0.35); disc(h, 1, 0.7); disc(h + 1, 1, 0); }
  else { for (let y = 2, r = 3; y < h; y++) { disc(y, r, 0); r = r === 1 ? 2 : r - 1; } disc(h, 1, 0); disc(h + 1, 0, 1); }
  return out;
}

/** Was der Pinsel an der Stelle `at` trifft. `axis` = Richtung der angeklickten Seite. */
export function strokeCells(brush: Brush, mode: BuildMode, at: Vec3, axis: number, block: string): [Vec3, string][] {
  if (mode === 'add' && (brush === 'tree' || brush === 'fir')) return tree(brush, Math.abs(at[0] * 31 + at[2] * 17)).map(([c, m]) => [c.map((v, i) => v + at[i]) as Vec3, m]);
  if (brush === 'pillar') return [0, 1, 2, 3].map((n) => [[at[0], at[1] + (mode === 'add' ? n : -n), at[2]], block]);
  const r = typeof brush === 'number' || /^\d$/.test(brush) ? (Number(brush) - 1) / 2 : 0, out: [Vec3, string][] = [];
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    const c = [...at] as Vec3;
    c[(axis + 1) % 3] += a;
    c[(axis + 2) % 3] += b;
    out.push([c, block]);
  }
  return out;
}

/** Setzen füllt nur leere Stellen, Ersetzen nur gefüllte. Ändert sich nichts, kommt dasselbe Objekt zurück. */
export function applyStroke(cells: Cells, mode: BuildMode, stroke: [Vec3, string][]): Cells {
  const next = { ...cells };
  let count = Object.keys(cells).length, changed = false;
  for (const [c, m] of stroke) {
    const key = cellKey(c), old = next[key];
    if (mode === 'remove' ? !old : mode === 'paint' ? !old || old === m : !!old || count >= MAX_CELLS || c.some((v) => Math.abs(v) > MAX_COORD)) continue;
    if (mode === 'remove') delete next[key]; else next[key] = m;
    if (mode === 'add') count++;
    changed = true;
  }
  return changed ? next : cells;
}

/** Schichten von `from` bis unter `top`; `skin` liegt obenauf. */
function column(out: Cells, x: number, z: number, top: number, skin: string, under: string, deep: string, from = -3) {
  for (let y = from; y < top; y++) out[`${x},${y},${z}`] = y === top - 1 ? skin : y >= top - 3 ? under : deep;
}
/** Höhe eines Geländes, das zur Mitte hin eben ist und nach hinten in Stufen ansteigt. Vorn bleibt es flach, damit nichts vor der Kamera steht. */
const terrace = (x: number, z: number, seed: number, high: number) => {
  const far = Math.max(0, Math.hypot((x + 0.5) * 0.8, z + 0.5) - 4) / 10, back = Math.min(1, Math.max(0, (4 - z) / 12));
  return Math.max(0, Math.round(Math.min(1, far) * back * (0.35 + smooth(x / 5, z / 5, seed)) * high));
};
const area = (r: number, fn: (x: number, z: number, out: Cells) => void): Cells => {
  const out: Cells = {};
  for (let x = -r; x < r; x++) for (let z = -r; z < r; z++) fn(x, z, out);
  return out;
};

/** Fertige Grundlagen. Ihre Oberkante liegt in der Mitte auf Höhe 0, dort steht die Figur. */
export const LANDS: { name: string; build: () => Cells }[] = [
  { name: 'Wiese', build: () => area(8, (x, z, o) => column(o, x, z, 0, 'grass', 'dirt', 'stone', -2)) },
  { name: 'Hügel', build: () => {
    let land = area(14, (x, z, o) => column(o, x, z, terrace(x, z, 3, 5), 'grass', 'dirt', 'stone'));
    for (const [x, z, kind] of [[-9, -6, 'tree'], [8, -8, 'tree'], [-3, -12, 'fir'], [11, -1, 'fir']] as const) land = applyStroke(land, 'add', strokeCells(kind, 'add', [x, terrace(x, z, 3, 5), z], 1, ''));
    return land;
  } },
  { name: 'Wüste', build: () => area(14, (x, z, o) => column(o, x, z, terrace(x, z, 8, 4), 'sand', 'sand', 'sandstone')) },
  { name: 'Insel', build: () => area(8, (x, z, o) => {
    const r = Math.hypot(x + 0.5, z + 0.5) + smooth(x / 3, z / 3, 5) * 2.4;
    if (r < 8.6) column(o, x, z, r < 5.6 ? 0 : -1, r < 5.6 ? 'grass' : 'sand', r < 5.6 ? 'dirt' : 'sand', 'sand');
  }) },
  { name: 'Verlies', build: () => {
    const out = area(8, (x, z, o) => { o[`${x},-1,${z}`] = hash(x, z, 4) < 0.18 ? 'mossy' : hash(x, z, 5) < 0.2 ? 'cobble' : 'bricks'; });
    for (let x = -8; x < 8; x++) for (let y = 0; y < 7; y++) {
      const post = (((x + 8) % 5) + 5) % 5 === 0;
      out[`${x},${y},-6`] = post ? 'bricks' : hash(x, y, 6) < 0.12 ? 'mossy' : 'darkbricks';
      if (post) out[`${x},${y},-5`] = y === 3 ? 'lamp' : 'bricks';
    }
    return out;
  } },
];

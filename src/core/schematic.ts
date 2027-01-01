import type { Cells } from './blocks';
import type { Vec3 } from './nodes';
import { MAX_CELLS, MAX_COORD } from './blocks';
import { connects, modernBlock, translate } from './minecraft';
import { biomeName, makeBiomes, type Biomes } from './biomes';
import { isOrigin, originOf } from './packBlocks';
import { dyeAt, MAX_THINGS, readBlockEntity, readEntity, stateOrigin, type Thing } from './things';
import { parseNbt, unpack, type Nbt, type NbtObject } from './nbt';

export interface Schematic {
  cells: Cells;
  /** Breite, Höhe und Tiefe in Blöcken, ohne leeren Rand. */
  size: [number, number, number];
  count: number;
  /** Namen, für die ohne die Modelle des Spiels Stein steht. */
  unknown: string[];
  /** Unsichtbare Blöcke im Inneren wurden weggelassen. */
  hollow: boolean;
  /** Schilder, Banner, Köpfe, Rahmen, Displays … */
  things: Thing[];
  /** Entities, die das Programm nicht zeichnen kann, mit Anzahl */
  skipped: Record<string, number>;
  /** Biome je Spalte, wenn die Datei sie enthält */
  biomes: Biomes | null;
}
/** Unsichtbares, auch im Spiel */
const NOTHING = /^(minecraft:)?(air|cave_air|void_air|structure_void|barrier|light|moving_piston|undefined)$/;
export type State = { name: string; props: Record<string, string> };
/** Ein Quader voller Blöcke. `at` liefert die Nummer in `states`, Reihenfolge x, dann z, dann y. */
export interface Region { size: [number, number, number]; origin: [number, number, number]; states: State[]; at: ArrayLike<number>; tiles?: Tagged[]; entities?: Tagged[]; old?: boolean;
  /** Biom an einer Stelle im Bereich */
  biome?: (x: number, y: number, z: number) => string | null;
  /** Höhlen auffüllen. Der Wert ist die Höhe von Weltkoordinate 0 im Bereich; darunter liegt Tiefenschiefer */
  ground?: number }
/** Zusatzdaten mit Ort im Bereich */
export interface Tagged { pos: number[]; data: NbtObject }

/** Auch im Spiel unsichtbar oder leer */
/** Mitfahrer stehen in ihrem Fahrzeug, mit eigenem Ort in der Welt. */
const posOf = (d: NbtObject) => { const l = Array.isArray(d.Pos) ? d.Pos.map(Number) : []; return l.length === 3 && l.every(Number.isFinite) ? l : null; };
const QUIET = /^(marker|interaction|area_effect_cloud|item_display|block_display|text_display|armor_stand|item|experience_orb|XPOrb|lightning_bolt|ArmorStand|Item|player)$/;
/** Ab so vielen Blöcken entfallen die im Inneren, die niemand sieht. */
const HOLLOW_FROM = 60000;
const MAX_VOLUME = 120e6;
const TOO_MANY = `Der Bau hat zu viele sichtbare Blöcke (mehr als ${MAX_CELLS.toLocaleString('de-DE')}). Bitte einen kleineren Ausschnitt nehmen.`;

const obj = (v: Nbt | undefined): NbtObject | null => (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) ? (v as NbtObject) : null);
const int = (v: Nbt | undefined) => (typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : NaN);
const broken = () => new Error('Die Datei ist beschädigt oder hat ein unbekanntes Format.');
const volumeOf = (size: number[]) => {
  const v = size[0] * size[1] * size[2];
  if (!size.every((n) => Number.isInteger(n) && n > 0)) throw broken();
  if (v > MAX_VOLUME) throw new Error(`Der Bereich ist mit ${size.join(' × ')} Blöcken zu groß. Bitte in Minecraft einen kleineren Ausschnitt speichern.`);
  return v;
};
export const tags = (v: Nbt | undefined): NbtObject[] => (Array.isArray(v) ? v : []).map(obj).filter((x) => x !== null);
const three = (v: Nbt | undefined) => { const l = Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v as Nbt[], int) : []; return l.length === 3 && l.every(Number.isFinite) ? l : null; };
const named = (list: NbtObject[], k = ['x', 'y', 'z']): Tagged[] => list.flatMap((data) => { const pos = k.map((n) => int(data[n])); return pos.every(Number.isFinite) ? [{ pos, data }] : []; });
/** Ort von Entities: Je nach Programm zählt er ab der Ecke des Baus oder als Weltkoordinate. Es gilt, was im Bau liegt. */
function entitiesIn(list: NbtObject[], size: number[], corners: (number[] | null)[]): Tagged[] {
  const all = list.flatMap((e): Tagged[] => { const inner = obj(e.Data), data = inner ? { ...inner, id: e.Id ?? inner.id } : e, pos = three(e.Pos ?? inner?.Pos); return pos ? [{ pos, data }] : []; });
  const tries = [[0, 0, 0], ...corners.filter((c) => c !== null)].map((c) => ({ c, hits: all.filter(({ pos }) => pos.every((p, i) => p - c[i] >= -1 && p - c[i] <= size[i] + 1)).length }));
  const { c } = tries.reduce((a, b) => (b.hits > a.hits ? b : a));
  return all.map(({ pos, data }) => ({ data, pos: pos.map((p, i) => p - c[i]) }));
}
export const propsOf = (v: Nbt | undefined) => Object.fromEntries(Object.entries(obj(v) ?? {}).map(([k, x]) => [k, String(x)]));
/** „minecraft:oak_log[axis=x]“ */
const stateOf = (text: string): State => {
  const [, name, list = ''] = text.match(/^([^[]*)(?:\[(.*)\])?$/) ?? [, text];
  return { name: name!, props: Object.fromEntries(list.split(',').filter(Boolean).map((p) => p.split('=') as [string, string])) };
};

function varints(data: Uint8Array, n: number): Uint32Array {
  const at = new Uint32Array(n);
  for (let i = 0, p = 0; i < n; i++) {
    let v = 0, shift = 0, b: number;
    do { if (p >= data.length || shift > 28) throw broken(); b = data[p++]; v |= (b & 127) << shift; shift += 7; } while (b & 128);
    at[i] = v;
  }
  return at;
}
/** Biome stehen ab Fassung 3 je Block, davor je Spalte. Fehlen sie oder sind sie beschädigt, bleibt der Bau trotzdem lesbar. */
function spongeBiomes(root: NbtObject, [w, h, l]: number[]): Region['biome'] {
  const box = obj(root.Biomes), palette = obj(box?.Palette) ?? obj(root.BiomePalette), data = box?.Data ?? root.BiomeData;
  if (!palette || !(data instanceof Uint8Array)) return undefined;
  const names: string[] = [];
  for (const [name, id] of Object.entries(palette)) names[int(id)] = biomeName(name);
  try { const at = varints(data, box ? w * h * l : w * l); return (x, y, z) => names[at[(box ? y * l + z : z) * w + x]] ?? null; } catch { return undefined; }
}

/** WorldEdit ab 1.13 (.schem), Fassung 1 bis 3. */
function readSponge(root: NbtObject): Region {
  const blocks = obj(root.Blocks) ?? root, palette = obj(blocks.Palette), data = blocks.Data ?? blocks.BlockData;
  if (!palette || !(data instanceof Uint8Array)) throw broken();
  const size = [root.Width, root.Height, root.Length].map((v) => int(v) & 0xffff) as Region['size'], n = volumeOf(size), at = varints(data, n), states: State[] = [];
  for (const [text, id] of Object.entries(palette)) states[int(id)] = stateOf(text);
  const meta = obj(root.Metadata), offset = three(root.Offset), we = obj(meta?.WorldEdit), shift = [meta?.WEOffsetX, meta?.WEOffsetY, meta?.WEOffsetZ].map((x) => int(x)), origin = three(we?.Origin);
  const corner = offset && shift.every(Number.isFinite) ? offset.map((o, i) => o - shift[i]) : null, tiles = tags(blocks.BlockEntities ?? root.BlockEntities ?? root.TileEntities);
  return {
    size, origin: [0, 0, 0], states, at, biome: spongeBiomes(root, size), tiles: tiles.flatMap((t) => { const pos = three(t.Pos); return pos ? [{ pos, data: obj(t.Data) ?? t }] : []; }),
    entities: entitiesIn(tags(root.Entities), size, [offset, corner, offset && origin && offset.map((o, i) => o + origin[i])]),
  };
}

/** MCEdit und WorldEdit bis 1.12 (.schematic) mit Blocknummern. */
export function readLegacy(root: NbtObject): Region {
  const { Blocks: low, Data: data, AddBlocks: high } = root;
  if (!(low instanceof Uint8Array) || !(data instanceof Uint8Array)) throw broken();
  const size = [root.Width, root.Height, root.Length].map((v) => int(v) & 0xffff) as Region['size'], n = volumeOf(size), at = new Uint32Array(n), states: State[] = [], index = new Map<number, number>();
  if (low.length < n || data.length < n) throw broken();
  for (let i = 0; i < n; i++) {
    const more = high instanceof Uint8Array ? (i & 1 ? high[i >> 1] >> 4 : high[i >> 1] & 15) : 0, key = (((more << 8) | low[i]) << 4) | (data[i] & 15);
    let s = index.get(key);
    if (s === undefined) { const [name, props] = modernBlock(key >> 4, key & 15); index.set(key, (s = states.push({ name, props }) - 1)); }
    at[i] = s;
  }
  const tiles = named(tags(root.TileEntities));
  for (const { pos: [x, y, z], data: d } of tiles) {
    const i = (y * size[2] + z) * size[0] + x, was = states[at[i]];
    const now = was && oldBlock(was, d);
    if (now) at[i] = states.push(now) - 1;
  }
  const [w, h, l] = size, get = (x: number, y: number, z: number) => (x < 0 || z < 0 || y < 0 || x >= w || z >= l || y >= h ? null : states[at[(y * l + z) * w + x]]);
  // Verbindungen von Zäunen und Scheiben und die obere Hälfte von Türen ergeben sich erst aus den Nachbarn.
  const joined = new Map<string, number>();
  const solid = (s: State | null, own: string) => !!s && (s.name === own || connects(s.name) === connects(own) && !/^(air|water|lava|.*(torch|slab|stairs|carpet|flower|grass|button|sign|rail|door|plate|sapling|snow|vine|ladder|wire))$/.test(s.name));
  const plain = at.slice();
  const before = (x: number, y: number, z: number) => (x < 0 || z < 0 || y < 0 || x >= w || z >= l || y >= h ? null : states[plain[(y * l + z) * w + x]]);
  for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++, i++) {
    const s = states[plain[i]];
    let props: Record<string, string> | null = null;
    if (connects(s.name)) props = Object.fromEntries(([['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]] as const).map(([d, dx, dz]) => { const o = before(x + dx, y, z + dz); return [d, String(!!o && (connects(o.name) || solid(o, s.name) || isFull(o)))]; }));
    else if (s.props.upper) props = { ...get(x, y - 1, z)?.props, half: 'upper' };
    if (!props) continue;
    // Bei hohen Pflanzen steht die Art nur unten.
    const name = s.props.upper && s.name === 'tall_grass' ? get(x, y - 1, z)?.name ?? s.name : s.name, key = name + JSON.stringify(props);
    let id = joined.get(key);
    if (id === undefined) joined.set(key, (id = states.push({ name, props }) - 1));
    at[i] = id;
  }
  return { size, origin: [0, 0, 0], states, at, tiles, entities: entitiesIn(tags(root.Entities), size, [three([root.WEOriginX, root.WEOriginY, root.WEOriginZ].map((v) => v ?? NaN))]), old: true };
}
/** Vor 1.13 standen Kopfart, Banner- und Bettfarbe nur in den Zusatzdaten. */
function oldBlock(s: State, d: NbtObject): State | null {
  const name = s.name.replace('minecraft:', '');
  if (/(head|skull)$/.test(name) && d.SkullType !== undefined) {
    const kind = ['skeleton', 'wither_skeleton', 'zombie', 'player', 'creeper', 'dragon'][int(d.SkullType)] ?? 'skeleton', wall = s.props.facing && !/^(up|down)$/.test(s.props.facing);
    return { name: `${kind}_${wall ? 'wall_' : ''}${/skeleton/.test(kind) ? 'skull' : 'head'}`, props: wall ? { facing: s.props.facing } : { rotation: String(int(d.Rot) & 15 || 0) } };
  }
  if (/banner$/.test(name) && d.Base !== undefined) return { ...s, name: `${dyeAt(int(d.Base), true)}_${/wall_banner$/.test(name) ? 'wall_' : ''}banner` };
  if (/bed$/.test(name) && d.color !== undefined) return { ...s, name: `${dyeAt(int(d.color), false)}_bed` };
  return null;
}
const isFull = (s: State) => { const b = translate(s.name, s.props).block; return !!b && !/\|[bx]/.test(b); };

/** Litematica: mehrere Bereiche, Nummern dicht in 64-Bit-Zahlen gepackt. */
function readLitematic(root: NbtObject): Region[] {
  return Object.values(obj(root.Regions) ?? {}).map((v) => {
    const r = obj(v), pos = obj(r?.Position), dim = obj(r?.Size), list = r?.BlockStatePalette, longs = r?.BlockStates;
    if (!pos || !dim || !Array.isArray(list) || !(longs instanceof BigUint64Array)) throw broken();
    const raw = ['x', 'y', 'z'].map((k) => int(dim[k])), size = raw.map(Math.abs) as Region['size'], n = volumeOf(size);
    const origin = ['x', 'y', 'z'].map((k, i) => int(pos[k]) + (raw[i] < 0 ? raw[i] + 1 : 0)) as Region['origin'];
    const states = list.map((s): State => ({ name: String(obj(s)?.Name), props: propsOf(obj(s)?.Properties) }));
    // Als 32-Bit-Zahlen gelesen geht das viel schneller als mit BigInt.
    const words = new Uint32Array(longs.length * 2), bits = Math.max(2, Math.ceil(Math.log2(states.length))), mask = 2 ** bits - 1, at = new Uint32Array(n);
    longs.forEach((q, i) => { words[i * 2] = Number(q & 0xffffffffn); words[i * 2 + 1] = Number(q >> 32n); });
    if (words.length * 32 < n * bits) throw broken();
    for (let i = 0; i < n; i++) {
      const bit = i * bits, w = Math.floor(bit / 32), o = bit % 32;
      at[i] = ((words[w] >>> o) | (o + bits > 32 ? words[w + 1] << (32 - o) : 0)) & mask;
    }
    return { size, origin, states, at, tiles: named(tags(r!.TileEntities)), entities: entitiesIn(tags(r!.Entities), size, [raw.map((s) => (s < 0 ? s + 1 : 0))]) };
  });
}

/** Konstruktionsblock (.nbt): Liste einzelner Blöcke. */
function readStructure(root: NbtObject): Region {
  const list = root.palette ?? (Array.isArray(root.palettes) ? root.palettes[0] : undefined), blocks = root.blocks, dim = root.size;
  if (!Array.isArray(list) || !Array.isArray(blocks) || !Array.isArray(dim)) throw broken();
  const size = dim.map(int) as Region['size'], at = new Uint32Array(volumeOf(size)), states: State[] = [{ name: 'air', props: {} }, ...list.map((s): State => ({ name: String(obj(s)?.Name), props: propsOf(obj(s)?.Properties) }))];
  for (const b of blocks) {
    const o = obj(b), pos = o?.pos;
    if (!o || !Array.isArray(pos)) throw broken();
    const [x, y, z] = pos.map(int);
    if (x >= 0 && y >= 0 && z >= 0 && x < size[0] && y < size[1] && z < size[2]) at[(y * size[2] + z) * size[0] + x] = int(o.state) + 1;
  }
  return {
    size, origin: [0, 0, 0], states, at, tiles: tags(blocks).flatMap((b) => { const pos = three(b.pos), data = obj(b.nbt); return pos && data ? [{ pos, data }] : []; }),
    entities: tags(root.entities).flatMap((e) => { const pos = three(e.pos), data = obj(e.nbt); return pos && data ? [{ pos, data }] : []; }),
  };
}

const AXIOM = 0x0ae5bb36;
/** Blaupause von Axiom (.bp): Kopf, Vorschaubild, dann die Blöcke in Würfeln zu 16³. Biome stehen nicht darin. */
function axiomBlocks(file: Uint8Array): Uint8Array {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let at = 4;
  const next = () => { if (at + 4 > file.length) throw broken(); const n = view.getInt32(at); at += 4; if (n < 0 || at + n > file.length) throw broken(); at += n; return file.subarray(at - n, at); };
  next(); next();
  return next();
}
/** Auch ohne Leerzeichen-Blöcke: `structure_void` und `void_air` bedeuten „hier nichts setzen“. */
function readAxiom(root: NbtObject): Region[] {
  const list = (Array.isArray(root.BlockRegion) ? root.BlockRegion : []).map((v) => {
    const r = obj(v), box = obj(r?.BlockStates), palette = box?.palette, data = box?.data;
    if (!r || !Array.isArray(palette) || !palette.length) throw broken();
    const states = palette.map((s): State => ({ name: String(obj(s)?.Name), props: propsOf(obj(s)?.Properties) })), at = new Uint16Array(4096);
    if (data instanceof BigUint64Array) {
      const bits = Math.max(4, Math.ceil(Math.log2(states.length))), each = Math.floor(64 / bits), mask = BigInt(2 ** bits - 1);
      if (data.length * each < 4096) throw broken();
      for (let i = 0; i < 4096; i++) at[i] = Number((data[Math.floor(i / each)] >> BigInt((i % each) * bits)) & mask);
    } else if (states.length > 1) throw broken();
    return { pos: [int(r.X), int(r.Y), int(r.Z)], states, at };
  });
  if (!list.length) return [];
  const lo = [0, 1, 2].map((k) => list.reduce((m, r) => Math.min(m, r.pos[k]), Infinity)), hi = [0, 1, 2].map((k) => list.reduce((m, r) => Math.max(m, r.pos[k]), -Infinity));
  const size = hi.map((v, k) => (v - lo[k] + 1) * 16) as Region['size'];
  // Weit verstreute Würfel bleiben einzeln, sonst wäre der gemeinsame Bereich riesig.
  const corner = lo.map((v) => v * 16), local = (t: Tagged): Tagged => ({ ...t, pos: t.pos.map((p, k) => p - corner[k]) });
  const extra = { tiles: named(tags(root.BlockEntities)).map(local), entities: tags(root.Entities).flatMap((data) => { const pos = three(data.Pos); return pos ? [local({ pos, data })] : []; }) };
  if (size[0] * size[1] * size[2] > 60e6) {
    const single = list.map((r): Region => ({ size: [16, 16, 16], origin: r.pos.map((v, k) => (v - lo[k]) * 16) as Region['origin'], states: r.states, at: r.at }));
    return [...single, { size: [1, 1, 1], origin: [0, 0, 0], states: [{ name: 'air', props: {} }], at: [0], ...extra }];
  }
  const n = volumeOf(size), at = new Uint32Array(n), states: State[] = [{ name: 'air', props: {} }], index = new Map<string, number>();
  for (const r of list) {
    const ids = r.states.map((s) => { const key = s.name + JSON.stringify(s.props); let i = index.get(key); if (i === undefined) index.set(key, (i = states.push(s) - 1)); return i; });
    const [x0, y0, z0] = r.pos.map((v, k) => (v - lo[k]) * 16);
    for (let y = 0, i = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++, i++) at[((y0 + y) * size[2] + z0 + z) * size[0] + x0 + x] = ids[r.at[i]];
  }
  return [{ size, origin: [0, 0, 0], states, at, ...extra }];
}

/** Liest .schem, .schematic, .litematic, .nbt und .bp. Der Bau steht danach mittig auf Höhe 0. */
export async function parseSchematic(file: Uint8Array): Promise<Schematic> {
  const axiom = file.length > 16 && new DataView(file.buffer, file.byteOffset).getUint32(0) === AXIOM;
  let root = parseNbt(await unpack(axiom ? axiomBlocks(file) : file));
  root = obj(root.Schematic) ?? root;
  if (root.Materials === 'Pocket') throw new Error('Schematics der Pocket Edition werden nicht unterstützt.');
  const regions = axiom ? readAxiom(root) : root.Regions ? readLitematic(root) : root.palette || root.palettes ? [readStructure(root)] : obj(root.Blocks) || root.BlockData ? [readSponge(root)] : root.Blocks ? [readLegacy(root)] : null;
  if (!regions?.length) throw new Error('Darin stehen keine Blöcke. Unterstützt werden .schem, .schematic, .litematic, .nbt und .bp.');
  return assemble(regions);
}

/** Weiter reicht das Tageslicht nicht in Höhlen hinein. */
const DAYLIGHT = 20;
/** Füllt Höhlen, die vom Himmel aus nicht zu sehen sind. Liefert, welche Stellen nun gefüllt sind. */
function fillCaves(r: Region, dense: boolean[], stone: number): boolean {
  const [w, h, l] = r.size, layer = w * l, at = r.at as Uint16Array | Uint32Array, near = new Uint8Array(at.length);
  let sky = 0, edge: number[] = [];
  for (let c = 0; c < layer; c++) for (let i = c + layer * (h - 1); i >= 0 && !dense[at[i]]; i -= layer) { near[i] = 1; sky++; }
  // Ganz unter der Erde gibt es keinen Himmel; dann bleibt alles, wie es ist.
  if (sky < layer) return false;
  const around = (i: number, visit: (j: number) => void) => {
    const x = i % w, z = Math.floor(i / w) % l;
    if (x > 0) visit(i - 1); if (x < w - 1) visit(i + 1); if (z > 0) visit(i - w); if (z < l - 1) visit(i + w); if (i >= layer) visit(i - layer); if (i < at.length - layer) visit(i + layer);
  };
  for (let i = 0; i < at.length; i++) if (near[i] === 1) around(i, (j) => { if (!near[j] && !dense[at[j]]) { near[j] = 2; edge.push(j); } });
  for (let step = 0; step < DAYLIGHT && edge.length; step++) { const more: number[] = []; for (const i of edge) around(i, (j) => { if (!near[j] && !dense[at[j]]) { near[j] = 2; more.push(j); } }); edge = more; }
  for (let i = 0; i < at.length; i++) if (!near[i] && !dense[at[i]]) at[i] = Math.floor(i / layer) < r.ground! ? stone + 1 : stone;
  return true;
}

/** Baut aus eingelesenen Bereichen die Blöcke des Programms. */
export function assemble(regions: Region[]): Schematic {
  const unknown = new Set<string>(), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const parts = regions.map((r) => {
    const blocks = r.states.map((s) => { let t = translate(s.name, s.props); const origin = originOf(s.name, s.props);
      // Was hier keine eigene Form hat, erscheint mit den Modellen des Spiels.
      if (!t.block && isOrigin(origin) && !NOTHING.test(s.name)) t = { ...t, block: 'stone|n' };
      // Der Name im Spiel bleibt am Block, damit ein Texturepack später die passenden Bilder findet.
      return { ...t, block: t.block && isOrigin(origin) ? `${t.block}${t.block.includes('|') ? '' : '|'}|${origin}` : t.block, name: s.name, solid: !!t.block && t.known && !/\|[bxn]|^(glass|ice|water)/.test(t.block) }; });
    const stone = blocks.length, filled = r.ground !== undefined && fillCaves(r, blocks.map((b) => b.solid && !/_leaves$/.test(b.name)), stone);
    if (filled) for (const [name, props] of [['stone', {}], ['deepslate', { axis: 'y' }]] as const) blocks.push({ ...translate(name, props), block: `${translate(name, props).block}||${originOf(name, props)}`, name, solid: true });
    const [w, h, l] = r.size, used = new Uint8Array(blocks.length + 1);
    for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++, i++) {
      if (!blocks[r.at[i]]?.block) continue;
      used[r.at[i]] = 1;
      const p = [x + r.origin[0], y + r.origin[1], z + r.origin[2]];
      for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
    }
    blocks.forEach((b, i) => { if (used[i] && !b.known) unknown.add(b.name.replace('minecraft:', '')); });
    return { ...r, blocks, buried: (i: number) => filled && r.at[i] >= stone };
  });
  // Baupläne nur aus Displays oder Rüstungsständern brauchen trotzdem einen Platz; dort steht dann ein unsichtbarer Block.
  const alone = min[0] === Infinity ? parts.flatMap(({ entities = [], origin }) => entities.filter((e) => readEntity(e.data, [0, 0, 0])).map((e) => e.pos.map((p, i) => Math.floor(p + origin[i])))) : [];
  for (const p of alone) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  if (min[0] === Infinity) throw new Error('Der Bereich enthält nur Luft.');
  const size = max.map((v, i) => v - min[i] + 1) as Schematic['size'];
  if (size[0] > MAX_COORD * 2 || size[2] > MAX_COORD * 2 || size[1] > MAX_COORD) throw new Error(`Der Bau ist mit ${size.join(' × ')} Blöcken zu groß. Möglich sind ${MAX_COORD * 2} × ${MAX_COORD} × ${MAX_COORD * 2} (Breite × Höhe × Tiefe).`);
  const shift = [-min[0] - (size[0] >> 1), -min[1], -min[2] - (size[2] >> 1)];
  let total = 0;
  for (const { at, blocks } of parts) for (let i = 0; i < at.length; i++) if (blocks[at[i]]?.block) total++;

  let cells: Cells = {};
  const hollow = total > HOLLOW_FROM, tops = new Int32Array(size[0] * size[2]).fill(-1);
  // Passt eine doppelte Schale nicht, reicht auch eine einfache.
  for (const shell of hollow ? [2, 1] : [2]) {
   let count = 0;
   cells = {};
   tops.fill(-1);
   const full = parts.some(({ size: [w, h, l], origin, at, blocks }) => {
    const row = w, layer = w * l, solid = (i: number) => blocks[at[i]]?.solid;
    for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++, i++) {
      const b = blocks[at[i]]?.block;
      if (!b) continue;
      // Rundum verdeckt, auch die Nachbarn der Nachbarn: So bleibt eine doppelte Schale, und beim Abbauen entstehen keine Löcher.
      if (hollow && x >= shell && z >= shell && y >= shell && x < w - shell && z < l - shell && y < h - shell && solid(i - 1) && solid(i + 1) && solid(i - row) && solid(i + row) && solid(i - layer) && solid(i + layer)
        && (shell < 2 || (solid(i - 2) && solid(i + 2) && solid(i - 2 * row) && solid(i + 2 * row) && solid(i - 2 * layer) && solid(i + 2 * layer)))) continue;
      if (++count > MAX_CELLS) return true;
      const top = (z + origin[2] - min[2]) * size[0] + x + origin[0] - min[0];
      if (y + origin[1] - min[1] > tops[top]) tops[top] = y + origin[1] - min[1];
      cells[`${x + origin[0] + shift[0]},${y + origin[1] + shift[1]},${z + origin[2] + shift[2]}`] = b;
    }
    return false;
   });
   if (!full) break;
   if (!hollow || shell === 1) throw new Error(TOO_MANY);
  }
  // Je Spalte zählt das Biom des obersten Blocks.
  const life = parts.some((p) => p.biome) ? Array.from(tops, (y, i) => {
    const at = [i % size[0] + min[0], y + min[1], Math.floor(i / size[0]) + min[2]];
    for (const p of y < 0 ? [] : parts) { const q = at.map((v, k) => v - p.origin[k]); if (p.biome && q.every((v, k) => v >= 0 && v < p.size[k])) { const n = p.biome(q[0], q[1], q[2]); if (n) return n; } }
    return null;
  }) : null;
  const biomes = life && makeBiomes(min[0] + shift[0], min[2] + shift[2], size[0], size[2], life);
  if (alone.length) cells['0,0,0'] = 'stone|n';
  const things: Thing[] = [], skipped: Record<string, number> = {};
  for (const { origin, tiles = [], entities = [], old, buried, size: [w, , l] } of parts) {
    const local = (pos: number[]) => pos.map((p, i) => p + origin[i] + shift[i]) as Vec3;
    for (const { pos, data } of tiles) {
      const at = local(pos), key = at.join(), moved = /(^|:)(piston|moving_piston)$/i.test(String(data.id ?? data.Id)) ? stateOrigin(data.blockState) : null;
      // Gerade fahrende Kolben: Der verschobene Block steht nur in den Zusatzdaten.
      if (moved && !cells[key]) { const t = translate(moved.replace(/\[.*/, ''), stateOf(moved).props); cells[key] = `${t.block ?? 'stone|n'}${t.block?.includes('|') || !t.block ? '' : '|'}|${moved}`; continue; }
      const name = cells[key]?.split('|')[2], thing = name && things.length < MAX_THINGS ? readBlockEntity(data, at, name, old) : null;
      if (thing) things.push(thing);
    }
    const visit = (data: NbtObject, at: Vec3, depth: number) => {
      const id = String(data.id ?? data.Id ?? '').replace('minecraft:', ''), thing = things.length < MAX_THINGS ? readEntity(data, at, old) : null;
      if (thing) things.push(thing); else if (id && !QUIET.test(id)) skipped[id] = (skipped[id] ?? 0) + 1;
      if (depth < 8) for (const p of tags(data.Passengers)) { const from = posOf(data), to = posOf(p), by = from && to ? to.map((n, i) => n - from[i]) : [0, 0, 0]; visit({ ...p }, by.every((n) => Math.abs(n) < 8) ? at.map((n, i) => n + by[i]) as Vec3 : at, depth + 1); }
    };
    for (const { pos, data } of entities) { if (buried((Math.floor(pos[1]) * l + Math.floor(pos[2])) * w + Math.floor(pos[0]))) continue; const at = local(pos); if (at.every((v) => Math.abs(v) < 2000)) visit(data, at, 0); }
  }
  return { things, skipped, biomes, cells, size, count: total, unknown: [...unknown].sort(), hollow: hollow && Object.keys(cells).length < total };
}

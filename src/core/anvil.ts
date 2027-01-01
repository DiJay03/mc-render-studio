import { blockFaces, materialOf } from './blocks';
import { biomeByNumber, biomeName, readLook, similarBiome, type BiomeLook } from './biomes';
import { modernBlock, translate } from './minecraft';
import { parseNbt, unpack, type Nbt, type NbtObject } from './nbt';
import { BIOMES } from './packBlocks';
import { rgb } from './pixels';
import { MAX_COORD } from './blocks';
import { propsOf, readLegacy, tags, type Region, type State, type Tagged } from './schematic';
import { readZip, unzip } from './zip';

/** Zugriff auf einen Weltordner, gleich ob er auf der Platte oder in einer ZIP-Datei liegt. Pfade beginnen im Weltordner. */
export interface WorldFiles { name: string; files: Map<string, number>; read: (path: string) => Promise<Uint8Array | null> }
export interface Dimension { id: string; label: string; /** Decke aus Grundgestein wie im Nether */ roof: boolean; region: Map<string, string>; entities: Map<string, string> }
export interface Area { x0: number; z0: number; x1: number; z1: number }

const obj = (v: Nbt | undefined): NbtObject | null => (v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) ? (v as NbtObject) : null);
const int = (v: Nbt | undefined) => (typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : NaN);
const list = (v: Nbt | undefined): number[] => (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v as Nbt[], int) : []);
const point = (v: number[]): [number, number, number] | null => (v.length === 3 && v.every(Number.isFinite) ? (v as [number, number, number]) : null);

/** Dateien eines Weltordners, die das Programm braucht. */
export const WORLD_FILE = /^(level\.dat|(.+\/)?(region|entities)\/(r\.-?\d+\.-?\d+\.mca|c\.-?\d+\.-?\d+\.mcc)|(playerdata|players\/data)\/[0-9a-f-]+\.dat|datapacks\/([^/]+\.zip|[^/]+\/data\/[^/]+\/worldgen\/biome\/.+\.json))$/;
const KNOWN: Record<string, [string, string]> = { '': ['minecraft:overworld', 'Oberwelt'], 'DIM-1': ['minecraft:the_nether', 'Nether'], DIM1: ['minecraft:the_end', 'Ende'] };

/** Oberwelt, Nether, Ende und eigene Dimensionen. Seit Minecraft 26 liegen alle unter „dimensions“. */
export function dimensionsOf(files: Map<string, number>): Dimension[] {
  const out = new Map<string, Dimension & { deep: boolean }>();
  for (const [path, size] of files) {
    const [, dir = '', kind, at] = path.match(/^(?:(.+)\/)?(region|entities)\/r\.(-?\d+\.-?\d+)\.mca$/) ?? [];
    if (!kind || size < 8192) continue;
    const own = dir.match(/^dimensions\/([^/]+)\/(.+)$/), id = own ? `${own[1]}:${own[2]}` : KNOWN[dir]?.[0];
    if (!id) continue;
    let d = out.get(id);
    // Liegt dieselbe Dimension an beiden Orten, gilt der neue.
    if (!d || (own && !d.deep)) out.set(id, (d = { id, label: Object.values(KNOWN).find(([k]) => k === id)?.[1] ?? id.replace(/^[^:]*:/, '').replace(/[_/]/g, ' '), roof: id === 'minecraft:the_nether', region: new Map(), entities: new Map(), deep: !!own }));
    if (!!own === d.deep) d[kind as 'region' | 'entities'].set(at, path);
  }
  const order = Object.values(KNOWN).map(([id]) => id), rank = (d: Dimension) => (order.indexOf(d.id) + 1 || 99);
  return [...out.values()].filter((d) => d.region.size).sort((a, b) => rank(a) - rank(b));
}

/** Gepackte Zahlen in 64-Bit-Worten. Bis 1.15 liefen sie über die Wortgrenze, das verrät die Länge. */
export function unpackBits(longs: BigUint64Array, size: number, count: number, least: number): Uint16Array {
  const out = new Uint16Array(count), words = new Uint32Array(longs.buffer, longs.byteOffset, longs.length * 2);
  const dense = Math.max(least, Math.ceil(Math.log2(Math.max(2, size)))), tight = longs.length === Math.ceil((count * dense) / 64), each = Math.ceil(count / longs.length);
  const bits = tight ? dense : Math.floor(64 / each), mask = 2 ** bits - 1;
  if (!longs.length || bits < 1 || bits > 16) throw new Error('Ein Stück der Welt ist beschädigt.');
  const per = Math.floor(64 / bits), spans = tight && 64 % bits !== 0;
  for (let i = 0; i < count; i++) {
    const bit = spans ? i * bits : Math.floor(i / per) * 64 + (i % per) * bits, w = bit >>> 5, o = bit & 31;
    out[i] = ((words[w] >>> o) | (o + bits > 32 ? words[w + 1] << (32 - o) : 0)) & mask;
  }
  return out;
}

const AIR: State = { name: 'minecraft:air', props: {} };
const olds = new Map<number, State>();
const oldState = (key: number) => { let s = olds.get(key); if (!s) { const [name, props] = modernBlock(key >> 4, key & 15); olds.set(key, (s = { name, props })); } return s; };
/** Würfel aus 16³ Blöcken. Entpackt wird erst, was jemand ansieht. */
export class Section {
  private done: { states: State[]; at: Uint16Array | null } | null = null;
  private life: { names: string[]; at: Uint16Array | null } | null | undefined;
  constructor(private readonly raw: NbtObject, readonly old: boolean) {}
  get blocks() {
    if (this.done) return this.done;
    if (this.old) {
      const { Blocks: low, Data: data, Add: high } = this.raw, index = new Map<number, number>(), states: State[] = [], at = new Uint16Array(4096);
      if (!(low instanceof Uint8Array) || !(data instanceof Uint8Array)) return (this.done = { states: [AIR], at: null });
      for (let i = 0; i < 4096; i++) {
        const half = (b: Uint8Array) => (b[i >> 1] >> ((i & 1) * 4)) & 15, key = (((high instanceof Uint8Array ? half(high) << 8 : 0) | low[i]) << 4) | half(data);
        let k = index.get(key);
        if (k === undefined) index.set(key, (k = states.push(oldState(key)) - 1));
        at[i] = k;
      }
      return (this.done = { states, at });
    }
    const box = obj(this.raw.block_states), palette = box?.palette ?? this.raw.Palette, longs = box ? box.data : this.raw.BlockStates;
    const states = tags(palette).map((s): State => ({ name: String(s.Name), props: propsOf(s.Properties) }));
    if (!states.length) return (this.done = { states: [AIR], at: null });
    return (this.done = { states, at: longs instanceof BigUint64Array && longs.length ? unpackBits(longs, states.length, 4096, 4) : null });
  }
  /** Rohdaten für Karten bis 1.12 */
  get numbers() { const { Blocks, Data, Add } = this.raw; return Blocks instanceof Uint8Array && Data instanceof Uint8Array ? { Blocks, Data, Add: Add instanceof Uint8Array ? Add : null } : null; }
  /** Biom an einer Stelle im Würfel; gespeichert ist es je 4³ Blöcke, seit Minecraft 26 auch je Block. */
  biome(x: number, y: number, z: number): string | null {
    if (this.life === undefined) {
      const box = obj(this.raw.biomes) ?? obj(this.raw.noise_biomes), names = (Array.isArray(box?.palette) ? box.palette : []).map((n) => biomeName(String(n))), longs = box?.data;
      const fine = longs instanceof BigUint64Array && longs.length > 16;
      this.life = names.length ? { names, at: longs instanceof BigUint64Array && longs.length ? unpackBits(longs, names.length, fine ? 4096 : 64, 1) : null } : null;
    }
    if (!this.life) return null;
    const { names, at } = this.life;
    return names[!at ? 0 : at.length === 64 ? at[((y >> 2) << 4) | ((z >> 2) << 2) | (x >> 2)] : at[(y << 8) | (z << 4) | x]] ?? null;
  }
}
export interface Chunk { x: number; z: number; old: boolean; sections: Map<number, Section>; /** Höhen der Würfel, oberster zuerst */ levels: number[]; tiles: NbtObject[]; entities: NbtObject[]; biome: (x: number, y: number, z: number) => string | null }

export function readChunk(root: NbtObject, x: number, z: number): Chunk | null {
  const level = obj(root.Level) ?? root, raw = tags(level.sections ?? level.Sections), sections = new Map<number, Section>();
  // Erst halb erzeugte Stücke haben noch kein Gelände.
  for (const s of raw) { const y = int(s.Y), old = s.Blocks !== undefined; if (Number.isInteger(y) && (old || s.Palette || obj(s.block_states))) sections.set(y, new Section(s, old)); }
  if (!sections.size) return null;
  const flat = level.Biomes, ids = flat instanceof Int32Array || flat instanceof Uint8Array ? flat : null;
  return {
    x, z, sections, old: [...sections.values()].some((s) => s.old), levels: [...sections.keys()].sort((a, b) => b - a), tiles: tags(level.block_entities ?? level.TileEntities), entities: tags(level.entities ?? level.Entities),
    biome: (bx, by, bz) => {
      if (ids?.length === 256) return biomeByNumber(ids[((bz & 15) << 4) | (bx & 15)]);
      if (ids && ids.length >= 1024) return biomeByNumber(ids[(Math.min((ids.length >> 4) - 1, Math.max(0, by >> 2)) << 4) | (((bz & 15) >> 2) << 2) | ((bx & 15) >> 2)]);
      return sections.get(by >> 4)?.biome(bx & 15, by & 15, bz & 15) ?? null;
    },
  };
}

/** Eine geöffnete Welt. */
export class Level {
  readonly dimensions: Dimension[];
  private readonly open = new Map<string, Promise<Uint8Array | null>>();
  constructor(readonly files: WorldFiles) { this.dimensions = dimensionsOf(files.files); }

  private region(path: string) {
    let p = this.open.get(path);
    // Die zuletzt benutzten Dateien bleiben im Speicher, ältere werden frei.
    if (p) this.open.delete(path); else p = this.files.read(path).catch(() => null);
    this.open.set(path, p);
    if (this.open.size > 12) this.open.delete(this.open.keys().next().value!);
    return p;
  }
  private async nbt(files: Map<string, string>, x: number, z: number): Promise<NbtObject | null> {
    const path = files.get(`${x >> 5}.${z >> 5}`), bytes = path ? await this.region(path) : null;
    if (!path || !bytes || bytes.length < 8192) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = (view.getUint32(((x & 31) + (z & 31) * 32) * 4) >>> 8) * 4096;
    if (at < 8192 || at + 5 > bytes.length) return null;
    const size = view.getUint32(at), kind = bytes[at + 4];
    // Sehr volle Stücke liegen in einer eigenen Datei daneben.
    const data = kind & 128 ? await this.files.read(path.replace(/r\.[^/]*$/, `c.${x}.${z}.mcc`)).catch(() => null) : size > 1 && at + 4 + size <= bytes.length ? bytes.subarray(at + 5, at + 4 + size) : null;
    if (!data) return null;
    if ((kind & 127) === 4) throw new Error('Diese Welt ist mit LZ4 gepackt. Bitte „region-file-compression“ in der server.properties auf „deflate“ stellen und die Welt mit „Welt optimieren“ neu speichern.');
    return parseNbt(await unpack(data));
  }
  /** Mitte eines vorhandenen Stücks möglichst nahe an der gewünschten Stelle, notfalls in einer anderen Datei. */
  async nearest(d: Dimension, x: number, z: number): Promise<[number, number] | null> {
    const far = (k: string) => { const [rx, rz] = k.split('.').map(Number); return Math.hypot(rx * 512 + 256 - x, rz * 512 + 256 - z); };
    for (const key of [...d.region.keys()].sort((a, b) => far(a) - far(b)).slice(0, 4)) {
      const bytes = await this.region(d.region.get(key)!), [rx, rz] = key.split('.').map(Number);
      let best: [number, number] | null = null, score = Infinity;
      if (bytes && bytes.length >= 8192) for (let i = 0; i < 1024; i++) {
        const at: [number, number] = [(rx * 32 + (i & 31)) * 16 + 8, (rz * 32 + (i >> 5)) * 16 + 8], s = Math.hypot(at[0] - x, at[1] - z);
        if (s < score && (bytes[i * 4] || bytes[i * 4 + 1] || bytes[i * 4 + 2])) { score = s; best = at; }
      }
      if (best) return best;
    }
    return null;
  }
  has(d: Dimension, x: number, z: number) { return d.region.has(`${x >> 5}.${z >> 5}`); }
  async chunk(d: Dimension, x: number, z: number): Promise<Chunk | null> {
    const root = await this.nbt(d.region, x, z);
    return root && readChunk(root, x, z);
  }
  /** Seit 1.17 liegen Entities in eigenen Dateien. */
  async entities(d: Dimension, x: number, z: number): Promise<NbtObject[]> { return tags((await this.nbt(d.entities, x, z))?.Entities); }

  async info() {
    const bytes = await this.files.read('level.dat').catch(() => null), root = bytes ? parseNbt(await unpack(bytes)) : {}, data = obj(root.Data) ?? {};
    let player = obj(data.Player);
    const id = list(data.singleplayer_uuid);
    if (!player && id.length === 4) {
      const hex = id.map((n) => (n >>> 0).toString(16).padStart(8, '0')).join(''), name = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}.dat`;
      for (const dir of ['players/data', 'playerdata']) if (!player && this.files.files.has(`${dir}/${name}`)) { const b = await this.files.read(`${dir}/${name}`).catch(() => null); if (b) player = parseNbt(await unpack(b)); }
    }
    const spawn = obj(data.spawn), at = point(list(spawn?.pos)) ?? point([int(data.SpawnX), int(data.SpawnY), int(data.SpawnZ)]), pos = point(list(player?.Pos)), dim = player?.Dimension;
    const dimension = typeof dim === 'string' ? dim : { '-1': 'minecraft:the_nether', 1: 'minecraft:the_end' }[String(int(dim))] ?? 'minecraft:overworld';
    return { name: typeof data.LevelName === 'string' && data.LevelName.trim() ? data.LevelName.replace(/§./g, '') : this.files.name, spawn: at, player: pos && { pos, dimension } };
  }

  /** Biome aus Datenpaketen der Welt, nur die genannten. */
  async ownBiomes(names: string[]): Promise<Record<string, BiomeLook>> {
    const wanted = new Map(names.map((n) => [n.replace(':', '/worldgen/biome/') + '.json', n])), out: Record<string, BiomeLook> = {};
    const take = (path: string, bytes: Uint8Array | null) => { try { const look = bytes && readLook(JSON.parse(new TextDecoder().decode(bytes))); if (look) out[wanted.get(path)!] = look; } catch { /* dann gelten die Farben des Spiels */ } };
    for (const path of this.files.files.keys()) {
      if (!path.startsWith('datapacks/')) continue;
      const plain = path.match(/^datapacks\/[^/]+\/data\/(.+)$/)?.[1];
      if (plain && wanted.has(plain)) take(plain, await this.files.read(path).catch(() => null));
      if (!path.endsWith('.zip') || this.files.files.get(path)! > 300e6) continue;
      const zip = await this.files.read(path).catch(() => null);
      if (!zip) continue;
      try { for (const [n, e] of readZip(zip)) { const inner = n.match(/^(?:[^/]+\/)?data\/(.+)$/)?.[1]; if (inner && wanted.has(inner)) take(inner, await unzip(zip, e)); } } catch { /* kein lesbares Pack */ }
    }
    return out;
  }
}

/** Was die Karte über einen Block wissen muss. */
interface Spot { color: number[] | null; wet: boolean; firm: boolean; tint: 'grass' | 'leaves' | null }
const spots = new Map<string, Spot>(), materials = new Map<string, number[]>();
function spotOf(s: State): Spot {
  const key = s.name + (s.props.waterlogged === 'true' ? '|w' : '');
  let spot = spots.get(key);
  if (!spot) {
    const id = s.name.replace(/^[^:]*:/, ''), { block } = translate(s.name, s.props), wet = /^(water|flowing_water|bubble_column|kelp|kelp_plant|(tall_)?seagrass)$/.test(id) || s.props.waterlogged === 'true', material = block && materialOf(block);
    let color = material ? materials.get(material) : null;
    if (material && !color) {
      const { data } = blockFaces(material)[0], sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 100) { n++; for (let c = 0; c < 3; c++) sum[c] += data[i + c]; }
      materials.set(material, (color = sum.map((v) => v / Math.max(1, n))));
    }
    const tint = /^(grass_block|short_grass|grass|tall_grass|fern|large_fern|sugar_cane)$/.test(id) ? 'grass' : /^(vine|(oak|jungle|acacia|dark_oak|mangrove)_leaves)$/.test(id) ? 'leaves' : null;
    const plant = /(leaves|_log|_wood|_stem|mushroom_block|vine|sapling|flower|tulip|grass|fern|bamboo|cactus|sugar_cane|torch|lantern|fence|snow)$/.test(id) && id !== 'grass_block';
    spots.set(key, (spot = { color: color ?? null, wet, firm: !!block && !/\|[bxn]/.test(block) && !wet && !plant, tint }));
  }
  return spot;
}
/** Karte eines Stücks von oben: Farbe, sichtbare Höhe und Höhe des festen Bodens je Spalte. */
export interface Tile { rgb: Uint8Array; top: Int16Array; ground: Int16Array }
export const NO_GROUND = -32768;
export function mapTile(chunk: Chunk, roof: boolean): Tile {
  const out: Tile = { rgb: new Uint8Array(768), top: new Int16Array(256).fill(NO_GROUND), ground: new Int16Array(256).fill(NO_GROUND) };
  const open = new Uint8Array(256).fill(roof ? 0 : 1);
  let left = 256;
  const color = new Map<Section, Spot[]>();
  for (const level of chunk.levels) {
    // Unter der Decke des Nethers beginnt die Karte in der ersten Höhle.
    if (!left) break;
    if (roof && level > 7) continue;
    const section = chunk.sections.get(level)!, { states, at } = section.blocks;
    let list = color.get(section);
    if (!list) color.set(section, (list = states.map(spotOf)));
    if (!at && !list[0].color && !list[0].wet) { open.fill(1); continue; }
    for (let i = 0; i < 256; i++) {
      if (out.ground[i] !== NO_GROUND) continue;
      for (let y = 15; y >= 0; y--) {
        const s = list[at ? at[(y << 8) | i] : 0], h = level * 16 + y;
        if (!s || (!s.color && !s.wet)) { open[i] = 1; continue; }
        if (!open[i]) continue;
        if (out.top[i] === NO_GROUND) {
          out.top[i] = h;
          const look = s.wet || s.tint ? BIOMES[similarBiome(chunk.biome(i & 15, h, i >> 4) ?? '')] : null;
          const c = s.wet ? rgb(look!.water).map((v) => v * 0.72) : s.tint ? rgb(look![s.tint]).map((v) => v * (s.tint === 'grass' ? 0.86 : 0.66)) : s.color!;
          out.rgb.set(c, i * 3);
        }
        if (s.firm) { out.ground[i] = h; left--; break; }
      }
    }
  }
  return out;
}

/** Höhen für eine Auswahl: vom tiefsten Gelände bis zum höchsten Block. Einzelne tiefe Löcher zählen nicht. */
export function heightsOf(tiles: Iterable<[number, number, Tile]>, a: Area): [number, number] | null {
  const ground: number[] = [];
  let top = -Infinity;
  for (const [cx, cz, t] of tiles) for (let i = 0; i < 256; i++) {
    const x = cx * 16 + (i & 15), z = cz * 16 + (i >> 4);
    if (x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1 || t.top[i] === NO_GROUND) continue;
    if (t.top[i] > top) top = t.top[i];
    ground.push(t.ground[i] === NO_GROUND ? t.top[i] : t.ground[i]);
  }
  if (!ground.length) return null;
  ground.sort((p, q) => p - q);
  // Oben etwas Luft für Schienen, Knöpfe und anderes, was die Karte nicht zeigt.
  const high = top + 2;
  return [Math.max(high - MAX_COORD + 1, ground[Math.floor(ground.length * 0.005)] - 4), high];
}

/** Liest einen Quader aus der Welt. Ohne Höhen richtet er sich nach dem Gelände. */
export async function readArea(level: Level, d: Dimension, a: Area, heights: [number, number] | null, fillCaves: boolean, progress: (part: number) => void = () => {}): Promise<Region[]> {
  const x0 = a.x0 >> 4, z0 = a.z0 >> 4, wide = (a.x1 >> 4) - x0 + 1, deep = (a.z1 >> 4) - z0 + 1, chunks = new Map<number, Chunk>(), loose: NbtObject[] = [];
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < wide * deep) {
      const k = next++, x = x0 + (k % wide), z = z0 + Math.floor(k / wide);
      const [c, e] = await Promise.all([level.chunk(d, x, z), level.entities(d, x, z).catch(() => [])]);
      if (c) { chunks.set(k, c); loose.push(...c.entities); }
      loose.push(...e);
      progress(++done / (wide * deep));
    }
  }));
  const [y0, y1] = heights ?? heightsOf([...chunks.values()].map((c) => [c.x, c.z, mapTile(c, d.roof)] as [number, number, Tile]), a) ?? [0, 0];
  const size: Region['size'] = [a.x1 - a.x0 + 1, y1 - y0 + 1, a.z1 - a.z0 + 1], [w, h, l] = size, low = [a.x0, y0, a.z0], n = w * h * l;
  const within = (p: number[]) => p.every((v, k) => v >= low[k] && v < low[k] + size[k]), local = (p: number[]) => p.map((v, k) => v - low[k]);
  const biome = (x: number, y: number, z: number) => { const wx = x + a.x0, wz = z + a.z0; return chunks.get(((wz >> 4) - z0) * wide + (wx >> 4) - x0)?.biome(wx, y + y0, wz) ?? null; };
  const tilesIn = (old: boolean) => [...chunks.values()].filter((c) => c.old === old).flatMap((c) => c.tiles).flatMap((data): Tagged[] => { const pos = [data.x, data.y, data.z].map(int); return within(pos) ? [{ pos: local(pos), data }] : []; });
  const entities = loose.flatMap((data): Tagged[] => { const pos = point(list(data.Pos)); return pos && within(pos) ? [{ pos: local(pos), data }] : []; });
  /** Ruft `put` für jeden Würfel mit dem Teil auf, der in der Auswahl liegt. */
  const each = (old: boolean, put: (s: Section) => ((to: number, from: number) => void) | null) => {
    for (const c of chunks.values()) if (c.old === old) for (const [sy, s] of c.sections) {
      const from = [c.x * 16, sy * 16, c.z * 16], lo = from.map((v, k) => Math.max(v, low[k])), hi = from.map((v, k) => Math.min(v + 16, low[k] + size[k]));
      if (lo.some((v, k) => v >= hi[k])) continue;
      const set = put(s);
      if (set) for (let y = lo[1]; y < hi[1]; y++) for (let z = lo[2]; z < hi[2]; z++) {
        let to = ((y - y0) * l + z - a.z0) * w + lo[0] - a.x0, at = ((y & 15) << 8) | ((z & 15) << 4) | (lo[0] & 15);
        for (let x = lo[0]; x < hi[0]; x++) set(to++, at++);
      }
    }
  };
  const out: Region[] = [], all = [...chunks.values()];
  if (all.some((c) => !c.old)) {
    const at = new Uint16Array(n), states: State[] = [AIR], index = new Map<string, number>();
    each(false, (s) => {
      const b = s.blocks, ids = b.states.map((t) => { const key = t.name + JSON.stringify(t.props); let i = index.get(key); if (i === undefined) index.set(key, (i = states.push(t) - 1)); return i; });
      if (states.length > 65535) throw new Error('Der Bereich enthält zu viele verschiedene Blöcke. Bitte einen kleineren auswählen.');
      return b.at ? (to, i) => { at[to] = ids[b.at![i]]; } : ids[0] ? (to) => { at[to] = ids[0]; } : null;
    });
    out.push({ size, origin: [0, 0, 0], states, at, tiles: tilesIn(false), entities, biome, ground: fillCaves ? -y0 : undefined });
  }
  if (all.some((c) => c.old)) {
    const Blocks = new Uint8Array(n), Data = new Uint8Array(n), AddBlocks = new Uint8Array((n + 1) >> 1);
    each(true, (s) => {
      const b = s.numbers, half = (v: Uint8Array, i: number) => (v[i >> 1] >> ((i & 1) * 4)) & 15;
      return b && ((to, i) => { Blocks[to] = b.Blocks[i]; Data[to] = half(b.Data, i); if (b.Add) AddBlocks[to >> 1] |= half(b.Add, i) << ((to & 1) * 4); });
    });
    const region = readLegacy({ Width: w, Height: h, Length: l, Blocks, Data, AddBlocks, TileEntities: tilesIn(true).map(({ pos: [x, y, z], data }) => ({ ...data, x, y, z })) });
    out.push({ ...region, entities: out.length ? [] : entities, biome, ground: fillCaves ? -y0 : undefined });
  }
  if (!out.length) throw new Error('In diesem Bereich hat Minecraft noch kein Gelände erzeugt.');
  return out;
}

import { describe, expect, it } from 'vitest';
import { dimensionsOf, heightsOf, Level, mapTile, readArea, readChunk, unpackBits, WORLD_FILE, type WorldFiles } from '../src/core/anvil';
import { biomeAt, biomeByNumber, biomeName, blendTints, checkBiomes, mainBiome, makeBiomes, readLook, shaded, similarBiome, tintIndex } from '../src/core/biomes';
import { buildAtlas, buildBlocks, type GameImages } from '../src/core/blocks';
import { emptyDoc, insertNode } from '../src/core/doc';
import { createNode } from '../src/core/nodes';
import { blankImage } from '../src/core/pixels';
import { parseProject, serialize } from '../src/core/project';
import { assemble, parseSchematic } from '../src/core/schematic';

type Tag = [number, number[]];
const put = (n: number, f: (v: DataView) => void) => { const b = new Uint8Array(n); f(new DataView(b.buffer)); return [...b]; }, u16 = (v: number) => put(2, (d) => d.setUint16(0, v)), i32 = (v: number) => put(4, (d) => d.setInt32(0, v));
const text = (s: string) => { const b = [...new TextEncoder().encode(s)]; return [...u16(b.length), ...b]; };
const S = (s: string): Tag => [8, text(s)], I = (v: number): Tag => [3, i32(v)], H = (v: number): Tag => [2, u16(v)], B = (v: number): Tag => [1, [v & 255]], D = (v: number): Tag => [6, put(8, (d) => d.setFloat64(0, v))];
const C = (o: Record<string, Tag>): Tag => [10, [...Object.entries(o).flatMap(([k, [t, b]]) => [t, ...text(k), ...b]), 0]];
const L = (l: Tag[]): Tag => [9, [l[0]?.[0] ?? 0, ...i32(l.length), ...l.flatMap((x) => x[1])]];
const BA = (l: ArrayLike<number>): Tag => [7, [...i32(l.length), ...Array.from(l, (v) => v & 255)]], IA = (l: number[]): Tag => [11, [...i32(l.length), ...l.flatMap(i32)]];
const LA = (l: bigint[]): Tag => [12, [...i32(l.length), ...l.flatMap((v) => put(8, (d) => d.setBigUint64(0, v)))]];
const file = (c: Tag) => new Uint8Array([10, 0, 0, ...c[1]]);

const pack = (v: number[], bits: number, dense = false) => {
  const out: bigint[] = [], per = Math.floor(64 / bits);
  if (!dense) { for (let i = 0; i < v.length; i += per) out.push(v.slice(i, i + per).reduce((s, x, k) => s | (BigInt(x) << BigInt(k * bits)), 0n)); return out; }
  let all = 0n;
  v.forEach((x, i) => { all |= BigInt(x) << BigInt(i * bits); });
  for (let i = 0; i < (v.length * bits) / 64; i++) out.push((all >> BigInt(i * 64)) & 0xffffffffffffffffn);
  return out;
};
const state = (n: string): Tag => C({ Name: S(`minecraft:${n}`) });
const grid = (f: (x: number, y: number, z: number) => number) => Array.from({ length: 4096 }, (_, i) => f(i & 15, i >> 8, (i >> 4) & 15));
/** Datei mit unkomprimierten Stücken */
const region = (chunks: [number, number, Tag][]) => {
  const head = new Uint8Array(8192), view = new DataView(head.buffer), body: number[] = [];
  for (const [x, z, c] of chunks) { const d = file(c); view.setUint32(((x & 31) + (z & 31) * 32) * 4, ((2 + body.length / 4096) << 8) | 1); body.push(...i32(d.length + 1), 3, ...d); while (body.length % 4096) body.push(0); }
  return new Uint8Array([...head, ...body]);
};
const world = (files: Record<string, Uint8Array>): WorldFiles => ({ name: 'Test', files: new Map(Object.entries(files).map(([k, v]) => [k, v.length])), read: async (p) => files[p] ?? null });

/** Stein bis 7, darüber Gras, rechts Wasser; eine Höhle bei y 2 bis 4 */
const land = grid((x, y, z) => (y > 8 ? 0 : x >= 12 && y >= 6 ? 3 : y === 8 ? 2 : x > 2 && x < 9 && z > 2 && z < 9 && y >= 2 && y <= 4 ? 0 : 1)), names = ['air', 'stone', 'grass_block', 'water'];
const modern = (extra: Record<string, Tag> = {}, life = C({ palette: L([S('minecraft:plains'), S('minecraft:swamp')]), data: LA(pack(Array.from({ length: 64 }, (_, i) => ((i & 3) > 1 ? 1 : 0)), 1)) })) =>
  C({ sections: L([C({ Y: B(0), block_states: C({ palette: L(names.map(state)), data: LA(pack(land, 4)) }), biomes: life })]), ...extra });

describe('Welten', () => {
  it('liest gepackte Zahlen in beiden Anordnungen', () => {
    const v = Array.from({ length: 4096 }, (_, i) => (i * 7) % 19);
    for (const dense of [true, false]) expect([...unpackBits(BigUint64Array.from(pack(v, 5, dense)), 19, 4096, 4)]).toEqual(v);
    const life = Array.from({ length: 4096 }, (_, i) => i % 3);
    expect([...unpackBits(BigUint64Array.from(pack(life, 2)), 3, 4096, 1)]).toEqual(life);
    expect(() => unpackBits(new BigUint64Array(), 3, 64, 1)).toThrow();
  });
  it('findet Dimensionen an alten und neuen Orten', () => {
    const d = dimensionsOf(new Map([['region/r.0.0.mca', 9000], ['dimensions/minecraft/overworld/region/r.-1.0.mca', 9000], ['DIM-1/region/r.0.0.mca', 9000], ['DIM1/region/r.0.0.mca', 0], ['dimensions/karte/hohe_insel/region/r.0.0.mca', 9000], ['poi/r.0.0.mca', 9000]]));
    expect(d.map((x) => [x.label, x.roof, [...x.region]])).toEqual([['Oberwelt', false, [['-1.0', 'dimensions/minecraft/overworld/region/r.-1.0.mca']]], ['Nether', true, [['0.0', 'DIM-1/region/r.0.0.mca']]], ['hohe insel', false, [['0.0', 'dimensions/karte/hohe_insel/region/r.0.0.mca']]]]);
    expect(['level.dat', 'region/r.0.-1.mca', 'datapacks/a.zip', 'session.lock', '../level.dat', 'region/../x.mca'].map((p) => WORLD_FILE.test(p))).toEqual([true, true, true, false, false, false]);
  });
  it('zeichnet die Karte und wählt die Höhe', async () => {
    const level = new Level(world({ 'region/r.0.0.mca': region([[1, 0, modern()]]) })), c = (await level.chunk(level.dimensions[0], 1, 0))!, t = mapTile(c, false);
    expect([t.top[0], t.ground[0], t.top[13], t.ground[13]]).toEqual([8, 8, 8, 5]);
    expect(t.rgb[1]).toBeGreaterThan(t.rgb[2]);
    expect(t.rgb[13 * 3 + 2]).toBeGreaterThan(t.rgb[13 * 3]);
    expect(heightsOf([[1, 0, t]], { x0: 16, z0: 0, x1: 31, z1: 15 })).toEqual([1, 10]);
    expect(heightsOf([[1, 0, t]], { x0: 100, z0: 0, x1: 110, z1: 15 })).toBeNull();
    expect(await level.chunk(level.dimensions[0], 2, 0)).toBeNull();
    expect(await level.nearest(level.dimensions[0], 400, 400)).toEqual([24, 8]);
  });
  it('liest einen Bereich mit Zusatzdaten, Entities und Biomen', async () => {
    const sign = C({ id: S('minecraft:sign'), x: I(17), y: I(8), z: I(1) });
    const stand = (x: number, y: number, z: number) => C({ id: S('minecraft:armor_stand'), Pos: L([D(x), D(y), D(z)]) });
    const level = new Level(world({ 'region/r.0.0.mca': region([[1, 0, modern({ block_entities: L([sign]) })]]), 'entities/r.0.0.mca': region([[1, 0, C({ Entities: L([stand(16.5, 9, 0.5), stand(21.5, 2, 5.5), stand(40, 9, 0)]) })]]) }));
    const area = { x0: 16, z0: 0, x1: 31, z1: 15 }, [r] = await readArea(level, level.dimensions[0], area, [0, 15], true), cave = ((3 * 16 + 5) * 16 + 5);
    expect([r.size, r.tiles!.map((t) => t.pos), r.entities!.length, r.states[r.at[cave]].name]).toEqual([[16, 16, 16], [[1, 8, 1]], 2, 'minecraft:air']);
    const s = assemble([r]);
    // Die Höhle ist gefüllt, und was darin stand, ist weg.
    expect(s.cells['-3,3,-3']).toBe('stone||stone');
    expect(s.things.filter((t) => t.kind !== 'block')).toHaveLength(1);
    expect(s.biomes).toMatchObject({ x: -8, z: -8, w: 16, d: 16, names: ['minecraft:plains', 'minecraft:swamp'] });
    expect([biomeAt(s.biomes!, -8, 0), biomeAt(s.biomes!, 0, 0), biomeAt(s.biomes!, 99, 0)]).toEqual(['minecraft:plains', 'minecraft:swamp', 'minecraft:swamp']);
    const open = assemble(await readArea(level, level.dimensions[0], area, null, false));
    expect(open.size).toEqual([16, 8, 16]);
    expect(open.cells['-3,2,-3']).toBeUndefined();
    await expect(readArea(level, level.dimensions[0], { x0: 200, z0: 200, x1: 210, z1: 210 }, null, true)).rejects.toThrow('kein Gelände');
  });
  it('liest Biome je Block und Stücke von 1.13 bis 1.17', () => {
    const fine = readChunk({ sections: [{ Y: 0, block_states: { palette: [{ Name: 'stone' }] }, biomes: { palette: ['a:b', 'c:d'], data: BigUint64Array.from(pack(grid((x) => (x === 5 ? 1 : 0)), 1)) } }] }, 0, 0)!;
    expect([4, 5, 6].map((x) => fine.biome(x, 3, 9))).toEqual(['a:b', 'c:d', 'a:b']);
    const mid = readChunk({ Level: { Sections: [{ Y: 0, Palette: names.map((n) => ({ Name: n })), BlockStates: BigUint64Array.from(pack(land, 4, true)) }, { Y: -1 }], Biomes: Int32Array.from({ length: 1024 }, (_, i) => (i >= 32 ? 6 : 1)) } }, 0, 0)!;
    expect([mid.old, mid.levels, mid.biome(0, 7, 0), mid.biome(0, 8, 0), mid.sections.get(0)!.blocks.at![8 << 8]]).toEqual([false, [0], 'minecraft:plains', 'minecraft:swamp', 2]);
    expect(readChunk({ Level: { Sections: [] } }, 0, 0)).toBeNull();
  });
  it('liest Karten bis 1.12 mit Blocknummern', async () => {
    const ids = land.map((v) => [0, 1, 2, 9][v]), data = new Uint8Array(2048);
    ids[9 << 8] = 35; data[(9 << 8) >> 1] = 14;
    const c = C({ Level: C({ Sections: L([C({ Y: B(0), Blocks: BA(ids), Data: BA(data) })]), Biomes: BA(new Uint8Array(256).fill(21)) }) });
    const level = new Level(world({ 'region/r.-1.0.mca': region([[-1, 0, c]]) })), s = assemble(await readArea(level, level.dimensions[0], { x0: -16, z0: 0, x1: -1, z1: 15 }, [0, 15], false));
    expect(s.cells['-8,9,-8']).toMatch(/red_wool$/);
    expect([s.size, s.biomes!.names]).toEqual([[16, 10, 16], ['minecraft:jungle']]);
  });
  it('kennt Name, Spawn und Spieler in alter und neuer Form', async () => {
    const old = new Level(world({ 'level.dat': file(C({ Data: C({ LevelName: S('§aAlt'), SpawnX: I(1), SpawnY: I(2), SpawnZ: I(3), Player: C({ Pos: L([D(4), D(5), D(6)]), Dimension: I(-1) }) }) })) }));
    expect(await old.info()).toEqual({ name: 'Alt', spawn: [1, 2, 3], player: { pos: [4, 5, 6], dimension: 'minecraft:the_nether' } });
    const now = new Level(world({ 'level.dat': file(C({ Data: C({ spawn: C({ pos: IA([7, 8, 9]) }), singleplayer_uuid: IA([1, -1, 2, 3]) }) })), 'players/data/00000001-ffff-ffff-0000-000200000003.dat': file(C({ Pos: L([D(1), D(2), D(3)]), Dimension: S('a:b') })) }));
    expect(await now.info()).toEqual({ name: 'Test', spawn: [7, 8, 9], player: { pos: [1, 2, 3], dimension: 'a:b' } });
    expect(await new Level(world({})).info()).toEqual({ name: 'Test', spawn: null, player: null });
  });
  it('nimmt Farben aus Datenpaketen der Welt', async () => {
    const json = new TextEncoder().encode(JSON.stringify({ temperature: 2, downfall: 0.5, effects: { grass_color: 0xff0080, water_color: '#00FF00' } }));
    const level = new Level(world({ 'datapacks/a/data/k/worldgen/biome/x/y.json': json, 'datapacks/a/data/k/worldgen/biome/z.json': json }));
    expect(await level.ownBiomes(['k:x/y', 'minecraft:plains'])).toEqual({ 'k:x/y': { temperature: 1, downfall: 0.5, grass: '#ff0080', water: '#00ff00' } });
  });
});

describe('Biome', () => {
  it('übersetzt alte Nummern und Namen', () => {
    expect([0, 1, 21, 129, 175, 99].map(biomeByNumber)).toEqual(['ocean', 'plains', 'jungle', 'sunflower_plains', 'lush_caves', 'plains'].map((n) => `minecraft:${n}`));
    expect(['mountains', 'minecraft:wooded_hills', 'giant_tree_taiga_hills', 'windswept_hills', 'mod:mountains'].map(biomeName)).toEqual(['minecraft:windswept_hills', 'minecraft:wooded_hills', 'minecraft:old_growth_pine_taiga', 'minecraft:windswept_hills', 'mod:mountains']);
    expect(['minecraft:mangrove_swamp', 'minecraft:frozen_river', 'minecraft:dark_forest', 'x:y', 'autumn'].map(similarBiome)).toEqual(['swamp', 'snowy', 'forest', 'plains', 'autumn']);
  });
  it('kennt die Farbänderungen des Spiels', () => {
    expect(readLook({ temperature: 0.8, downfall: 0.9, effects: { grass_color_modifier: 'swamp', water_color: 6388580 } })).toEqual({ temperature: 0.8, downfall: 0.9, water: '#617b64', shade: 'swamp' });
    expect([shaded('#79c05a', 'swamp'), shaded('#79c05a', 'dark_forest'), shaded('#79c05a', undefined), readLook(3)]).toEqual(['#6a7039', '#507a32', '#79c05a', null]);
  });
  it('speichert Biome im Projekt und prüft sie beim Laden', () => {
    const b = makeBiomes(-1, 0, 3, 1, ['minecraft:swamp', null, 'minecraft:swamp'])!;
    expect([b.names, mainBiome(b), makeBiomes(0, 0, 1, 1, [null])]).toEqual([['minecraft:swamp'], 'minecraft:swamp', null]);
    const node = createNode('blocks', { cells: { '0,0,0': 'grass' }, biomes: { ...b, own: { 'minecraft:swamp': { temperature: 1, downfall: 0, grass: '#123456' } } }, props: { biome: 'map' } });
    const back = parseProject(serialize(insertNode(emptyDoc(), node)));
    expect(back.nodes[node.id].biomes).toEqual(node.biomes);
    expect(back.nodes[node.id].props.biome).toBe('map');
    for (const bad of [null, { ...b, data: 'x' }, { ...b, names: ['<b>'] }, { ...b, data: '099' }, { ...b, w: 1e9 }]) expect(checkBiomes(bad)).toBeNull();
  });
  it('mischt Farben weich und färbt nur, was Gras, Laub oder Wasser ist', () => {
    const b = makeBiomes(0, 0, 10, 1, Array.from({ length: 10 }, (_, x) => (x < 5 ? 'a:a' : 'a:b')))!, two = ['#ff0000', '#0000ff'], tints = blendTints(b, { grass: two, leaves: two, dry: two, water: two });
    const red = Array.from({ length: 10 }, (_, x) => +tints.grass[tintIndex(tints, x, 0)].toFixed(2));
    expect([red[0], red[2], red[7], red[9]]).toEqual([1, 1, 0, 0]);
    expect(red[3]).toBeGreaterThan(red[4]);
    expect(tintIndex(tints, -50, 9)).toBe(0);
    const image = { ...blankImage(1, 1), data: new Uint8ClampedArray([255, 255, 255, 255]) }, quad = { p: [0, 0.5, 1, 1, 0.5, 1, 1, 0.5, 0, 0, 0.5, 0], uv: [0, 0, 1, 0, 1, 1, 0, 1], n: [0, 1, 0] as [number, number, number], lit: false, sheer: false, tex: { tex: 'a' }, image };
    const model = (shade?: 'grass') => ({ parts: [[{ weight: 1, quads: [{ ...quad, ...(shade && { shade }) }] }]] });
    const real: GameImages = { models: { short_grass: model('grass'), stone: model() }, fluids: {}, extras: {}, tints }, cells = { '9,0,0': 'stone||short_grass', '0,0,0': 'stone||stone' };
    const color = buildBlocks(cells, buildAtlas(['stone'], {}, {}, real), 0).getAttribute('color');
    expect([0, 4].map((i) => [color.getX(i), color.getY(i), color.getZ(i)])).toEqual([[0, 0, 1], [1, 1, 1]]);
  });
  it('liest Biome aus .schem in beiden Fassungen', async () => {
    const base = { Width: H(2), Height: H(2), Length: H(1) }, palette = C({ 'minecraft:stone': I(0) }), life = C({ 'minecraft:plains': I(0), 'minecraft:mountains': I(1) });
    const three = await parseSchematic(file(C({ Schematic: C({ ...base, Version: I(3), Blocks: C({ Palette: palette, Data: BA([0, 0, 0, 0]) }), Biomes: C({ Palette: life, Data: BA([0, 0, 0, 1]) }) }) })));
    const two = await parseSchematic(file(C({ ...base, Version: I(2), Palette: palette, BlockData: BA([0, 0, 0, 0]), BiomePalette: life, BiomeData: BA([1, 0]) })));
    expect([three, two].map((s) => [biomeAt(s.biomes!, -1, 0), biomeAt(s.biomes!, 0, 0)])).toEqual([['minecraft:plains', 'minecraft:windswept_hills'], ['minecraft:windswept_hills', 'minecraft:plains']]);
    expect((await parseSchematic(file(C({ ...base, Version: I(2), Palette: palette, BlockData: BA([0, 0, 0, 0]) })))).biomes).toBeNull();
  });
});

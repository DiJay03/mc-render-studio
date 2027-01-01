import { describe, expect, it } from 'vitest';
import { buildAtlas, buildBlocks, isShape, materialOf, originOfCell, type Cells, type GameImages } from '../src/core/blocks';
import { ModelBook, pickModels, type Source } from '../src/core/models';
import { parseOrigin } from '../src/core/packBlocks';
import type { PixelImage } from '../src/core/pixels';
import { parseSchematic } from '../src/core/schematic';

const faces = (texture: string, more: object = {}) => Object.fromEntries(['up', 'down', 'north', 'south', 'west', 'east'].map((s) => [s, { texture, ...more }]));
const cube = (from: number[], to: number[], texture = '#all', more: object = {}) => ({ from, to, faces: faces(texture, more) });
/** Eigene kleine Modelle im Format des Spiels */
const FILES: Record<string, unknown> = {
  'minecraft/models/block/cube.json': { elements: [cube([0, 0, 0], [16, 16, 16])] },
  'minecraft/models/block/rock.json': { parent: 'block/cube', textures: { all: 'minecraft:block/rock' } },
  'minecraft/models/block/pane.json': { parent: 'minecraft:block/cube', textures: { all: { sprite: 'block/pane', force_translucent: true } } },
  'minecraft/models/block/half.json': { textures: { all: '#x', x: 'block/rock' }, elements: [cube([0, 0, 0], [16, 8, 16])] },
  'minecraft/models/block/turf.json': { textures: { a: 'block/rock', b: 'block/rim' }, elements: [cube([0, 0, 0], [16, 16, 16], '#a'), { from: [0, 0, 0], to: [16, 16, 16], faces: { north: { texture: '#b', tintindex: 0 } } }] },
  'minecraft/models/block/arm.json': { textures: { all: 'block/rock' }, elements: [cube([7, 0, 0], [9, 16, 8])] },
  'minecraft/models/block/lost.json': { textures: { all: 'block/nowhere' }, elements: [cube([0, 0, 0], [16, 16, 16])] },
  'mod/models/block/gear.json': { textures: { all: 'mod:block/gear' }, elements: [{ ...cube([0, 7, 0], [16, 9, 16]), rotation: { origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true } }] },
  'minecraft/blockstates/stone.json': { variants: { '': [{ model: 'block/rock' }, { model: 'block/rock', y: 90, weight: 3 }] } },
  'minecraft/blockstates/glass.json': { variants: { '': { model: 'block/pane' } } },
  'minecraft/blockstates/stone_slab.json': { variants: { 'type=bottom,waterlogged=false': { model: 'block/half' }, 'type=bottom,waterlogged=true': { model: 'block/half' }, 'type=top': { model: 'block/half', x: 180, uvlock: true }, 'type=double': { model: 'block/rock' } } },
  'minecraft/blockstates/grass_block.json': { variants: { 'snowy=false': { model: 'block/turf' } } },
  'minecraft/blockstates/iron_bars.json': { multipart: [{ when: { north: 'true' }, apply: { model: 'block/arm' } }, { when: { OR: [{ east: 'low|tall' }, { AND: [{ west: 'true' }, { south: 'true' }] }] }, apply: { model: 'block/arm', y: 90 } }] },
  'minecraft/blockstates/chest.json': { variants: { '': { model: 'block/lost' } } },
  'minecraft/blockstates/short_grass.json': { variants: { '': { model: 'block/rock' } } },
  'mod/blockstates/gear.json': { variants: { '': { model: 'mod:block/gear' } } },
};
const source: Source = { has: (t) => /rock|rim|pane|gear/.test(t), json: async (p) => (FILES[p] ? [FILES[p]] : []) };
const book = new ModelBook(source);
const image = (a: number): PixelImage => ({ width: 16, height: 16, data: new Uint8ClampedArray(1024).fill(a) });
const ROCK = image(255), GLASS = image(120), WATER = image(180);
async function geometry(cells: Cells) {
  const real: GameImages = { models: {}, extras: {}, fluids: { water: [WATER, WATER, WATER] } };
  for (const c of Object.values(cells)) {
    const o = originOfCell(c)!, parts = await book.bake(...parseOrigin(o));
    if (parts?.length) real.models[o] = { parts: parts.map((l) => l.map((v) => ({ weight: v.weight, quads: v.quads.map((q) => ({ ...q, image: q.sheer ? GLASS : ROCK })) }))) };
  }
  const g = buildBlocks(cells, buildAtlas([...new Set(Object.values(cells).map(materialOf))], {}, {}, real), 0), p = g.getAttribute('position').array;
  const quads = Array.from({ length: p.length / 12 }, (_, i) => [...p.slice(i * 12, i * 12 + 12)]);
  return { groups: Object.fromEntries(g.groups.map((x) => [x.materialIndex!, x.count / 6])), quads };
}

describe('Modelle des Spiels', () => {
  it('löst Vorlagen, Texturverweise und fremde Namensräume auf', async () => {
    const rock = (await book.bake('stone', {}))!;
    expect(rock[0].map((v) => [v.weight, v.quads.length, v.quads[0].tex.tex])).toEqual([[1, 6, 'block/rock'], [3, 6, 'block/rock']]);
    expect((await book.bake('glass', {}))![0][0].quads[0].sheer).toBe(true);
    const gear = (await book.bake('mod:gear', {}))![0][0].quads;
    expect(gear[0].tex.tex).toBe('mod:block/gear');
    // Gestreckt gedreht reicht die Ecke über den Blockrand hinaus.
    expect(Math.max(...gear[0].p)).toBeCloseTo(1.5);
    expect(await book.bake('create:unknown', {})).toBeNull();
    expect(await book.bake('chest', {})).toEqual([]);
    expect(await book.knows('grass')).toBe(true);
  });
  it('wählt Varianten, auch wenn Eigenschaften fehlen, und prüft Bedingungen', async () => {
    const bars = FILES['minecraft/blockstates/iron_bars.json'], count = (p: Record<string, string>) => pickModels(bars, p).length;
    expect([count({}), count({ north: 'true' }), count({ north: 'true', east: 'tall' }), count({ west: 'true' }), count({ west: 'true', south: 'true' })]).toEqual([0, 1, 2, 0, 1]);
    const y = async (p: Record<string, string>) => { const v = (await book.bake('stone_slab', p))![0][0].quads.flatMap((q) => q.p.filter((_, i) => i % 3 === 1)); return [Math.min(...v), Math.max(...v)]; };
    expect([await y({ type: 'top', waterlogged: 'true' }), await y({ type: 'bottom' }), await y({})]).toEqual([[0.5, 1], [0, 0.5], [0, 0.5]]);
  });
  it('dreht wie das Spiel und hält mit uvlock das Bild fest', async () => {
    const arm = (await book.bake('iron_bars', { north: 'true', east: 'low' }))!.map((p) => p[0].quads.flatMap((q) => q.p));
    const range = (p: number[], k: number) => { const v = p.filter((_, i) => i % 3 === k); return [Math.min(...v), Math.max(...v)]; };
    expect([range(arm[0], 2), range(arm[1], 0), range(arm[1], 2)]).toEqual([[0, 0.5], [0.5, 1], [7 / 16, 9 / 16]]);
    // Obere Stufe: Die Seiten zeigen weiter die obere Bildhälfte, nichts steht kopf.
    for (const q of (await book.bake('stone_slab', { type: 'top' }))![0][0].quads.filter((x) => !x.n[1])) for (let i = 0; i < 4; i++) expect(q.uv[i * 2 + 1]).toBeCloseTo(1 - q.p[i * 3 + 1]);
  });
  it('legt das zweite Bild derselben Seite darüber und färbt es', async () => {
    const q = (await book.bake('grass_block', { snowy: 'false' }))![0][0].quads;
    expect(q).toHaveLength(6);
    expect(q.find((x) => x.tex.over)!.tex).toEqual({ tex: 'block/rock', over: { tex: 'block/rim', tint: 'grass' } });
  });
  it('lässt nur verdeckte Seiten weg', async () => {
    const stone = 'stone||stone', glass = 'glass||glass', slab = (t: string) => `stone|b000g8g|stone_slab[type=${t},waterlogged=false]`;
    expect((await geometry({ '0,0,0': stone, '1,0,0': stone })).quads).toHaveLength(10);
    expect((await geometry({ '0,0,0': glass, '1,0,0': glass })).groups).toEqual({ 1: 10 });
    expect((await geometry({ '0,0,0': stone, '1,0,0': glass })).groups).toEqual({ 0: 6, 1: 5 });
    // Halbe Seiten verdecken nur halbe Seiten.
    expect((await geometry({ '0,0,0': slab('bottom'), '1,0,0': slab('bottom') })).quads).toHaveLength(10);
    expect((await geometry({ '0,0,0': slab('bottom'), '1,0,0': slab('top') })).quads).toHaveLength(12);
    expect((await geometry({ '0,0,0': stone, '1,0,0': slab('bottom') })).quads).toHaveLength(11);
  });
  it('Wasser: Quelle, Gefälle, geflutete Blöcke und Wassersäule', async () => {
    const water = (l: number) => `water|b000geg|water[level=${l}]`, tops = (q: number[][]) => Math.max(...q.flatMap((p) => p.filter((_, i) => i % 3 === 1)));
    const still = await geometry({ '0,0,0': water(0) });
    // Oberfläche von beiden Seiten, Boden und vier Wände
    expect(still.groups).toEqual({ 1: 7 });
    // Frei stehend sinken die Ecken ab, mitten im See steht das Wasser auf acht Neunteln.
    expect(tops(still.quads)).toBeCloseTo(80 / 9 / 12, 2);
    const lake = Object.fromEntries([-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => [`${x},0,${z}`, water(0)])));
    expect(tops((await geometry(lake)).quads)).toBeCloseTo(8 / 9, 2);
    expect(tops((await geometry({ '0,0,0': water(0), '0,1,0': water(8) })).quads.filter((q) => q.every((v, i) => i % 3 !== 1 || v <= 1)))).toBeCloseTo(1, 2);
    const flow = (await geometry({ '0,0,0': water(0), '1,0,0': water(4) })).quads[0].filter((_, i) => i % 3 === 1);
    expect(Math.max(...flow)).toBeGreaterThan(Math.min(...flow) + 0.01);
    const wet = await geometry({ '0,0,0': 'stone|b000g8g|stone_slab[type=bottom,waterlogged=true]' });
    expect(wet.groups).toEqual({ 0: 6, 1: 6 });
  });
  it('ohne Modelle bleibt alles wie bisher', () => {
    const cells = { '0,0,0': 'stone|n|oak_sign[rotation=3]', '1,0,0': 'stone||stone' }, g = buildBlocks(cells, buildAtlas(['stone'], {}), 0);
    expect(isShape('n')).toBe(true);
    expect(g.getIndex()!.count / 6).toBe(6);
  });
});

describe('Axiom-Blaupausen', () => {
  const big = (v: number, n: number) => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** (n - 1 - i)) & 255), text = (s: string) => [...big(s.length, 2), ...new TextEncoder().encode(s)];
  type Tag = [number, number[]];
  const int = (v: number): Tag => [3, big(v < 0 ? v + 2 ** 32 : v, 4)], str = (s: string): Tag => [8, text(s)], list = (v: Tag[]): Tag => [9, [v[0][0], ...big(v.length, 4), ...v.flatMap((t) => t[1])]];
  const comp = (o: Record<string, Tag>): Tag => [10, [...Object.entries(o).flatMap(([k, [t, b]]) => [t, ...text(k), ...b]), 0]];
  const longs = (v: bigint[]): Tag => [12, [...big(v.length, 4), ...v.flatMap((x) => Array.from({ length: 8 }, (_, i) => Number((x >> BigInt(56 - i * 8)) & 255n)))]];
  const file = async (regions: Tag[]) => {
    const head = [10, 0, 0, ...comp({ Name: str('Test') })[1]], raw = new Uint8Array([10, 0, 0, ...comp({ DataVersion: int(4000), BlockRegion: list(regions) })[1]]);
    const body = [...new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())];
    return new Uint8Array([0x0a, 0xe5, 0xbb, 0x36, ...big(head.length, 4), ...head, ...big(3, 4), 1, 2, 3, ...big(body.length, 4), ...body]);
  };
  const state = (name: string, props?: Record<string, string>) => comp({ Name: str(`minecraft:${name}`), ...(props && { Properties: comp(Object.fromEntries(Object.entries(props).map(([k, v]) => [k, str(v)]))) }) });
  const region = (x: number, palette: Tag[], at: Record<number, number>) => {
    const data = Array.from({ length: 256 }, () => 0n);
    for (const [i, v] of Object.entries(at)) data[Number(i) >> 4] |= BigInt(v) << BigInt((Number(i) & 15) * 4);
    return comp({ X: int(x), Y: int(0), Z: int(0), BlockStates: comp({ palette: list(palette), data: longs(data) }) });
  };
  it('setzt die Würfel zusammen und behält alle Blockstates', async () => {
    const r = await parseSchematic(await file([
      region(-1, [state('structure_void'), state('oak_log', { axis: 'x' })], { 15: 1 }),
      region(0, [state('void_air'), state('oak_stairs', { facing: 'east', half: 'top', waterlogged: 'true' }), state('lever', { face: 'wall' })], { 0: 1, 1: 2 }),
    ]));
    expect(r.size).toEqual([3, 1, 1]);
    expect(Object.fromEntries(Object.entries(r.cells).map(([k, c]) => [k, originOfCell(c)]))).toEqual({ '-1,0,0': 'oak_log[axis=x]', '0,0,0': 'oak_stairs[facing=east,half=top,waterlogged=true]', '1,0,0': 'lever[face=wall]' });
  });
  it('erklärt abgeschnittene Dateien', async () => {
    const whole = await file([region(0, [state('stone')], {})]);
    await expect(parseSchematic(whole.slice(0, 60))).rejects.toThrow(/beschädigt/);
  });
});

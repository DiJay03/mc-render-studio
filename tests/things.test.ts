import { describe, expect, it } from 'vitest';
import { itemPanels, readMatrix, type Item } from '../src/core/gameItems';
import { readText, textPanels } from '../src/core/gameText';
import { ModelBook, type Source } from '../src/core/models';
import { emptyDoc, insertNode } from '../src/core/doc';
import type { NbtObject } from '../src/core/nbt';
import { createNode } from '../src/core/nodes';
import { buildPanels, packSheet } from '../src/core/panels';
import { blankImage, type PixelImage } from '../src/core/pixels';
import { parseProject, serialize } from '../src/core/project';
import { parseSchematic } from '../src/core/schematic';
import { place, Pose, specialBlock, type Env, type Panel } from '../src/core/shapes';
import { blockExtras, drawThing, readBlockEntity, readEntity, readItem, readThings, skinsOf, type Thing } from '../src/core/things';

/* NBT schreiben */
type Tag = [type: number, body: number[]];
const put = (n: number, f: (v: DataView) => void) => { const b = new Uint8Array(n); f(new DataView(b.buffer)); return [...b]; }, u16 = (v: number) => put(2, (d) => d.setUint16(0, v)), i32 = (v: number) => put(4, (d) => d.setInt32(0, v));
const text = (s: string) => { const b = [...new TextEncoder().encode(s)]; return [...u16(b.length), ...b]; };
const S = (s: string): Tag => [8, text(s)], I = (v: number): Tag => [3, i32(v)], H = (v: number): Tag => [2, u16(v)], B = (v: number): Tag => [1, [v & 255]], D = (v: number): Tag => [6, put(8, (d) => d.setFloat64(0, v))];
const C = (o: Record<string, Tag>): Tag => [10, [...Object.entries(o).flatMap(([k, [t, b]]) => [t, ...text(k), ...b]), 0]];
const L = (l: Tag[]): Tag => [9, [l[0]?.[0] ?? 0, ...i32(l.length), ...l.flatMap((x) => x[1])]];
const IA = (l: number[]): Tag => [11, [...i32(l.length), ...l.flatMap(i32)]], BA = (l: number[]): Tag => [7, [...i32(l.length), ...l]];
const file = (c: Tag) => new Uint8Array([10, 0, 0, ...c[1]]);
const pos = (...v: number[]) => L(v.map(D));

/* Kleine selbst gemachte Spielwelt */
const paint = (w: number, h: number, rgba = [200, 100, 50, 255]): PixelImage => { const i = blankImage(w, h); for (let k = 0; k < w * h; k++) i.data.set(rgba, k * 4); return i; };
function env(files: Record<string, unknown>, images: Record<string, PixelImage>, skins: Record<string, PixelImage> = {}): Env {
  const source: Source = { has: (t) => t in images, json: async (p) => (p in files ? [files[p]] : []) };
  return { book: new ModelBook(source), json: source.json, has: source.has, face: async (t) => images[t.tex] ?? null, skin: async (id) => skins[id] ?? null };
}
const bounds = (list: Panel[], digits = 2) => [Math.min, Math.max].map((f) => [0, 1, 2].map((a) => +f(...list.flatMap((q) => q.p.filter((_, i) => i % 3 === a))).toFixed(digits)));
const normal = ({ p }: Panel) => { const a = [0, 1, 2].map((i) => p[i + 3] - p[i]), b = [0, 1, 2].map((i) => p[i + 6] - p[i]); return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
/** Alle Flächen eines geschlossenen Körpers zeigen nach außen. */
const outward = (list: Panel[]) => { const [lo, hi] = bounds(list), mid = lo.map((v, i) => (v + hi[i]) / 2); return list.every((q) => { const n = normal(q); return n.reduce((s, v, i) => s + v * ((q.p[i] + q.p[i + 6]) / 2 - mid[i]), 0) > 0; }); };

describe('Gezeichnete Blöcke', () => {
  const e = env({}, { 'entity/chest/normal': paint(64, 64), 'entity/chest/normal_left': paint(64, 64), 'entity/chest/normal_right': paint(64, 64), 'entity/shulker/shulker': paint(64, 64), 'entity/skeleton/skeleton': paint(64, 32), 'entity/bed/red': paint(64, 64), 'entity/signs/oak': paint(64, 32), 'entity/conduit/base': paint(32, 16) });
  it('stellt Truhen in ihre Richtung, das Schloss vorn', async () => {
    expect(bounds((await specialBlock(e, 'chest', { facing: 'south', type: 'single' }))!)).toEqual([[0.06, 0, 0.06], [0.94, 0.88, 1]]);
    expect(bounds((await specialBlock(e, 'chest', { facing: 'east', type: 'single' }))!)[1]).toEqual([1, 0.88, 0.94]);
    expect(bounds((await specialBlock(e, 'chest', { facing: 'north', type: 'single' }))!)[0]).toEqual([0.06, 0, 0]);
  });
  it('schließt Doppeltruhen ohne Lücke an', async () => {
    const right = bounds((await specialBlock(e, 'chest', { facing: 'south', type: 'right' }))!), left = bounds((await specialBlock(e, 'chest', { facing: 'south', type: 'left' }))!);
    expect([right[0][0], right[1][0], left[0][0], left[1][0]]).toEqual([0.06, 1, 0, 0.94]);
  });
  it('hält alle Flächen außen', async () => {
    for (const [id, p] of [['shulker_box', { facing: 'up' }], ['shulker_box', { facing: 'west' }], ['skeleton_skull', { rotation: '0' }], ['conduit', {}]] as const) {
      const list = (await specialBlock(e, id, p))!;
      expect(outward(list.slice(-6)), id).toBe(true);
    }
  });
  it('legt Betten flach hin und stellt Schilder auf', async () => {
    const [lo, hi] = bounds((await specialBlock(e, 'red_bed', { facing: 'east', part: 'foot' }))!);
    expect(lo[1]).toBeCloseTo(0, 2); expect(hi[1]).toBeCloseTo(0.5625, 2);
    const sign = bounds((await specialBlock(e, 'oak_sign', { rotation: '0' }))!);
    expect([sign[0][1], sign[1][0] - sign[0][0]]).toEqual([0, 1]);
    const wall = bounds((await specialBlock(e, 'oak_wall_sign', { facing: 'south' }))!);
    expect(wall[0][2]).toBeGreaterThanOrEqual(0); expect(wall[1][2]).toBeLessThan(0.2);
  });
  it('meldet fehlende Bilder mit null statt abzubrechen', async () => { expect(await specialBlock(env({}, {}), 'chest', {})).toBeNull(); });
});

describe('Items', () => {
  const flat = paint(4, 4), cube = { textures: { a: 'item/b' }, elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { up: { texture: '#a' } } }] };
  const files = {
    'minecraft/models/item/sword.json': { parent: 'builtin/generated', textures: { layer0: 'item/a' }, display: { fixed: { scale: [0.5, 0.5, 0.5] } }, overrides: [{ predicate: { custom_model_data: 3 }, model: 'item/cube' }, { predicate: { custom_model_data: 9 }, model: 'item/none' }] },
    'minecraft/models/item/cube.json': cube,
    'minecraft/items/wand.json': { model: { type: 'minecraft:range_dispatch', property: 'custom_model_data', entries: [{ threshold: 5, model: { type: 'model', model: 'item/cube' } }], fallback: { type: 'select', property: 'custom_model_data', cases: [{ when: 'x', model: { type: 'model', model: 'item/cube' } }], fallback: { type: 'model', model: 'item/sword' } } } },
    'pack/items/orb.json': { model: { type: 'composite', models: [{ type: 'model', model: 'item/cube' }, { type: 'model', model: 'item/cube', transformation: { translation: [1, 0, 0] } }] } },
  };
  const e = env(files, { 'item/a': flat, 'item/b': paint(16, 16) }), count = async (i: Partial<Item>) => (await itemPanels(e, { id: 'minecraft:sword', ...i }, 'fixed')).length, data = (n: number, s: string[] = []) => ({ floats: [n], flags: [], strings: s, colors: [] });
  it('macht aus flachen Bildern dicke Items mit Haltung', async () => {
    const list = await itemPanels(e, { id: 'minecraft:sword' }, 'fixed');
    expect(list).toHaveLength(6);
    expect(bounds(list)).toEqual([[-0.25, -0.25, -0.02], [0.25, 0.25, 0.02]]);
    expect(outward(list)).toBe(true);
  });
  it('folgt custom_model_data in beiden Formaten', async () => {
    expect([await count({}), await count({ custom: data(2) }), await count({ custom: data(4) })]).toEqual([6, 6, 1]);
    expect([await count({ id: 'minecraft:wand' }), await count({ id: 'minecraft:wand', custom: data(5) }), await count({ id: 'minecraft:wand', custom: data(0, ['x']) })]).toEqual([6, 1, 1]);
  });
  it('setzt Teile zusammen und verschiebt sie', async () => { expect(bounds(await itemPanels(e, { id: 'minecraft:stick', model: 'pack:orb' }, 'none'))).toEqual([[-0.5, 0.5, -0.5], [1.5, 0.5, 0.5]]); });
  it('liest Umformungen als Teile und als Matrix', () => {
    expect(readMatrix({ translation: [1, 2, 3], scale: [2, 2, 2], left_rotation: [0, 0, 0, 1], right_rotation: [0, 0, 0, 1] }).toArray()).toEqual(readMatrix([2, 0, 0, 1, 0, 2, 0, 2, 0, 0, 2, 3, 0, 0, 0, 1]).toArray());
    expect(readMatrix('kaputt').toArray()).toEqual(new Pose().m.toArray());
  });
  it('liest alte und neue Item-Daten gleich', () => {
    expect(readItem({ id: 'minecraft:sword', Count: 1, tag: { CustomModelData: 4, display: { color: 255 } } })).toMatchObject({ custom: { floats: [4] }, color: 255 });
    expect(readItem({ id: 'minecraft:sword', count: 1, components: { 'minecraft:custom_model_data': { floats: [4] }, 'minecraft:dyed_color': 255, 'minecraft:item_model': 'pack:orb' } })).toMatchObject({ custom: { floats: [4] }, color: 255, model: 'pack:orb' });
    expect(readItem({ id: 'minecraft:air' })).toBeUndefined();
  });
});

describe('Text', () => {
  it('liest JSON, NBT und §-Codes', () => {
    expect(readText('{"text":"a","color":"red","extra":[{"text":"b","bold":true}]}')).toEqual([{ t: 'a', c: '#ff5555' }, { t: 'b', c: '#ff5555', b: 1 }]);
    expect(readText({ text: 'a', color: '#123456' })).toEqual([{ t: 'a', c: '#123456' }]);
    expect(readText('x§ay§lz')).toEqual([{ t: 'x' }, { t: 'y', c: '#55ff55' }, { t: 'z', c: '#55ff55', b: 1 }]);
    expect(readText('{kaputt')).toEqual([{ t: '{kaputt' }]);
  });
  const e = env({ 'minecraft/font/default.json': { providers: [{ type: 'space', advances: { ' ': 4 } }, { type: 'reference', id: 'minecraft:default' }, { type: 'bitmap', file: 'minecraft:font/f.png', ascent: 7, chars: ['ab'] }] } }, { 'font/f': paint(16, 8) });
  const look = { limit: 200, lineHeight: 10, align: 'center' as const, color: '#ffffff' };
  it('misst und umbricht Zeilen wie das Spiel', async () => {
    expect((await textPanels(e, [{ t: 'ab' }], look)).width).toBe(18);
    const two = await textPanels(e, [{ t: 'ab ab\na' }], { ...look, limit: 30 });
    expect([two.widths, two.height]).toEqual([[18, 18, 9], 30]);
    expect((await textPanels(e, [{ t: 'aaaaaaaa' }], { ...look, limit: 1 })).widths).toHaveLength(8);
  });
});

describe('Entities', () => {
  const e = env({ 'minecraft/models/item/gem.json': { parent: 'builtin/generated', textures: { layer0: 'item/a' } } }, { 'item/a': paint(4, 4), 'entity/armorstand/armorstand': paint(64, 64), 'models/armor/iron_layer_1': paint(64, 32), 'map/map_background': paint(64, 64) });
  const draw = async (d: Parameters<typeof readEntity>[0], at: [number, number, number] = [0.5, 0, 0.5]) => drawThing(e, readEntity(d, at) as never);
  it('hängt Rahmen an ihre Wand', async () => {
    const inFrame = async (Facing: number) => bounds((await draw({ id: 'minecraft:item_frame', Facing, Invisible: 1, Item: { id: 'minecraft:gem', count: 1 } }, [0.5, 0.5, 0.5])).panels);
    expect((await inFrame(3))[0][2]).toBeLessThan(0.05);
    expect((await inFrame(2))[1][2]).toBeGreaterThan(0.95);
    expect((await inFrame(5))[0][0]).toBeLessThan(0.05);
    expect((await inFrame(1))[0][1]).toBeLessThan(0.05);
    expect((await inFrame(0))[1][1]).toBeGreaterThan(0.95);
  });
  it('stellt Rüstungsständer auf den Boden, kleine halb so hoch', async () => {
    const [lo, hi] = bounds((await draw({ id: 'armor_stand' })).panels), small = bounds((await draw({ id: 'armor_stand', Small: 1 })).panels);
    expect(lo[1]).toBeCloseTo(0, 1); expect(hi[1]).toBeCloseTo(1.876, 2); expect(small[1][1]).toBeLessThan(1.1);
  });
  it('zieht Rüstung an, auch im Format vor 1.20.5', async () => {
    const plain = (await draw({ id: 'armor_stand' })).panels.length, old = (await draw({ id: 'armor_stand', ArmorItems: [{}, {}, { id: 'minecraft:iron_chestplate', Count: 1 }, {}] })).panels.length, now = (await draw({ id: 'armor_stand', equipment: { chest: { id: 'minecraft:iron_chestplate', count: 1 } } })).panels.length;
    expect(old).toBeGreaterThan(plain); expect(now).toBe(old);
  });
  it('dreht Displays zur Kamera oder lässt sie fest', async () => {
    const d = { id: 'item_display', item: { id: 'minecraft:gem', count: 1 }, transformation: { translation: [0, 1, 0], scale: [2, 2, 2], left_rotation: [0, 0, 0, 1], right_rotation: [0, 0, 0, 1] } };
    expect(bounds((await draw(d, [5, 0, 5])).panels)[1]).toEqual([6, 2, 5.06]);
    expect(await draw({ ...d, billboard: 'center' }, [5, 0, 5])).toMatchObject({ face: 'center', at: [5, 0, 5] });
  });
  it('lässt Unbekanntes und Kaputtes aus', () => {
    expect(readEntity({ id: 'mod:greif' }, [0, 0, 0])).toBeNull();
    expect(readEntity({ id: 'text_display', text: '' }, [0, 0, 0])).toBeNull();
    expect(readThings([{ kind: 'item' }, { kind: 'x', at: [0, 0, 0] }, 5, null, { kind: 'item', at: [0, 1, NaN] }])).toEqual([]);
  });
  it('findet Skins von Köpfen und zeigt Schrift auf beiden Seiten', async () => {
    const hash = 'ab'.repeat(20), Value = btoa(JSON.stringify({ textures: { SKIN: { url: `http://textures.minecraft.net/texture/${hash}` } } }));
    for (const d of [{ SkullOwner: { Properties: { textures: [{ Value }] } } }, { profile: { properties: [{ name: 'textures', value: Value }] } }] as NbtObject[]) expect(skinsOf([readBlockEntity(d, [0, 0, 0], 'player_head[rotation=0]')!])).toEqual([hash]);
    const glyphs = env({ 'minecraft/font/default.json': { providers: [{ type: 'bitmap', file: 'font/f.png', ascent: 7, chars: ['ab'] }] } }, { 'font/f': paint(16, 8) });
    const origin = 'oak_sign[rotation=0]', sign = readBlockEntity({ front_text: { messages: ['"a"', '""', '""', '""'] }, back_text: { messages: ['"ab"', '""', '""', '""'] } }, [0, 0, 0], origin)!, list = await blockExtras(glyphs, origin, sign, true);
    expect(list.map((q) => normal(q)[2] > 0)).toEqual([true, false, false]);
  });
});

describe('Import', () => {
  const block = (Name: string) => C({ Name: S(Name) }), sign = { front_text: C({ messages: L(['"Hallo"', '""', '""', '""'].map(S)) }) };
  it('nimmt Zusatzdaten aus Strukturen mit', async () => {
    const s = await parseSchematic(file(C({ size: L([I(2), I(1), I(1)]), palette: L([block('minecraft:stone'), block('minecraft:oak_sign')]), blocks: L([C({ state: I(0), pos: L([I(0), I(0), I(0)]), nbt: C({}) }), C({ state: I(1), pos: L([I(1), I(0), I(0)]), nbt: C(sign) })]), entities: L([C({ pos: pos(1.5, 0, 0.5), nbt: C({ id: S('minecraft:armor_stand') }) }), C({ pos: pos(0.5, 1, 0.5), nbt: C({ id: S('mod:greif') }) })]) })));
    expect(s.things.map((t) => [t.kind, t.at])).toEqual([['block', [0, 0, 0]], ['stand', [0.5, 0, 0.5]]]);
    expect(s.skipped).toEqual({ 'mod:greif': 1 });
  });
  it('setzt Mitfahrer an ihren eigenen Platz', async () => {
    const rider = C({ id: S('minecraft:zombie'), Pos: pos(100.5, 64.5, 7.5) }), horse = C({ id: S('minecraft:horse'), Pos: pos(100.5, 63.5, 7.5), Passengers: L([rider]) });
    const s = await parseSchematic(file(C({ size: L([I(1), I(1), I(1)]), palette: L([block('minecraft:stone')]), blocks: L([C({ state: I(0), pos: L([I(0), I(0), I(0)]) })]), entities: L([C({ pos: pos(0.5, 1, 0.5), nbt: horse })]) })));
    expect(s.things.map((t) => t.at)).toEqual([[0.5, 1, 0.5], [0.5, 2, 0.5]]);
  });
  it('erkennt in .schem, ob Entities Weltkoordinaten haben', async () => {
    const schem = (at: number[]) => parseSchematic(file(C({ Version: I(2), Width: H(2), Height: H(1), Length: H(1), Offset: IA([100, 60, -40]), Palette: C({ 'minecraft:stone': I(0) }), BlockData: BA([0, 0]), BlockEntities: L([]), Entities: L([C({ Id: S('minecraft:armor_stand'), Pos: pos(...at) })]) })));
    expect((await schem([100.5, 61, -39.5])).things[0].at).toEqual((await schem([0.5, 1, 0.5])).things[0].at);
  });
  it('liest Kopfart und Farben aus alten .schematic', async () => {
    const s = await parseSchematic(file(C({ Materials: S('Alpha'), Width: H(2), Height: H(1), Length: H(1), Blocks: BA([144, 176]), Data: BA([1, 0]), TileEntities: L([C({ id: S('Skull'), x: I(0), y: I(0), z: I(0), SkullType: B(4), Rot: B(8) }), C({ id: S('Banner'), x: I(1), y: I(0), z: I(0), Base: I(1), Patterns: L([C({ Pattern: S('cre'), Color: I(15) })]) })]), Entities: L([]) })));
    expect(Object.values(s.cells).map((c) => c.split('|')[2])).toEqual(['creeper_head[rotation=8]', expect.stringMatching(/^red_banner/)]);
    expect(s.things).toMatchObject([{ patterns: [['creeper', 'white']] }]);
  });
  it('importiert Baupläne nur aus Displays', async () => {
    const s = await parseSchematic(file(C({ size: L([I(1), I(1), I(1)]), palette: L([block('minecraft:air')]), blocks: L([C({ state: I(0), pos: L([I(0), I(0), I(0)]) })]), entities: L([C({ pos: pos(0.5, 0, 0.5), nbt: C({ id: S('minecraft:block_display'), block_state: C({ Name: S('minecraft:stone') }) }) })]) })));
    expect(s.things).toHaveLength(1);
  });
});

describe('Netz und Projekt', () => {
  it('packt Bilder ohne Überlappung', () => {
    const images = [paint(64, 64), paint(16, 16), paint(3, 9), paint(64, 32), paint(1, 1)], { width, height, at } = packSheet(images), used = new Uint8Array(width * height);
    for (const [i, [x, y]] of at) for (let a = -1; a <= i.width; a++) for (let b = -1; b <= i.height; b++) used[(y + b) * width + x + a]++;
    expect(at.size).toBe(5); expect(Math.max(...used)).toBe(1);
  });
  it('trennt Deckendes, Durchscheinendes und Leuchtendes', () => {
    const q = (image: PixelImage, more = {}): Panel => ({ image, p: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], uv: [0, 1, 1, 1, 1, 0, 0, 0], ...more }), { geometry } = buildPanels([{ panels: [q(paint(1, 1)), q(paint(1, 1, [0, 0, 0, 64])), q(paint(1, 1), { lit: true })] }]);
    expect(geometry.groups.map((g) => [g.materialIndex, g.count])).toEqual([[0, 6], [1, 6], [2, 6]]);
    expect(geometry.getAttribute('normal').getZ(0)).toBe(1);
  });
  it('spiegelt Flächen, ohne sie umzustülpen', () => {
    const q: Panel = { image: paint(1, 1), p: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], uv: [0, 1, 1, 1, 1, 0, 0, 0] };
    expect(normal(place([q], new Pose().scale(-1, 1, 1))[0])[2]).toBeGreaterThan(0);
  });
  it('speichert Zusatzdaten und Skins mit', () => {
    const skin = 'cd'.repeat(20), things: Thing[] = [{ kind: 'block', at: [0, 0, 0], id: 'player_head', skin }], node = createNode('blocks', { cells: { '0,0,0': 'stone|n|player_head' }, things }), head = { name: 'Kopf', data: 'data:image/png;base64,AAAA', kind: 'head' as const };
    const back = parseProject(serialize({ ...insertNode(emptyDoc(), node), assets: { [`head-${skin}`]: head } }));
    expect(back.nodes[node.id].things).toEqual(things);
    expect(back.assets[`head-${skin}`]).toEqual(head);
  });
});

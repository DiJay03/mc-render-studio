import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { blockDef, buildAtlas, buildBlocks, materialOf, type Cells } from '../src/core/blocks';
import { emptyDoc, insertNode, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { defaultDoc } from '../src/core/hero';
import { flatSpot, insertTerrain, putUnderFigure } from '../src/core/terrain';
import { translate } from '../src/core/minecraft';
import { createNode } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';
import { parseSchematic } from '../src/core/schematic';

/** Kleiner NBT-Schreiber */
type Tag = [type: number, body: number[]];
const big = (v: number, size: number) => Array.from({ length: size }, (_, i) => (v >> ((size - 1 - i) * 8)) & 255);
const short = (v: number): Tag => [2, big(v, 2)], int = (v: number): Tag => [3, big(v, 4)];
const raw = (s: string) => { const b = [...new TextEncoder().encode(s)]; return [...big(b.length, 2), ...b]; };
const str = (s: string): Tag => [8, raw(s)];
const bytes = (v: number[]): Tag => [7, big(v.length, 4).concat(v)];
const longs = (v: bigint[]): Tag => [12, [...big(v.length, 4), ...v.flatMap((x) => Array.from({ length: 8 }, (_, i) => Number((x >> BigInt(56 - i * 8)) & 255n)))]];
const list = (v: Tag[]): Tag => [9, [v[0]?.[0] ?? 0, ...big(v.length, 4), ...v.flatMap((t) => t[1])]];
const comp = (o: Record<string, Tag>): Tag => [10, Object.entries(o).reduce<number[]>((all, [k, [type, body]]) => all.concat([type, ...raw(k)], body), []).concat(0)];
const file = async (o: Record<string, Tag>, name = '') =>
  new Uint8Array(await new Response(new Blob([new Uint8Array([10, ...raw(name)].concat(comp(o)[1]))]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

const atlasOf = (c: Cells) => buildAtlas([...new Set(Object.values(c).map(materialOf))].sort(), {});
const state = (name: string, props: Record<string, string> = {}) => comp({ Name: str(`minecraft:${name}`), ...(Object.keys(props).length && { Properties: comp(Object.fromEntries(Object.entries(props).map(([k, v]) => [k, str(v)]))) }) });

/** Ohne den Namen im Spiel, den Texturepacks brauchen */
const plain = (cell: string | undefined) => cell?.replace(/^([^|]*\|?[^|]*)\|.*$/, '$1').replace(/\|$/, '');
const plainCells = (c: Cells) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, plain(v)]));

describe('Schematics', () => {
  it('liest .schem (Fassung 2 und 3)', async () => {
    const palette = comp({ 'minecraft:air': int(0), 'minecraft:oak_stairs[facing=east,half=bottom,shape=straight]': int(1), 'minecraft:stone': int(200) });
    const size = { Width: short(3), Height: short(2), Length: short(1) }, data = bytes([200, 1, 1, 0, 0, 0, 200, 1]);
    const v2 = await parseSchematic(await file({ ...size, Palette: palette, BlockData: data }, 'Schematic'));
    expect(v2.cells['0,0,0']).toBe('planks|b000g8g880ggg|oak_stairs[facing=east,half=bottom,shape=straight]');
    expect(plainCells(v2.cells)).toEqual({ '-1,0,0': 'stone', '0,0,0': 'planks|b000g8g880ggg', '1,1,0': 'stone' });
    expect(v2).toMatchObject({ size: [3, 2, 1], count: 3, unknown: [], hollow: false });
    expect((await parseSchematic(await file({ Schematic: comp({ Version: int(3), ...size, Blocks: comp({ Palette: palette, Data: data }) }) }))).cells).toEqual(v2.cells);
  });
  it('liest .litematic mit negativer Größe und Zahlen über 64 Bit hinweg', async () => {
    const names = ['air', 'stone', 'dirt', 'sand', 'gravel'], count = 50, want = Array.from({ length: count }, (_, i) => (i * 7 + Math.floor(i / 10)) % 5);
    let all = 0n;
    want.forEach((v, i) => { all |= BigInt(v) << BigInt(i * 3); });
    const region = comp({ Position: comp({ x: int(9), y: int(5), z: int(0) }), Size: comp({ x: int(-10), y: int(5), z: int(1) }), BlockStatePalette: list(names.map((x) => state(x))), BlockStates: longs([all, all >> 64n, all >> 128n]) });
    const { cells, size } = await parseSchematic(await file({ Regions: comp({ a: region }) }));
    expect(size).toEqual([10, 5, 1]);
    want.forEach((v, i) => expect(plain(cells[`${(i % 10) - 5},${Math.floor(i / 10)},0`])).toBe(v ? translate(names[v]).block : undefined));
  });
  it('liest .schematic mit Blocknummern und verbindet Zäune', async () => {
    // Stein, Zaun, Zaun, rote Wolle, Tür unten und darüber die obere Hälfte
    const { cells } = await parseSchematic(await file({ Width: short(5), Height: short(2), Length: short(1), Materials: str('Alpha'), Blocks: bytes([1, 85, 85, 35, 64, 0, 0, 0, 0, 64]), Data: bytes([0, 0, 0, 14, 1, 0, 0, 0, 0, 8]) }, 'Schematic'));
    expect(plain(cells['-2,0,0'])).toBe('stone');
    expect(plain(cells['-1,0,0'])).toBe(translate('oak_fence', { east: 'true', west: 'true' }).block);
    expect(plain(cells['1,0,0'])).toBe('wool~a52c25');
    expect(plain(cells['2,1,0'])).toBe(plain(cells['2,0,0']));
    // Türen haben oben ein anderes Bild als unten.
    expect(cells['2,1,0']).toContain('half=upper');
  });
  it('liest .nbt und meldet unbekannte Blöcke', async () => {
    const at = (x: number, s: number) => comp({ pos: list([int(x), int(0), int(0)]), state: int(s) });
    const r = await parseSchematic(await file({ size: list([int(2), int(1), int(1)]), palette: list([state('oak_log', { axis: 'x' }), comp({ Name: str('create:cogwheel') })]), blocks: list([at(0, 0), at(1, 1)]) }));
    expect(plainCells(r.cells)).toEqual({ '-1,0,0': 'log|ax', '0,0,0': 'stone' });
    expect(r.unknown).toEqual(['create:cogwheel']);
  });
  it('erklärt kaputte Dateien', async () => {
    await expect(parseSchematic(new Uint8Array([1, 2, 3]))).rejects.toThrow(/keine Minecraft-Datei/);
    await expect(parseSchematic(await file({ a: int(1) }))).rejects.toThrow(/keine Blöcke/);
    const whole = await file({ Width: short(9), Height: short(9), Length: short(9), Palette: comp({ 'minecraft:air': int(0) }), BlockData: bytes([0]) });
    await expect(parseSchematic(whole)).rejects.toThrow(/beschädigt/);
    await expect(parseSchematic(whole.slice(0, 30))).rejects.toThrow(/beschädigt/);
  });
  it('kennt Blöcke aller Versionen und zeichnet jede Form', () => {
    const ids = `oak_log stripped_spruce_wood crimson_stem warped_hyphae bamboo_block cherry_leaves pale_oak_planks deepslate_iron_ore deepslate_gold_ore waxed_exposed_cut_copper_stairs waxed_copper_block
      brick_slab stone_brick_wall nether_brick_fence quartz_stairs mossy_stone_brick_stairs polished_blackstone_brick_wall deepslate_tile_slab sandstone_wall purpur_slab prismarine_brick_stairs dark_prismarine_slab
      end_stone_brick_wall red_sandstone_stairs smooth_quartz_slab petrified_oak_slab mud_brick_wall tuff_brick_slab resin_brick_wall bamboo_mosaic_stairs crimson_fence warped_fence_gate mangrove_door iron_trapdoor iron_door copper_trapdoor
      light_blue_wool light_gray_concrete white_stained_glass_pane glass_pane red_carpet moss_carpet lime_bed cyan_terracotta terracotta black_glazed_terracotta purple_shulker_box pink_candle stone_pressure_plate heavy_weighted_pressure_plate
      potted_poppy potted_azalea_bush waxed_oxidized_copper_bulb exposed_copper_bars weathered_lightning_rod copper_wall_torch waxed_copper_lantern lime_candle_cake water_cauldron cocoa pumpkin_stem grass_path iron_chain sculk_sensor brain_coral_fan dead_tube_coral_block oak_sapling sunflower tall_grass wall_torch lantern sea_lantern campfire chest anvil cauldron ladder vine snow water lava chain cactus lectern hopper scaffolding`.split(/\s+/);
    for (const id of ids) {
      const { block, known } = translate(`minecraft:${id}`, { facing: 'west', north: 'true', half: 'top', type: 'top', shape: 'inner_left', open: 'true' });
      expect([id, known, !!block && !!blockDef(materialOf(block))]).toEqual([id, true, true]);
      const cells = { '0,0,0': block! }, g = buildBlocks(cells, atlasOf(cells), 0), p = g.getAttribute('position').array;
      expect(p.length).toBeGreaterThan(0);
      expect([...p].every((v) => v >= 0 && v <= 1), id).toBe(true);
      expect([...g.getAttribute('uv').array].every((v) => v >= 0 && v <= 1), id).toBe(true);
      const node = createNode('blocks', { cells });
      expect(parseProject(serialize(insertNode(emptyDoc(), node))).nodes[node.id].cells, id).toEqual(cells);
    }
    expect(translate('oak_wall_sign').block).toBeNull();
    // Fenster und Treppen verdecken die Seite dahinter nicht.
    const faces = (c: Cells) => (buildBlocks(c, atlasOf(c), 0).getIndex()?.count ?? 0) / 6;
    expect(faces({ '0,0,0': 'stone', '0,1,0': 'stone|b000g8g' })).toBe(6 + 5);
    expect(faces({ '0,0,0': 'stone', '1,0,0': translate('poppy').block! })).toBe(6 + 4);
  });
  it('stellt die Figur auf einen freien Platz', () => {
    const cells: Cells = {};
    for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) { cells[`${x},0,${z}`] = 'dirt'; cells[`${x},1,${z}`] = 'grass'; }
    // Haus mit Dach genau in der Mitte, dazu eine Stufe
    for (let x = -3; x < 3; x++) for (let z = -3; z < 3; z++) cells[`${x},6,${z}`] = 'planks';
    const [x, y, z] = flatSpot(cells);
    expect(y).toBe(2);
    expect(Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5))).toBeGreaterThan(4);
    let doc = insertTerrain(defaultDoc(), createNode('blocks', { id: 'b', cells }));
    const height = (d: Doc) => new Vector3(0, 2, 0).applyMatrix4(worldMatrix(d, 'b')).y;
    expect(height(doc)).toBeCloseTo(0);
    expect(Object.values(doc.nodes).find((n) => n.type === 'plane')!.visible).toBe(false);
    doc = updateNode(doc, 'b', { position: [0, 3, 0], rotation: [0, 30, 0] });
    // Unter dem Dach steht die Figur auf dem Gras oder auf dem Dach, je nachdem, was näher liegt.
    expect(height(putUnderFigure(doc, 'b')!)).toBeCloseTo(0);
    expect(height(putUnderFigure(updateNode(doc, 'b', { position: [0, -6, 0] }), 'b')!)).toBeCloseTo(-5);
    expect(putUnderFigure(updateNode(doc, 'b', { position: [50, 0, 0] }), 'b')).toBeNull();
  });
  it('verarbeitet große Bauten zügig und höhlt sie aus', async () => {
    const s = 100, b = new Array(s * s * s).fill(1);
    const r = await parseSchematic(await file({ Width: short(s), Height: short(s), Length: short(s), Palette: comp({ 'minecraft:air': int(0), 'minecraft:stone': int(1) }), BlockData: bytes(b) }));
    expect(r.hollow).toBe(true);
    expect(Object.keys(r.cells)).toHaveLength(s ** 3 - (s - 4) ** 3);
    const g = buildBlocks(r.cells, atlasOf(r.cells), 0.2);
    // Außen 6 × 100², innen die unsichtbare Schale des Hohlraums.
    expect(g.getIndex()!.count / 6).toBe(6 * s * s + 6 * (s - 4) ** 2);
  }, 30000);
});

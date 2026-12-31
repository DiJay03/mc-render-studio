import { describe, expect, it } from 'vitest';
import { blockFaces, buildAtlas, buildBlocks, originOfCell as guessOriginOf } from '../src/core/blocks';
import { galleryOf, germanName, matches, suggest } from '../src/core/gallery';
import { isPackRef, openPack, packIdOf, packNameOf, packRef } from '../src/core/pack';
import { BIOMES, packLook } from '../src/core/packBlocks';
import { blankImage, overlayImage, tintImage } from '../src/core/pixels';
import { readZip, unzip } from '../src/core/zip';

const press = async (b: Uint8Array) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
/** Kleiner ZIP-Schreiber: `packed` komprimiert, sonst roh. Zahlen von hinten nach vorn: [Wert, Anzahl der Bytes]. */
async function zip(files: Record<string, string>, packed = true): Promise<Uint8Array> {
  const le = (...v: [number, number][]) => v.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) & 255));
  const out: number[] = [], dir: number[] = [], method: [number, number] = [packed ? 8 : 0, 2];
  for (const [name, content] of Object.entries(files)) {
    const raw = new TextEncoder().encode(content), body = packed ? await press(raw) : raw, n = new TextEncoder().encode(name), at = out.length;
    out.push(...le([0x04034b50, 4], [20, 2], [0, 2], method, [0, 8], [body.length, 4], [raw.length, 4], [n.length, 2], [0, 2]), ...n, ...body);
    dir.push(...le([0x02014b50, 4], [20, 2], [20, 2], [0, 2], method, [0, 8], [body.length, 4], [raw.length, 4], [n.length, 2], [0, 12], [at, 4]), ...n);
  }
  const count = Object.keys(files).length;
  return new Uint8Array([...out, ...dir, ...le([0x06054b50, 4], [0, 4], [count, 2], [count, 2], [dir.length, 4], [out.length, 4], [0, 2])]);
}
const T = 'assets/minecraft/textures/';
const text = (b: Uint8Array | null) => b && new TextDecoder().decode(b);

describe('Texturepacks', () => {
  it('liest gepackte und rohe ZIP-Einträge und erkennt Schäden', async () => {
    for (const packed of [true, false]) {
      const bytes = await zip({ 'a/b.txt': 'Hallo '.repeat(50), leer: '' }, packed), files = readZip(bytes);
      expect([...files.keys()]).toEqual(['a/b.txt', 'leer']);
      expect(text(await unzip(bytes, files.get('a/b.txt')!))).toBe('Hallo '.repeat(50));
    }
    expect(() => readZip(new Uint8Array(100))).toThrow(/ZIP/);
    const broken = await zip({ a: 'x'.repeat(500) });
    broken.fill(255, 32, 36);
    await expect(unzip(broken, readZip(broken).get('a')!)).rejects.toThrow(/beschädigt/);
  });
  it('findet Texturen auch im Unterordner und nimmt die passenden Zusatzordner', async () => {
    const p = await openPack(await zip({
      'Mein Pack/pack.mcmeta': JSON.stringify({ pack: { description: '§aSchön', pack_format: 34, supported_formats: [34, 46] }, overlays: { entries: [{ formats: [40, 60], directory: 'neu' }, { formats: { min_inclusive: 70, max_inclusive: 80 }, directory: 'fern' }] } }),
      [`Mein Pack/${T}block/stone.png`]: 'alt', [`Mein Pack/${T}block/fire_0.png`]: 'f', [`Mein Pack/${T}block/fire_0.png.mcmeta`]: '{}',
      [`Mein Pack/neu/${T}block/stone.png`]: 'neu', [`Mein Pack/fern/${T}block/stone.png`]: 'fern',
    }));
    expect(p.description).toBe('Schön');
    expect(text(await p.read('block/stone'))).toBe('neu');
    expect(p.animated.has('block/fire_0')).toBe(true);
    expect(await p.read('block/fehlt')).toBeNull();
  });
  it('erklärt falsche Packs', async () => {
    await expect(openPack(await zip({ 'readme.txt': 'x' }))).rejects.toThrow(/keine Minecraft-Texturen/);
    await expect(openPack(await zip({ 'assets/minecraft/textures/blocks/stone.png': 'x' }))).rejects.toThrow(/1\.12/);
    await expect(openPack(await zip({ 'manifest.json': '{}', 'textures/blocks/stone.png': 'x' }))).rejects.toThrow(/Bedrock/);
  });
  it('Verweise auf Packs', () => {
    const ref = packRef('0123456789abcdef', 'Bare|Bones');
    expect([isPackRef(ref), packIdOf(ref), packNameOf(ref)]).toEqual([true, '0123456789abcdef', 'Bare Bones']);
    expect(isPackRef('x|y')).toBe(false);
  });
  it('ordnet Blöcken die richtigen Bilder zu', () => {
    const names = 'grass_block_top grass_block_side grass_block_side_overlay grass_block_snow dirt snow oak_planks oak_log oak_log_top furnace_front furnace_front_on furnace_side furnace_top oak_door_top oak_door_bottom wheat_stage3 torch stone_bricks smooth_stone smooth_stone_slab_side oak_leaves white_wool piston_top piston_side piston_bottom'.split(' ');
    const has = (t: string) => names.includes(t.slice(6)), tex = (o: string) => packLook(o, has)?.faces.map((f) => f.tex.slice(6));
    expect(packLook('grass_block', has)!.faces[2]).toEqual({ tex: 'block/grass_block_top', tint: 'grass' });
    expect(packLook('grass_block', has)!.faces[0].over).toEqual({ tex: 'block/grass_block_side_overlay', tint: 'grass' });
    expect(tex('grass_block[snowy=true]')![0]).toBe('grass_block_snow');
    expect(tex('oak_stairs[facing=east]')).toEqual(Array(6).fill('oak_planks'));
    expect(tex('oak_wood')).toEqual(Array(6).fill('oak_log'));
    // Reihenfolge: Ost, West, oben, unten, Süd, Nord
    expect(tex('furnace[facing=north,lit=true]')).toEqual(['furnace_side', 'furnace_side', 'furnace_top', 'furnace_top', 'furnace_side', 'furnace_front_on']);
    expect(tex('furnace[facing=west]')![1]).toBe('furnace_front');
    expect(tex('piston[facing=up]')!.slice(2, 4)).toEqual(['piston_top', 'piston_bottom']);
    expect([tex('oak_door[half=upper]')![0], tex('oak_door[half=lower]')![0]]).toEqual(['oak_door_top', 'oak_door_bottom']);
    expect(packLook('wheat[age=3]', has)).toMatchObject({ cross: true });
    expect(tex('stone_brick_wall')![0]).toBe('stone_bricks');
    expect(tex('smooth_stone_slab')!.slice(0, 3)).toEqual(['smooth_stone_slab_side', 'smooth_stone_slab_side', 'smooth_stone']);
    expect(tex('white_carpet')![0]).toBe('white_wool');
    expect(packLook('chest', has)).toBeNull();
    expect(packLook('mond_erz', has)).toBeNull();
    expect(Object.values(BIOMES).every((b) => /^#[0-9a-f]{6}$/.test(b.grass + '') )).toBe(true);
  });
  it('Vorlagen und alte Bauten finden ihren Namen im Spiel', () => {
    expect(['grass', 'gemore', 'planks|b000g8g', 'log|ax', 'eigenes-bild'].map(guessOriginOf)).toEqual(['grass_block', 'diamond_ore', 'oak_planks', 'oak_log[axis=x]', null]);
  });
  it('Bau mit Pack: gleiche Bilder nur einmal, jede Seite ihr eigenes', () => {
    const image = (v: number) => { const i = blankImage(32, 32); i.data.fill(255); i.data[0] = v; return i; }, [a, b] = [image(1), image(2)];
    const has = (t: string) => ['block/oak_log', 'block/oak_log_top'].includes(t), look = packLook('oak_log', has)!;
    const atlas = buildAtlas(['log'], {}, { oak_log: { look, images: look.faces.map((f) => [f.tex.endsWith('_top') ? b : a]) } });
    expect(atlas.size).toBe(32);
    expect(new Set(atlas.pack.oak_log.tiles.flat()).size).toBe(2);
    expect(atlas.pack.oak_log.tiles[2]).toEqual(atlas.pack.oak_log.tiles[3]);
    const uv = buildBlocks({ '0,0,0': 'log||oak_log' }, atlas, 0).getAttribute('uv');
    expect(uv.count).toBe(24);
    // Ohne passenden Eintrag bleibt die eigene Zeichnung.
    expect(buildBlocks({ '0,0,0': 'log' }, buildAtlas(['log'], {}), 0).getAttribute('uv').count).toBe(24);
    expect(blockFaces('log')).toHaveLength(3);
  });
  it('färbt und überlagert Bilder', () => {
    const gray = blankImage(1, 1), over = blankImage(2, 2);
    gray.data.set([200, 100, 50, 255]);
    over.data.set([10, 20, 30, 255]);
    expect([...tintImage(gray, '#ff8000').data]).toEqual([200, 50, 0, 255]);
    const both = overlayImage(gray, over);
    expect([both.width, ...both.data.slice(0, 8)]).toEqual([2, 10, 20, 30, 255, 200, 100, 50, 255]);
  });
  it('Galerie fasst zusammen, übersetzt und sucht', () => {
    const list = galleryOf(['block/tall_grass_top', 'block/tall_grass_bottom', 'block/kelp', 'block/kelp_plant', 'block/sugar_cane', 'block/stone', 'block/torch', 'item/iron_sword', 'item/compass_07', 'particle/leaf_1', 'particle/leaf_0', 'particle/leaf_10', 'particle/heart', 'particle/sga_b', 'particle/sga_a']);
    const by = Object.fromEntries(list.map((e) => [e.id, e]));
    expect(by['plant/tall_grass']).toMatchObject({ textures: ['block/tall_grass_top', 'block/tall_grass_bottom'], tint: 'grass' });
    expect(by['plant/kelp']).toMatchObject({ stretch: true, textures: ['block/kelp', 'block/kelp_plant'] });
    expect(by['particle/leaf'].textures).toEqual(['particle/leaf_0', 'particle/leaf_1', 'particle/leaf_10']);
    expect(by['particle/enchanting'].textures).toHaveLength(2);
    expect([by['item/torch'], by['item/compass_07'], by['plant/stone']].map(Boolean)).toEqual([true, false, false]);
    const blocks = galleryOf(['block/furnace_front', 'block/furnace_side', 'block/furnace_top', 'block/oak_log', 'block/oak_log_top', 'block/wheat_stage0', 'block/wheat_stage7']).filter((e) => e.shelf === 'block');
    expect(blocks.map((e) => [e.id, e.textures[0]]).sort()).toEqual([['block/furnace', 'block/furnace_front'], ['block/oak_log', 'block/oak_log'], ['block/wheat', 'block/wheat_stage7']]);
    expect(germanName('iron_sword')).toBe('Eisen-Schwert');
    expect([matches(by['item/iron_sword'], 'schwert eis'), matches(by['item/iron_sword'], 'iron'), matches(by['item/iron_sword'], 'axt')]).toEqual([true, true, false]);
    expect(suggest(list, 'fehlt,sga_a')?.id).toBe('particle/enchanting');
    expect(suggest(list, undefined)).toBeNull();
  });
});

import { DYE_NAMES, material as materialFor, translate, WOOD_NAMES } from './minecraft';

/** Welche Texturen eines Packs zu einem Block gehören. Grundlage sind die Dateinamen, die in allen Packs gleich sind. */
export type Props = Record<string, string>;
export type Tint = 'grass' | 'leaves' | 'dry' | 'water' | `#${string}`;
export interface Tex { tex: string; tint?: Tint; /** Zweites Bild darüber, z. B. der Grasrand. */ over?: { tex: string; tint?: Tint } }
/** Reihenfolge der Seiten: Ost, West, oben, unten, Süd, Nord. */
export type Faces = [Tex, Tex, Tex, Tex, Tex, Tex];
export interface PackLook {
  faces: Faces;
  /** Seiten zufällig drehen: alle oder nur oben und unten. */
  turn?: 'all' | 'top';
  glow?: boolean;
  /** Bildausschnitte in Pixeln für kleine Teile wie Laternen, je Kiste [Seite, oben, unten] mit [links, oben, rechts, unten]. */
  parts?: [number, number, number, number][][];
  /** Eigene Kisten statt der eingebauten Form. */
  boxes?: number[][];
  /** Gekreuzte Flächen statt der eingebauten Form. */
  cross?: boolean;
}

/** Kurzer Name samt allen Eigenschaften, z. B. „oak_log[axis=x]“. */
export function originOf(name: string, props: Props): string {
  const id = name.replace(/^minecraft:/, '').replace(':', '/');
  const list = Object.entries(props).filter(([k, v]) => /^[a-z0-9_]+$/.test(k) && /^[a-z0-9_]+$/.test(v)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`);
  return id + (list.length ? `[${list.join()}]` : '');
}
export const isOrigin = (s: string) => /^[a-z0-9_./-]{1,80}(\[[a-z0-9_=,]{1,400}\])?$/.test(s);
export const parseOrigin = (origin: string): [string, Props] => {
  const [, id, list = ''] = origin.match(/^([^[]*)(?:\[(.*)\])?$/)!;
  return [id, Object.fromEntries(list.split(',').filter(Boolean).map((p) => p.split('=') as [string, string]))];
};

/** Zu den eingebauten Blöcken passende Namen aus dem Spiel. */
const TEMPLATES: Record<string, string> = {
  grass: 'grass_block', dirt: 'dirt', sand: 'sand', sandstone: 'sandstone', redsand: 'red_sand', snow: 'grass_block[snowy=true]', stone: 'stone', cobble: 'cobblestone', mossy: 'mossy_cobblestone', bricks: 'stone_bricks', darkbricks: 'deepslate_bricks', redbricks: 'bricks',
  planks: 'oak_planks', darkplanks: 'dark_oak_planks', log: 'oak_log', birch: 'birch_log', leaves: 'oak_leaves', darkleaves: 'spruce_leaves', pinkleaves: 'cherry_leaves', cactus: 'cactus', gemore: 'diamond_ore', goldore: 'gold_ore', gold: 'gold_block', gem: 'diamond_block',
  obsidian: 'obsidian', white: 'white_concrete', black: 'black_concrete', red: 'red_concrete', blue: 'blue_concrete', yellow: 'yellow_concrete', glass: 'glass', ice: 'ice', water: 'water', lava: 'lava', lamp: 'glowstone', crystal: 'sea_lantern',
};
let reverse: Map<string, string> | null = null;
/** Für Bauten aus älteren Projekten steht der Name nicht dabei; das Muster verrät ihn meistens. */
export function guessOrigin(material: string): string | null {
  if (Object.hasOwn(TEMPLATES, material)) return TEMPLATES[material];
  if (!reverse) {
    reverse = new Map();
    const names = [
      ...['planks', 'log', 'leaves', 'sapling', 'stem', 'block'].flatMap((s) => WOOD_NAMES.map((w) => `${w}_${s}`)), ...WOOD_NAMES.map((w) => `stripped_${w}_log`),
      ...['concrete', 'wool', 'terracotta', 'stained_glass', 'glazed_terracotta', 'concrete_powder'].flatMap((s) => DYE_NAMES.map((d) => `${d}_${s}`)), ...materialFor.names,
    ];
    for (const n of names) { const m = materialFor(n); if (m && !reverse.has(m)) reverse.set(m, n); }
  }
  return reverse.get(material) ?? null;
}

const SPECIAL: Record<string, Partial<Record<'side' | 'top' | 'bottom' | 'front' | 'back' | 'all', string>>> = {
  podzol: { bottom: 'dirt' }, mycelium: { bottom: 'dirt' }, dirt_path: { bottom: 'dirt', side: 'dirt_path_side,grass_path_side', top: 'dirt_path_top,grass_path_top' }, grass_path: { bottom: 'dirt', side: 'dirt_path_side,grass_path_side', top: 'dirt_path_top,grass_path_top' },
  farmland: { side: 'dirt', top: 'farmland', bottom: 'dirt' }, crimson_nylium: { top: 'crimson_nylium', bottom: 'netherrack' }, warped_nylium: { top: 'warped_nylium', bottom: 'netherrack' }, snow_block: { all: 'snow' }, magma_block: { all: 'magma' }, lava: { all: 'lava_still' },
  crafting_table: { bottom: 'oak_planks', front: 'crafting_table_front' }, bookshelf: { top: 'oak_planks' }, chiseled_bookshelf: { front: 'chiseled_bookshelf_occupied,chiseled_bookshelf_empty' }, jack_o_lantern: { side: 'pumpkin_side', top: 'pumpkin_top', front: 'jack_o_lantern' },
  carved_pumpkin: { side: 'pumpkin_side', top: 'pumpkin_top', front: 'carved_pumpkin' }, pumpkin: { bottom: 'pumpkin_top' }, melon: { bottom: 'melon_top' }, quartz_block: { bottom: 'quartz_block_bottom' }, smooth_quartz: { all: 'quartz_block_bottom' }, smooth_sandstone: { all: 'sandstone_top' },
  smooth_red_sandstone: { all: 'red_sandstone_top' }, cut_sandstone: { side: 'cut_sandstone', top: 'sandstone_top', bottom: 'sandstone_top' }, cut_red_sandstone: { side: 'cut_red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_top' }, chiseled_sandstone: { side: 'chiseled_sandstone', top: 'sandstone_top', bottom: 'sandstone_top' },
  chiseled_red_sandstone: { side: 'chiseled_red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_top' }, respawn_anchor: { top: 'respawn_anchor_top_off', side: 'respawn_anchor_side0', bottom: 'respawn_anchor_bottom' }, end_portal_frame: { bottom: 'end_stone' }, enchanting_table: {}, jukebox: { top: 'jukebox_top', side: 'jukebox_side,note_block' },
  redstone_lamp: { all: 'redstone_lamp' }, cartography_table: { side: 'cartography_table_side3', front: 'cartography_table_side1', bottom: 'dark_oak_planks' }, fletching_table: { bottom: 'birch_planks', front: 'fletching_table_front' }, grindstone: { all: 'grindstone_side' }, bell: { all: 'gold_block' }, chest: { all: '' }, trapped_chest: { all: '' }, ender_chest: { all: 'obsidian' },
  petrified_oak: { all: 'oak_planks' }, bamboo: { all: 'bamboo_stalk' }, smoker: {}, conduit: { all: 'conduit' }, decorated_pot: { all: 'terracotta' }, flower_pot: { all: 'flower_pot' }, beacon: { all: 'beacon' }, scaffolding: { bottom: 'scaffolding_bottom' }, big_dripleaf: { all: 'big_dripleaf_top' },
  composter: { bottom: 'composter_bottom' }, cauldron: { bottom: 'cauldron_bottom' }, water_cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' }, lava_cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' }, powder_snow_cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' },
  hopper: { side: 'hopper_outside', top: 'hopper_top', bottom: 'hopper_outside' }, nether_portal: { all: 'nether_portal' }, chain: { all: 'chain,iron_chain' }, iron_chain: { all: 'iron_chain,chain' }, frosted_ice: { all: 'frosted_ice_0' }, campfire: { all: 'campfire_log' }, soul_campfire: { all: 'soul_campfire_log' }, note_block: { all: 'note_block' }, smithing_table: { bottom: 'smithing_table_bottom' },
  heavy_weighted_pressure_plate: { all: 'iron_block' }, light_weighted_pressure_plate: { all: 'gold_block' }, stone_slab: { all: 'stone' }, smooth_stone_slab: { side: 'smooth_stone_slab_side', top: 'smooth_stone', bottom: 'smooth_stone' }, dragon_egg: { all: 'dragon_egg' }, turtle_egg: { all: 'turtle_egg' }, moss_carpet: { all: 'moss_block' }, pale_moss_carpet: { all: 'pale_moss_carpet,pale_moss_block' },
  tall_grass: { all: 'tall_grass' }, grass: { all: 'short_grass,grass' }, attached_pumpkin_stem: { all: 'attached_pumpkin_stem,pumpkin_stem' }, attached_melon_stem: { all: 'attached_melon_stem,melon_stem' }, fire: { all: 'fire_0' }, soul_fire: { all: 'soul_fire_0' }, sticky_piston: { side: 'piston_side', bottom: 'piston_bottom', front: 'piston_top_sticky' }, piston: { side: 'piston_side', bottom: 'piston_bottom', front: 'piston_top' },
};
const FACE: Record<string, number> = { east: 0, west: 1, up: 2, down: 3, south: 4, north: 5 };
const OPPOSITE = [1, 0, 3, 2, 5, 4];
const GRASSY = /^(grass|short_grass|tall_grass|fern|large_fern|potted_fern|sugar_cane|bush)$/;
const LEAFY = /^((oak|jungle|acacia|dark_oak|mangrove)_leaves|vine)$/;
const STEM = /^(attached_)?(pumpkin|melon)_stem$/;
const tintOf = (id: string, p: Props): Tint | undefined => (GRASSY.test(id) ? 'grass' : LEAFY.test(id) ? 'leaves' : id === 'spruce_leaves' ? '#619961' : id === 'birch_leaves' ? '#80a755' : /water/.test(id) ? 'water' : id === 'lily_pad' ? '#208030'
  : STEM.test(id) ? (id.startsWith('attached') ? '#e0c71c' : `#${[Number(p.age ?? 7) * 32, 255 - Number(p.age ?? 7) * 8, Number(p.age ?? 7) * 4].map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join('')}`) : undefined);
/** Farbe für Flächen, die im Modell als einfärbbar markiert sind. */
export function gameTint(id: string, p: Props, index: number): Tint | undefined {
  if (/^(pink_petals|wildflowers)$/.test(id)) return index ? 'grass' : undefined;
  if (id === 'grass_block') return 'grass';
  if (id === 'leaf_litter') return 'dry';
  if (id === 'redstone_wire') {
    const f = (Number(p.power) || 0) / 15, c = [f * 0.6 + (f > 0 ? 0.4 : 0.3), f * f * 0.7 - 0.5, f * f * 0.6 - 0.7];
    return `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
  return tintOf(id, p);
}
/** Wachstumsstufe → Nummer der Textur, wo beides nicht übereinstimmt. */
const STAGES: Record<string, number[]> = { carrots: [0, 0, 1, 1, 2, 2, 2, 3], potatoes: [0, 0, 1, 1, 2, 2, 2, 3], nether_wart: [0, 1, 1, 2] };
const BLOCK_SUFFIX = /_(slab|stairs|fence_gate|fence|wall|pressure_plate|button)$/;

/** Texturen eines Blocks, null = das Pack hat keine passende. `has` sagt, ob es eine Textur gibt. */
export function packLook(origin: string, has: (texture: string) => boolean, glow = false): PackLook | null {
  const [raw, p] = parseOrigin(origin);
  // Mods legen ihre Texturen in einen eigenen Ordner; hier zählt nur der Name.
  let id = raw.slice(raw.lastIndexOf('/') + 1).replace(/^(waxed|infested)_/, '');
  const first = (list: string) => list.split(',').map((n) => `block/${n}`).find((t) => has(t));
  const same = (tex: string, tint?: Tint): Faces => Array.from({ length: 6 }, () => ({ tex, tint })) as Faces;
  const upper = p.half === 'upper' || p.upper === 'true';

  if (id === 'grass_block' || id === 'grass') {
    if (id === 'grass_block') {
      const top = first('grass_block_top'), side = first(p.snowy === 'true' ? 'grass_block_snow,grass_block_side' : 'grass_block_side'), dirt = first('dirt') ?? side;
      if (!top || !side) return null;
      const snow = p.snowy === 'true' && first('snow'), over = !snow && first('grass_block_side_overlay');
      const wall: Tex = { tex: side, ...(over && { over: { tex: over, tint: 'grass' as const } }) };
      return { faces: [wall, wall, snow ? { tex: snow } : { tex: top, tint: 'grass' }, { tex: dirt! }, wall, wall], turn: 'top' };
    }
    id = 'short_grass';
  }
  if (id === 'water' || id === 'bubble_column') { const t = first('water_still'); return t ? { faces: same(t, 'water') } : null; }
  if (/_door$/.test(id)) { const t = first(`${id}_${upper ? 'top' : 'bottom'}`); return t ? { faces: same(t) } : null; }
  if (/_bed$/.test(id)) { const t = first(`${id.slice(0, -4)}_wool`); return t ? { faces: same(t) } : null; }
  if (id.startsWith('potted_')) id = 'flower_pot';
  if (/_carpet$/.test(id) && !SPECIAL[id]) id = id.replace('_carpet', '_wool');
  if (id === 'glass_pane' || /_stained_glass_pane$/.test(id)) id = id.replace('_pane', '');
  // Fackeln: Das Bild zeigt sie mittig und stehend.
  if (/torch$/.test(id) && !/flower/.test(id)) {
    const t = first(id.replace('wall_torch', 'torch').replace('__', '_'));
    return t ? { faces: same(t), glow: true, parts: [[[7, 6, 9, 16], [7, 6, 9, 8], [7, 14, 9, 16]]] } : null;
  }
  if (/lantern$/.test(id) && !/^(sea|jack)/.test(id)) {
    const t = first(id);
    if (!t) return null;
    const body: [number, number, number, number][] = [[0, 2, 6, 9], [0, 9, 6, 15], [0, 9, 6, 15]], lid: [number, number, number, number][] = [[1, 0, 5, 2], [1, 10, 5, 14], [1, 10, 5, 14]], hang: [number, number, number, number][] = [[11, 1, 13, 7], [11, 1, 13, 2], [11, 1, 13, 2]];
    return { faces: same(t), glow: true, parts: p.hanging === 'true' ? [body, lid, hang] : [body, lid] };
  }
  // Diese Bilder sind für die Modelle des Spiels zerlegt und passen nicht auf eine einfache Form.
  if (/^(end_rod|lever|(.*_)?lightning_rod|brewing_stand|bell|conduit|decorated_pot|sea_pickle|turtle_egg|sniffer_egg|(.*_)?(sign|shelf|banner|head|skull|chest|golem_statue))$/.test(id)) return null;
  if (/candle$/.test(id)) { const t = first(p.lit === 'true' ? `${id}_lit,${id}` : id); return t ? { faces: same(t), glow, parts: [[[0, 8, 2, 14], [0, 6, 2, 8], [0, 14, 2, 16]]] } : null; }
  // Pflanzen und alles, was im Spiel aus zwei gekreuzten Bildern besteht
  const known = translate(id, p), crossed = !!known.block?.endsWith('|x') || /(^|_)chain$/.test(id) && (p.axis ?? 'y') === 'y';
  const tint = tintOf(id, p);
  if (crossed || /^(wheat|carrots|potatoes|beetroots|nether_wart)$/.test(id)) {
    const age = Number(p.age ?? 0), stage = STAGES[id]?.[age] ?? age, berries = p.berries === 'true' ? '_lit' : '', half = upper ? '_top' : '_bottom';
    const t = first([id === 'sunflower' && upper ? 'sunflower_front' : '', SPECIAL[id]?.all ?? '', id + half, id + berries, `${id}_stage${stage}`, `${id}_stage_${stage}`, id, `${id}_stage3`, `${id}_up_tip`, `${id}_model_tip`, `${id}_0`].filter(Boolean).join());
    return t ? { faces: same(t, tint), cross: true, glow: glow || /fire/.test(id) } : null;
  }

  const cut = id.match(BLOCK_SUFFIX);
  if (cut && !SPECIAL[id]) {
    const n = id.slice(0, -cut[0].length);
    if (n === 'smooth_stone') return cut[1] === 'slab' ? facesOf('smooth_stone_slab') : facesOf('smooth_stone');
    for (const base of [`${n}_planks`, n === 'quartz' ? 'quartz_block' : '', n === 'purpur' ? 'purpur_block' : '', `${n}s`, n, `${n}_block`]) { const f = base && facesOf(base); if (f) return f; }
    return null;
  }
  return facesOf(id);

  function facesOf(id: string): PackLook | null {
    const s = SPECIAL[id] ?? {}, on = p.lit === 'true' ? '_on' : '';
    if (s.all === '') return null;
    // „Holz“ zeigt rundum Rinde.
    const wood = id.match(/^(.*)_(wood|hyphae)$/);
    if (wood) { const t = first(`${wood[1]}_${wood[2] === 'wood' ? 'log' : 'stem'}`); return t ? { faces: same(t) } : null; }
    const all = s.all && first(s.all.split(',').flatMap((n) => [n + on, n]).join());
    if (all) return { faces: same(all, tint), glow };
    const main = first(id), side = (s.side && first(s.side)) || first(`${id}_side${on},${id}_side`) || main || first(`${id}_side1,${id}_side0,${id}_front`);
    if (!side) { const any = first(`${id}_top,${id}_0,${id}_still,${id}_stage0`); return any ? { faces: same(any, tint), glow } : null; }
    const top = (s.top && first(s.top)) || first(`${id}_top${on},${id}_top,${id}_end`) || side, bottom = (s.bottom && first(s.bottom)) || first(`${id}_bottom`) || (id.endsWith('_nylium') ? side : top);
    const f = [side, side, top, bottom, side, side].map((tex): Tex => ({ tex, tint })) as Faces;
    const at = p.facing ?? p.orientation?.split('_')[0], front = first([p.lit === 'true' ? `${id}_front_on` : '', s.front ?? '', `${id}_front`].filter(Boolean).join());
    if (at !== undefined && FACE[at] !== undefined) {
      const n = FACE[at];
      if (/piston$/.test(id) || id === 'barrel') { for (let i = 0; i < 6; i++) f[i] = { tex: side }; f[OPPOSITE[n]] = { tex: bottom }; f[n] = { tex: id === 'barrel' ? (p.open === 'true' ? first('barrel_top_open') ?? top : top) : front ?? top }; }
      else {
        if (front) { if (n === 2 || n === 3) f[n] = { tex: first(`${id}_front_vertical`) ?? front }; else f[n] = { tex: front }; }
        const back = first(`${id}_back`);
        if (back) f[OPPOSITE[n]] = { tex: back };
      }
    } else if (front) f[5] = { tex: front };
    if (id === 'mushroom_stem' || /_mushroom_block$/.test(id)) { const inside = first('mushroom_block_inside'); if (inside) for (const d in FACE) if (p[d] === 'false') f[FACE[d]] = { tex: inside }; }
    const spin = /^(dirt|coarse_dirt|sand|red_sand|gravel|rooted_dirt|netherrack|end_stone|clay|mud)$/.test(id) ? 'all' as const : /^(podzol|mycelium|dirt_path|.*_nylium)$/.test(id) ? 'top' as const : undefined;
    return { faces: f, turn: spin, glow };
  }
}

/** Farben, die das Spiel je nach Landschaft über graue Gras-, Laub- und Wassertexturen legt. */
export const BIOMES: Record<string, { label: string; grass: string; leaves: string; water: string; /** Temperatur und Feuchte für die Farbkarte des Packs */ climate: [number, number] }> = {
  plains: { label: 'Ebene', grass: '#91bd59', leaves: '#77ab2f', water: '#3f76e4', climate: [0.8, 0.4] },
  forest: { label: 'Wald', grass: '#79c05a', leaves: '#59ae30', water: '#3f76e4', climate: [0.7, 0.8] },
  jungle: { label: 'Dschungel', grass: '#59c93c', leaves: '#30bb0b', water: '#3f76e4', climate: [0.95, 0.9] },
  desert: { label: 'Wüste / Savanne', grass: '#bfb755', leaves: '#aea42a', water: '#32a598', climate: [1, 0] },
  taiga: { label: 'Taiga', grass: '#86b783', leaves: '#68a464', water: '#287082', climate: [0.25, 0.8] },
  snowy: { label: 'Schneelandschaft', grass: '#80b497', leaves: '#60a17b', water: '#3d57d6', climate: [0, 0.5] },
  swamp: { label: 'Sumpf', grass: '#6a7039', leaves: '#6a7039', water: '#617b64', climate: [-1, 0] },
  cherry: { label: 'Kirschhain', grass: '#b6db61', leaves: '#b6db61', water: '#5db7ef', climate: [-1, 0] },
  autumn: { label: 'Herbst', grass: '#c9a045', leaves: '#d9822b', water: '#3f76e4', climate: [-1, 0] },
};

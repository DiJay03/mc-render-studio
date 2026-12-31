/** Übersetzt Blöcke aus Minecraft in eigene Muster und Formen. Es werden keine Originaltexturen mitgeliefert. */
type Props = Record<string, string>;
/** Kiste in Sechzehnteln: x0 y0 z0 x1 y1 z1 */
type Box = [number, number, number, number, number, number];

const DYES: Record<string, string> = {
  white: 'e4e8ea', orange: 'ee7a1c', magenta: 'bb48b2', light_blue: '46afd8', yellow: 'f3c32f', lime: '74b821', pink: 'eb91af', gray: '45494d',
  light_gray: '94958e', cyan: '1b8a92', purple: '7a30aa', blue: '3a3f9f', brown: '754b2b', green: '566f20', red: 'a52c25', black: '1b1c22',
};
/** Bretter, Rinde, Laub */
const WOODS: Record<string, [string, string, string]> = {
  oak: ['b08f59', '6d5533', '4f8f32'], spruce: ['7a5836', '45301b', '2f6644'], birch: ['cbb983', 'dfdccf', '739c4b'], jungle: ['a97a56', '5c4a22', '3f9428'],
  acacia: ['b0603a', '6a625b', '6a9a35'], dark_oak: ['4d331b', '3e301c', '3d7a2b'], mangrove: ['7a3a35', '584430', '4f8c30'], cherry: ['e4b8b0', '3f2832', 'eda3c4'],
  bamboo: ['c6b356', '7f903a', '5f9a34'], crimson: ['6b3650', '5f1f26', '7b1218'], warped: ['30716a', '3d4155', '168184'], pale_oak: ['e4dad8', '5b534f', '7d847a'],
};
const m = (style: string, a: string, b?: string) => `${style}~${a}${b ? `~${b}` : ''}`;
/** Feste Zuordnungen. Ohne „~“ ist es eine Vorlage aus BLOCKS. */
const FIXED: Record<string, string> = {
  grass_block: 'grass', dirt: 'dirt', coarse_dirt: m('flecks', '77553b'), rooted_dirt: m('flecks', '8d6a4c'), dirt_path: m('cap', 'a8894a', '8a5f3f'), farmland: m('cap', '5f4029', '8a5f3f'),
  podzol: m('cap', '6b4a20', '8a5f3f'), mycelium: m('cap', '77686f', '8a5f3f'), mud: m('flecks', '3c393d'), packed_mud: m('flecks', '8e6b4f'), mud_bricks: m('bricks', '8a6a4e'), muddy_mangrove_roots: m('flecks', '46392e'), mangrove_roots: m('bark', '5a4630'),
  sand: 'sand', red_sand: 'redsand', gravel: m('cobble', '85807d', '6a6664'), suspicious_sand: 'sand', suspicious_gravel: m('cobble', '85807d', '6a6664'), clay: m('flecks', 'a1a7b3'),
  sandstone: 'sandstone', cut_sandstone: 'sandstone', chiseled_sandstone: 'sandstone', smooth_sandstone: m('plain', 'dfca97'), red_sandstone: m('flecks', 'b9632a'), cut_red_sandstone: m('tiles', 'b9632a'), chiseled_red_sandstone: m('tiles', 'b9632a'), smooth_red_sandstone: m('plain', 'b9632a'),
  stone: 'stone', smooth_stone: m('plain', '9fa2a5'), cobblestone: 'cobble', mossy_cobblestone: 'mossy', stone_bricks: 'bricks', cracked_stone_bricks: 'bricks', mossy_stone_bricks: m('bricks', '74806a'), chiseled_stone_bricks: m('tiles', '8a8f97'), bedrock: m('cobble', '55565a', '2b2c2f'),
  granite: m('flecks', '9c6a57'), polished_granite: m('gem', '9f6c59'), diorite: m('flecks', 'c3c4c6'), polished_diorite: m('gem', 'c4c5c8'), andesite: m('flecks', '8a8c8d'), polished_andesite: m('gem', '868a89'),
  deepslate: m('flecks', '535459'), cobbled_deepslate: m('cobble', '56575b', '35363a'), polished_deepslate: m('gem', '4c4d51'), deepslate_bricks: m('bricks', '4a4b50'), cracked_deepslate_bricks: m('bricks', '4a4b50'), deepslate_tiles: m('tiles', '38393d'), cracked_deepslate_tiles: m('tiles', '38393d'), chiseled_deepslate: m('tiles', '3a3b3f'), reinforced_deepslate: m('gem', '5a625c'),
  tuff: m('flecks', '6e6f67'), polished_tuff: m('gem', '666c66'), tuff_bricks: m('bricks', '656b64'), chiseled_tuff: m('tiles', '656b64'), chiseled_tuff_bricks: m('tiles', '656b64'), calcite: m('flecks', 'dfe0dc'), dripstone_block: m('flecks', '866b5c'), pointed_dripstone: m('flecks', '866b5c'),
  bricks: 'redbricks', netherrack: m('flecks', '6f2f2f'), nether_bricks: m('tiles', '35191e'), cracked_nether_bricks: m('tiles', '35191e'), chiseled_nether_bricks: m('tiles', '35191e'), red_nether_bricks: m('tiles', '50090c'), soul_sand: m('flecks', '57443a'), soul_soil: m('flecks', '513f34'),
  basalt: m('pillar', '55565c'), polished_basalt: m('pillar', '626368'), smooth_basalt: m('flecks', '4b4b50'), blackstone: m('flecks', '2d2730'), gilded_blackstone: m('ore', 'e8ae3a'), polished_blackstone: m('gem', '38343d'), polished_blackstone_bricks: m('bricks', '332e36'), cracked_polished_blackstone_bricks: m('bricks', '332e36'), chiseled_polished_blackstone: m('tiles', '38343d'),
  magma_block: 'lava', lava: 'lava', water: 'water', bubble_column: 'water', obsidian: 'obsidian', crying_obsidian: m('ore', '9a4df0', '1d1730'), end_stone: m('cobble', 'dcdfa1', 'c0c287'), end_stone_bricks: m('bricks', 'dbe0a4'), purpur_block: m('tiles', 'aa7eaa'), purpur_pillar: m('pillar', 'ac81ac'),
  quartz_block: m('plain', 'ebe5de'), smooth_quartz: m('plain', 'ebe5de'), quartz_pillar: m('pillar', 'ebe5de'), quartz_bricks: m('bricks', 'e9e3db'), chiseled_quartz_block: m('tiles', 'e8e2da'), prismarine: m('cobble', '64a097', '4e877f'), prismarine_bricks: m('tiles', '65aea0'), dark_prismarine: m('tiles', '345d4e'), sea_lantern: m('glow', 'c4ddd3'),
  ice: 'ice', frosted_ice: 'ice', packed_ice: m('flecks', '8fb4fa'), blue_ice: m('flecks', '76a8fb'), snow_block: m('flecks', 'eef4fb'), snow: m('flecks', 'eef4fb'), powder_snow: m('flecks', 'eef4fb'),
  glass: 'glass', tinted_glass: m('glass', '2c2630'), glowstone: 'lamp', shroomlight: m('glow', 'f39a4d'), jack_o_lantern: m('glow', 'e8912a'), ochre_froglight: m('glow', 'f8e9b0'), verdant_froglight: m('glow', 'dff3d8'), pearlescent_froglight: m('glow', 'f3e4ee'), redstone_lamp: m('tiles', '7a4526'), beacon: m('glow', '8fe8e2'),
  coal_ore: m('ore', '2c2d30'), iron_ore: m('ore', 'd8af93'), copper_ore: m('ore', 'e0734d'), gold_ore: 'goldore', redstone_ore: m('ore', 'e5231b'), emerald_ore: m('ore', '2bcf6a'), lapis_ore: m('ore', '2a56c4'), diamond_ore: 'gemore', nether_quartz_ore: m('ore', 'e6dcd2', '6f2f2f'), nether_gold_ore: m('ore', 'f2c33c', '6f2f2f'), ancient_debris: m('flecks', '64483f'),
  coal_block: m('gem', '1c1c1f'), iron_block: m('gem', 'dcdcdc'), gold_block: 'gold', diamond_block: 'gem', emerald_block: m('gem', '34cc62'), lapis_block: m('gem', '2551ad'), redstone_block: m('gem', 'b01b08'), netherite_block: m('gem', '45404a'), copper_block: m('gem', 'c36e52'), amethyst_block: m('gem', '8a66c2'), budding_amethyst: m('gem', '8a66c2'), raw_iron_block: m('flecks', 'a98a6d'), raw_gold_block: m('flecks', 'deaa30'), raw_copper_block: m('flecks', '9c6a50'),
  exposed_copper: m('gem', 'a17e68'), weathered_copper: m('gem', '6d9a70'), oxidized_copper: m('gem', '55a688'), cut_copper: m('tiles', 'c06c51'), exposed_cut_copper: m('tiles', '9c7b66'), weathered_cut_copper: m('tiles', '6e966e'), oxidized_cut_copper: m('tiles', '509e82'),
  moss_block: m('flecks', '5b7030'), pale_moss_block: m('flecks', '6d746c'), hay_block: m('pillar', 'b99718'), pumpkin: m('pillar', 'cc7a1e'), carved_pumpkin: m('pillar', 'c4731b'), melon: m('pillar', '72952a'), cactus: 'cactus', bamboo_mosaic: m('planks', 'bfa94d'), bookshelf: m('tiles', '8a6136'), chiseled_bookshelf: m('tiles', '9a7447'), sponge: m('flecks', 'c4c14b'), wet_sponge: m('flecks', 'aab047'), slime_block: m('glass', '70c05c'), honey_block: m('glass', 'f0a32e'), honeycomb_block: m('tiles', 'e5941e'),
  brown_mushroom_block: m('flecks', '967052'), red_mushroom_block: m('flecks', 'c42f2c'), mushroom_stem: m('plain', 'cbc4b9'), nether_wart_block: m('flecks', '740503'), warped_wart_block: m('flecks', '167879'), crimson_nylium: m('cap', '841f20', '6f2f2f'), warped_nylium: m('cap', '2b7365', '6f2f2f'), bone_block: m('pillar', 'dfdbc3'), sculk: m('flecks', '0e2230'), dried_kelp_block: m('tiles', '343c24'), target: m('flecks', 'e2aa9e'), tnt: m('tiles', 'c23a26'), resin_block: m('flecks', 'd95f14'), resin_bricks: m('bricks', 'cd5618'),
  crafting_table: m('planks', '7d5330'), fletching_table: m('planks', 'c5b17f'), cartography_table: m('planks', '5a3f2a'), smithing_table: m('gem', '3a3a48'), loom: m('planks', '9a7b5a'), barrel: m('planks', '7a5836'), beehive: m('planks', 'b4915a'), bee_nest: m('tiles', 'c69a4b'), note_block: m('planks', '6b4530'), jukebox: m('planks', '6b4530'), composter: m('planks', '8a6338'), lectern: m('planks', 'ab8a55'),
  furnace: m('gem', '77797c'), blast_furnace: m('gem', '5b5b5e'), smoker: m('gem', '6a5a45'), dispenser: m('gem', '77797c'), dropper: m('gem', '77797c'), observer: m('gem', '66686a'), piston: m('planks', '9a8256'), sticky_piston: m('planks', '8a8a52'), lodestone: m('tiles', '94969a'), respawn_anchor: m('glow', '7b2fd0'), spawner: m('tiles', '2a3b4a'), command_block: m('gem', 'b5876a'), crafter: m('gem', '77797c'), trial_spawner: m('tiles', '3f5866'),
  enchanting_table: m('gem', '8a2a2a'), ender_chest: m('gem', '2c3c40'), chest: m('planks', 'a3742c'), trapped_chest: m('planks', 'a3742c'), anvil: m('gem', '454548'), chipped_anvil: m('gem', '454548'), damaged_anvil: m('gem', '454548'), cauldron: m('gem', '4a4a4d'), hopper: m('gem', '4a4a4d'), brewing_stand: m('gem', '7a7a70'), stonecutter: m('gem', '8a8a8a'), grindstone: m('gem', '8f8f8f'), bell: m('gem', 'f0c93a'), conduit: m('gem', 'a48a6e'), dragon_egg: m('flecks', '16091c'), cake: m('plain', 'ecdfd2'), decorated_pot: m('plain', '8e4a38'), flower_pot: m('plain', '8a4a38'), end_portal_frame: m('gem', '5f8a78'), end_portal: m('plain', '0b1020'), end_gateway: m('plain', '0b1020'), daylight_detector: m('tiles', 'a89878'),
  iron_bars: m('gem', '8d8f8e'), chain: m('gem', '3e4453'), lightning_rod: m('gem', 'c36e52'), scaffolding: m('planks', 'c9a758'), ladder: m('planks', 'a5824c'), end_rod: m('glow', 'f5eee4'), torch: m('torch', 'ffd36a'), wall_torch: m('torch', 'ffd36a'), soul_torch: m('torch', '7ff0f5'), soul_wall_torch: m('torch', '7ff0f5'), redstone_torch: m('torch', 'ff4a30'), redstone_wall_torch: m('torch', 'ff4a30'), lantern: m('glow', 'f6b85a'), soul_lantern: m('glow', '7fe6ee'), campfire: m('glow', 'f08a2c'), soul_campfire: m('glow', '57cfe0'), fire: m('sprite', 'ff9a2c'), soul_fire: m('sprite', '4fd8e8'), candle: m('plain', 'e6cfa0'), sea_pickle: m('glow', 'a7b45c'), nether_portal: m('glass', '8a35e0'),
  grass: m('tuft', '6fae3c'), short_grass: m('tuft', '6fae3c'), tall_grass: m('tuft', '6fae3c'), fern: m('tuft', '4d9142'), large_fern: m('tuft', '4d9142'), short_dry_grass: m('tuft', 'b59d63'), tall_dry_grass: m('tuft', 'b59d63'), bush: m('tuft', '5b8f38'), dead_bush: m('tuft', 'a97a3f'), seagrass: m('tuft', '3f8f3a'), tall_seagrass: m('tuft', '3f8f3a'), kelp: m('tuft', '4d8f4a'), kelp_plant: m('tuft', '4d8f4a'), sugar_cane: m('stalks', '8fbf5a'), bamboo: m('stalks', '6f9a2c'), wheat: m('stalks', 'c9ae4a'), carrots: m('tuft', '3f9a2a'), potatoes: m('tuft', '4f9a3a'), beetroots: m('tuft', '4f8a3a'), nether_wart: m('tuft', '8a1a1a'), sweet_berry_bush: m('flower', 'b3262a'), cobweb: m('tuft', 'e6e9ec'), hanging_roots: m('tuft', '9a7350'), nether_sprouts: m('tuft', '169a88'), crimson_roots: m('tuft', '9a1f2c'), warped_roots: m('tuft', '1f9a88'), cave_vines: m('tuft', '5a8a2f'), cave_vines_plant: m('tuft', '5a8a2f'), twisting_vines: m('tuft', '169a88'), twisting_vines_plant: m('tuft', '169a88'), weeping_vines: m('tuft', '9a1a10'), weeping_vines_plant: m('tuft', '9a1a10'), vine: m('leaves', '4a8a2c'), glow_lichen: m('leaves', '7f9a8c'), lily_pad: m('plain', '2f7a34'), pink_petals: m('leaves', 'f0b0d4'), leaf_litter: m('leaves', '8a5a34'), azalea: m('leaves', '6b8a35'), flowering_azalea: m('leaves', '8a7a5a'), azalea_leaves: m('leaves', '5f7a2e'), flowering_azalea_leaves: m('leaves', '8a7a5a'), amethyst_cluster: m('tuft', 'b18ae8'), large_amethyst_bud: m('tuft', 'b18ae8'), medium_amethyst_bud: m('tuft', 'b18ae8'), small_amethyst_bud: m('tuft', 'b18ae8'),
  grass_path: m('cap', 'a8894a', '8a5f3f'), attached_pumpkin_stem: m('tuft', '7a9a3a'), attached_melon_stem: m('tuft', '7a9a3a'), pumpkin_stem: m('tuft', '7a9a3a'), melon_stem: m('tuft', '7a9a3a'), torchflower_crop: m('tuft', '4f8a4a'), pitcher_crop: m('tuft', '4f8a5a'), pale_hanging_moss: m('tuft', '6d746c'), small_dripleaf: m('tuft', '5f8a34'), big_dripleaf_stem: m('tuft', '5f8a34'), big_dripleaf: m('plain', '6f9a3a'), firefly_bush: m('tuft', '4f7a3a'), azalea_bush: m('leaves', '6b8a35'), flowering_azalea_bush: m('leaves', '8a7a5a'), wildflowers: m('leaves', 'e8c84a'),
  cocoa: m('plain', '9a5a2a'), turtle_egg: m('plain', 'e0dcc0'), sniffer_egg: m('flecks', '8a3a30'), dried_ghast: m('flecks', 'b8b0ac'), cactus_flower: m('flower', 'e070a0'), golden_dandelion: m('flower', 'ffc21a'), repeating_command_block: m('gem', '7a68b0'), chain_command_block: m('gem', '7aa894'), candle_cake: m('plain', 'ecdfd2'),
  water_cauldron: m('gem', '4a4a4d'), lava_cauldron: m('gem', '4a4a4d'), powder_snow_cauldron: m('gem', '4a4a4d'), sculk_sensor: m('flecks', '0f3a44'), calibrated_sculk_sensor: m('flecks', '0f3a44'), sculk_catalyst: m('flecks', '1f3038'), sculk_shrieker: m('flecks', '26383c'), vault: m('tiles', '3f5866'), heavy_core: m('gem', '50535c'), creaking_heart: m('bark', '5b534f', 'e8923a'), chiseled_resin_bricks: m('tiles', 'cd5618'),
  iron_chain: m('gem', '3e4453'), copper_torch: m('torch', '8fe89a'), copper_wall_torch: m('torch', '8fe89a'),
  dandelion: m('flower', 'ffd83a'), poppy: m('flower', 'e0352c'), blue_orchid: m('flower', '2fb0f0'), allium: m('flower', 'b878e8'), azure_bluet: m('flower', 'eef2dc'), red_tulip: m('flower', 'd8402c'), orange_tulip: m('flower', 'e88a30'), white_tulip: m('flower', 'eeeeee'), pink_tulip: m('flower', 'eab0e0'), oxeye_daisy: m('flower', 'f4f4f0'), cornflower: m('flower', '4a6ae0'), lily_of_the_valley: m('flower', 'f6f6f6'), wither_rose: m('flower', '24221e'), sunflower: m('flower', 'ffc928'), lilac: m('flower', 'd09ad8'), rose_bush: m('flower', 'd42c20'), peony: m('flower', 'eab8e4'), torchflower: m('flower', 'f08a28'), pitcher_plant: m('flower', '7a8ad8'), spore_blossom: m('flower', 'e070b0'), brown_mushroom: m('flower', '9a7450'), red_mushroom: m('flower', 'd8302a'), crimson_fungus: m('flower', 'a82020'), warped_fungus: m('flower', '20a090'), open_eyeblossom: m('flower', 'f08030'), closed_eyeblossom: m('flower', '8a8a86'), chorus_plant: m('flecks', '64405f'), chorus_flower: m('flecks', '9a7a98'),
};
/** Dafür gibt es nichts Sichtbares oder nichts Sinnvolles zu zeigen. */
const SKIP = /^(resin_clump|test_block|test_instance_block|structure_block|jigsaw|air|cave_air|void_air|structure_void|barrier|light|moving_piston|tripwire|tripwire_hook|redstone_wire|repeater|comparator|lever|frogspawn|sculk_vein|.*(button|_sign|^sign|_head|_skull|_banner|rail))$/;
const CROSS = new Set(['tuft', 'flower', 'stalks', 'sprite']);

/** Muster eines vollen Blocks. null = unbekannt. */
export function material(id: string): string | null {
  if (Object.hasOwn(FIXED, id)) return FIXED[id];
  if (id.startsWith('waxed_') || id.startsWith('infested_')) return material(id.slice(id.indexOf('_') + 1));
  if (id.startsWith('potted_')) return material(id.slice(7));
  if (id.endsWith('_ore')) { const base = material(id.replace('deepslate_', '')); return base && (base.includes('~') ? `${base.split('~').slice(0, 2).join('~')}~535459` : m('ore', id.includes('gold') ? 'f2c33c' : '4fd6dc', '535459')); }
  const metal = id.match(/^(exposed_|weathered_|oxidized_)?(?:(chiseled)_copper|copper_(grate|bulb|bars|chain|lantern|chest|golem_statue)|(lightning_rod))$/);
  if (metal) {
    const c = { exposed_: 'a17e68', weathered_: '6d9a70', oxidized_: '55a688' }[metal[1]] ?? 'c36e52', part = metal[2] ?? metal[3] ?? metal[4];
    return m(/bulb|lantern/.test(part) ? 'glow' : /chiseled|grate/.test(part) ? 'tiles' : 'gem', part === 'lantern' ? '9fe8a0' : part === 'bulb' ? 'e8a060' : c);
  }
  for (const wood in WOODS) {
    if (!id.startsWith(wood + '_') && !id.startsWith(`stripped_${wood}_`)) continue;
    const [plank, bark, leaf] = WOODS[wood], rest = id.slice(id.indexOf(wood) + wood.length + 1);
    if (rest === 'leaves') return wood === 'oak' ? 'leaves' : wood === 'spruce' ? 'darkleaves' : wood === 'cherry' ? 'pinkleaves' : m('leaves', leaf);
    if (/^(log|wood|stem|hyphae|block)$/.test(rest)) return id.startsWith('stripped_') ? m('bark', plank, plank) : wood === 'oak' && rest === 'log' ? 'log' : wood === 'birch' ? 'birch' : m('bark', bark, /wood|hyphae/.test(rest) ? bark : plank);
    if (rest === 'sapling' || rest === 'propagule') return m('tuft', leaf);
    return wood === 'oak' ? 'planks' : m('planks', plank);
  }
  for (const dye in DYES) {
    if (!id.startsWith(dye + '_')) continue;
    const c = DYES[dye], rest = id.slice(dye.length + 1);
    if (rest === 'terracotta') return m('plain', { white: 'd2b2a1', orange: 'a25426', magenta: '96586d', light_blue: '726d8a', yellow: 'ba8524', lime: '687635', pink: 'a24e4f', gray: '3a2a24', light_gray: '876b62', cyan: '575b5b', purple: '764656', blue: '4a3c5b', brown: '4d3324', green: '4c532a', red: '8f3d2f', black: '251710' }[dye]!);
    if (rest.includes('stained_glass')) return m('glass', c);
    if (rest === 'wool' || rest === 'carpet' || rest === 'bed') return m('wool', c);
    if (rest === 'glazed_terracotta') return m('tiles', c);
    if (rest === 'concrete_powder') return m('flecks', c);
    if (/^(concrete|shulker_box|candle)$/.test(rest)) return m('plain', c);
  }
  if (id === 'terracotta') return m('plain', '985e44');
  if (id === 'shulker_box') return m('plain', '976997');
  if (id.endsWith('_candle')) return FIXED.candle;
  if (id.endsWith('_candle_cake')) return FIXED.cake;
  if (/coral/.test(id)) return m(/block/.test(id) ? 'flecks' : 'tuft', id.startsWith('dead') ? '857d79' : id.includes('tube') ? '3158cf' : id.includes('brain') ? 'cf5b9f' : id.includes('bubble') ? 'a5179f' : id.includes('fire') ? 'a4232f' : 'd8c842');
  return null;
}

material.names = Object.keys(FIXED);
export const DYE_NAMES = Object.keys(DYES), WOOD_NAMES = Object.keys(WOODS);

/** Grundmaterial zu Treppen, Stufen, Mauern usw.: „brick_stairs“ → „bricks“. */
function baseOf(name: string): string | null {
  for (const id of [`${name}_planks`, name, `${name}s`, `${name}_block`, name === 'quartz' ? 'quartz_block' : '', name === 'petrified_oak' ? 'oak_planks' : '']) { const found = id && material(id); if (found) return found; }
  return null;
}

const TURN: Record<string, number> = { north: 0, east: 1, south: 2, west: 3 };
/** Dreht eine nach Norden gerichtete Kiste im Uhrzeigersinn von oben. */
const turned = (b: Box, turns: number): Box => {
  for (let i = 0; i < turns; i++) b = [16 - b[5], b[1], b[0], 16 - b[2], b[4], b[3]];
  return b;
};
const facing = (p: Props) => TURN[p.facing] ?? 0;
const code = (boxes: Box[]) => 'b' + boxes.flat().map((v) => v.toString(17)).join('');
const on = (v: string | undefined) => v !== undefined && v !== 'false' && v !== 'none' && v !== '0';
/** Mittelpfosten und Arme in alle Richtungen, die verbunden sind. */
const arms = (p: Props, post: Box | null, arm: Box[]) => [...(post ? [post] : []), ...['north', 'east', 'south', 'west'].flatMap((d, i) => (on(p[d]) ? arm.map((b) => turned(b, i)) : []))];

function shape(id: string, p: Props): string | null {
  if (id.endsWith('_slab')) return p.type === 'double' ? '' : code([p.type === 'top' ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16]]);
  if (id.endsWith('_stairs')) {
    const s = p.shape ?? 'straight', step: Box[] = s === 'outer_left' ? [[0, 8, 0, 8, 16, 8]] : s === 'outer_right' ? [[8, 8, 0, 16, 16, 8]] : [[0, 8, 0, 16, 16, 8]];
    if (s === 'inner_left') step.push([0, 8, 8, 8, 16, 16]);
    if (s === 'inner_right') step.push([8, 8, 8, 16, 16, 16]);
    const all: Box[] = [[0, 0, 0, 16, 8, 16], ...step.map((b) => turned(b, facing(p)))];
    return code(p.half === 'top' ? all.map(([a, y0, b, c, y1, d]) => [a, 16 - y1, b, c, 16 - y0, d]) : all);
  }
  if (id.endsWith('_fence_gate')) { const b: Box[] = on(p.open) ? [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9], [0, 6, 0, 2, 15, 7], [14, 6, 0, 16, 15, 7]] : [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9], [2, 6, 7, 14, 9, 9], [2, 12, 7, 14, 15, 9]]; return code(b.map((x) => turned(x, facing(p)))); }
  if (id.endsWith('_fence')) return code(arms(p, [6, 0, 6, 10, 16, 10], [[7, 6, 0, 9, 9, 6], [7, 12, 0, 9, 15, 6]]));
  if (id.endsWith('_wall')) return code(arms(p, on(p.up ?? 'true') ? [4, 0, 4, 12, 16, 12] : null, [[5, 0, 0, 11, p.north === 'tall' || p.east === 'tall' || p.south === 'tall' || p.west === 'tall' ? 16 : 14, 8]]));
  if (id.endsWith('_pane') || id.endsWith('_bars')) return code(arms(p, [7, 0, 7, 9, 16, 9], [[7, 0, 0, 9, 16, 7]]));
  if (id.endsWith('_carpet') || id.endsWith('_pressure_plate') || /^(lily_pad|pink_petals|leaf_litter|wildflowers)$/.test(id)) return code([[0, 0, 0, 16, 1, 16]]);
  if (id === 'snow') { const n = Math.min(8, Math.max(1, Number(p.layers) || 1)); return n === 8 ? '' : code([[0, 0, 0, 16, n * 2, 16]]); }
  if (id === 'dirt_path' || id === 'farmland') return code([[0, 0, 0, 16, 15, 16]]);
  if (id.endsWith('_trapdoor')) return code([on(p.open) ? turned([0, 0, 13, 16, 16, 16], facing(p)) : p.half === 'top' ? [0, 13, 0, 16, 16, 16] : [0, 0, 0, 16, 3, 16]]);
  if (id.endsWith('_door')) return code([turned([0, 0, 13, 16, 16, 16], (facing(p) + (on(p.open) ? (p.hinge === 'right' ? 3 : 1) : 0)) % 4)]);
  if (id.endsWith('_bed')) return code([[0, 3, 0, 16, 9, 16]]);
  if (id === 'ladder') return code([turned([0, 0, 15, 16, 16, 16], facing(p))]);
  if (id === 'vine' || id === 'glow_lichen') { const b = arms(p, null, [[0, 0, 0, 16, 16, 1]]); if (on(p.up)) b.push([0, 15, 0, 16, 16, 16]); if (on(p.down)) b.push([0, 0, 0, 16, 1, 16]); return b.length ? code(b) : code([[0, 0, 0, 16, 16, 1]]); }
  if (id.endsWith('wall_torch')) return code([turned([7, 3, 11, 9, 13, 13], facing(p))]);
  if (id.endsWith('torch')) return code([[7, 0, 7, 9, 10, 9]]);
  if (id.endsWith('lantern') && !/^(sea|jack)/.test(id)) return code(on(p.hanging) ? [[5, 1, 5, 11, 8, 11], [6, 8, 6, 10, 10, 10], [7, 10, 7, 9, 16, 9]] : [[5, 0, 5, 11, 7, 11], [6, 7, 6, 10, 9, 10]]);
  if (/(^end_rod|chain|lightning_rod)$/.test(id)) { const axis = p.axis ?? ({ east: 'x', west: 'x', north: 'z', south: 'z' }[p.facing] ?? 'y'); return code([axis === 'x' ? [0, 7, 7, 16, 9, 9] : axis === 'z' ? [7, 7, 0, 9, 9, 16] : [7, 0, 7, 9, 16, 9]]); }
  if (id.endsWith('campfire')) return code([[1, 0, 1, 15, 6, 15]]);
  if (id.endsWith('chest')) return code([[p.type === 'right' ? 0 : 1, 0, 1, p.type === 'left' ? 16 : 15, 14, 15]].map((b) => turned(b as Box, facing(p))));
  if (id.endsWith('anvil')) return code(([[2, 0, 2, 14, 4, 14], [4, 4, 5, 12, 10, 11], [0, 10, 3, 16, 16, 13]] as Box[]).map((b) => turned(b, facing(p) + 1)));
  if (id.endsWith('cauldron') || id === 'composter') return code([[0, 3, 0, 16, 5, 16], [0, 5, 0, 2, 16, 16], [14, 5, 0, 16, 16, 16], [2, 5, 0, 14, 16, 2], [2, 5, 14, 14, 16, 16], [0, 0, 0, 4, 3, 4], [12, 0, 12, 16, 3, 16]]);
  if (id === 'hopper') return code([[0, 10, 0, 16, 16, 16], [4, 4, 4, 12, 10, 12], [6, 0, 6, 10, 4, 10]]);
  if (id === 'enchanting_table') return code([[0, 0, 0, 16, 12, 16]]);
  if (id === 'end_portal_frame') return code([[0, 0, 0, 16, 13, 16]]);
  if (id === 'daylight_detector' || id === 'stonecutter') return code([[0, 0, 0, 16, id === 'stonecutter' ? 9 : 6, 16]]);
  if (id === 'lectern') return code([[0, 0, 0, 16, 2, 16], [4, 2, 4, 12, 13, 12], [0, 12, 1, 16, 15, 15]]);
  if (id === 'scaffolding') return code([[0, 14, 0, 16, 16, 16], [0, 0, 0, 2, 14, 2], [14, 0, 0, 16, 14, 2], [0, 0, 14, 2, 14, 16], [14, 0, 14, 16, 14, 16]]);
  if (id === 'cactus') return code([[1, 0, 1, 15, 16, 15]]);
  if (id.endsWith('cake')) return code([[1, 0, 1, 15, 8, 15]]);
  if (id.endsWith('candle') || id === 'sea_pickle') return code([[7, 0, 7, 9, 6, 9]]);
  if (id === 'cocoa') return code([turned([5, 4, 1, 11, 12, 7], facing(p))]);
  if (id === 'big_dripleaf') return code([[0, 14, 0, 16, 15, 16]]);
  if (id === 'turtle_egg') return code([[5, 0, 4, 10, 6, 9], [2, 0, 10, 5, 4, 13]]);
  if (/sculk_(sensor|shrieker)$/.test(id)) return code([[0, 0, 0, 16, 8, 16]]);
  if (/^(heavy_core|dried_ghast|.*golem_statue)$/.test(id)) return code([[4, 0, 4, 12, id.endsWith('statue') ? 14 : 8, 12]]);
  if (/^(bell|brewing_stand|conduit|dragon_egg|decorated_pot|grindstone|pointed_dripstone)$/.test(id)) return code([[4, 0, 4, 12, 14, 12]]);
  if (id === 'flower_pot' || id.startsWith('potted_')) return code([[5, 0, 5, 11, 6, 11]]);
  if (id === 'nether_portal') return code([p.axis === 'z' ? [6, 0, 0, 10, 16, 16] : [0, 0, 6, 16, 16, 10]]);
  if (id === 'chorus_plant') return code(arms(p, [4, 4, 4, 12, on(p.up) ? 16 : 12, 12], [[4, 4, 0, 12, 12, 4]]));
  if (/^(water|lava)$/.test(id)) { const n = Number(p.level) || 0; return code([[0, 0, 0, 16, n >= 8 ? 16 : Math.max(2, 14 - n * 2), 16]]); }
  return p.axis === 'x' ? 'ax' : p.axis === 'z' ? 'az' : '';
}

const SUFFIX = /_(slab|stairs|fence_gate|fence|wall|stained_glass_pane|pane|pressure_plate|trapdoor|door)$/;
/** „minecraft:oak_stairs“ + Eigenschaften → Eintrag für Cells, z. B. „planks|b000g8g…“. null = weglassen. `known` = falsch, wenn geraten wurde. */
export function translate(name: string, props: Props = {}): { block: string | null; known: boolean } {
  const id = name.replace(/^[a-z0-9_.-]+:/, '');
  if (SKIP.test(id)) return { block: null, known: true };
  const cut = id.match(SUFFIX);
  let found = cut && !Object.hasOwn(FIXED, id)
    ? cut[1].endsWith('pane') ? (id === 'glass_pane' ? 'glass' : material(id.replace('_pane', ''))) : id.startsWith('iron_') ? m('gem', 'd0d0d0') : id.startsWith('heavy_') ? m('gem', 'dcdcdc') : id.startsWith('light_weighted') ? 'gold' : baseOf(id.replace(/^waxed_/, '').slice(0, -cut[0].length))
    : id === 'moss_carpet' ? FIXED.moss_block : id === 'pale_moss_carpet' ? FIXED.pale_moss_block : material(id);
  const known = !!found;
  found ??= 'stone';
  if (CROSS.has(found.split('~')[0]) && !id.startsWith('potted_')) return { block: `${found}|x`, known };
  if (id.startsWith('potted_')) found = FIXED.flower_pot;
  const form = shape(id, props);
  return { block: form ? `${found}|${form}` : found, known };
}

/** Blöcke aus Minecraft 1.12 und älter haben Nummern. */
const COLORS = Object.keys(DYES), LEGACY_WOOD = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak'];
const LEGACY = ('air stone grass_block dirt cobblestone planks sapling bedrock water water lava lava sand gravel gold_ore iron_ore coal_ore log leaves sponge glass lapis_ore lapis_block dispenser sandstone note_block bed powered_rail detector_rail sticky_piston cobweb tallgrass dead_bush piston air wool air dandelion flower brown_mushroom red_mushroom gold_block iron_block double_slab slab bricks tnt bookshelf mossy_cobblestone obsidian torch fire spawner oak_stairs chest redstone_wire diamond_ore diamond_block crafting_table wheat farmland furnace furnace oak_sign oak_door ladder rail cobblestone_stairs oak_wall_sign lever stone_pressure_plate iron_door oak_pressure_plate redstone_ore redstone_ore redstone_torch redstone_torch stone_button snow ice snow_block cactus clay sugar_cane jukebox oak_fence pumpkin netherrack soul_sand glowstone nether_portal jack_o_lantern cake repeater repeater stained_glass trapdoor infested_stone stone_bricks brown_mushroom_block red_mushroom_block iron_bars glass_pane melon air air vine oak_fence_gate brick_stairs stone_brick_stairs mycelium lily_pad nether_bricks nether_brick_fence nether_brick_stairs nether_wart enchanting_table brewing_stand cauldron end_portal end_portal_frame end_stone dragon_egg redstone_lamp redstone_lamp double_wood_slab wood_slab air sandstone_stairs emerald_ore ender_chest tripwire_hook tripwire emerald_block spruce_stairs birch_stairs jungle_stairs command_block beacon cobblestone_wall flower_pot carrots potatoes oak_button skeleton_skull anvil trapped_chest light_weighted_pressure_plate heavy_weighted_pressure_plate comparator comparator daylight_detector redstone_block nether_quartz_ore hopper quartz_block quartz_stairs activator_rail dropper stained_terracotta stained_glass_pane leaves2 log2 acacia_stairs dark_oak_stairs slime_block barrier iron_trapdoor prismarine sea_lantern hay_block carpet terracotta coal_block packed_ice double_plant white_banner white_wall_banner daylight_detector red_sandstone red_sandstone_stairs double_red_sandstone_slab red_sandstone_slab spruce_fence_gate birch_fence_gate jungle_fence_gate dark_oak_fence_gate acacia_fence_gate spruce_fence birch_fence jungle_fence dark_oak_fence acacia_fence spruce_door birch_door jungle_door acacia_door dark_oak_door end_rod chorus_plant chorus_flower purpur_block purpur_pillar purpur_stairs double_purpur_slab purpur_slab end_stone_bricks beetroots dirt_path end_gateway command_block command_block frosted_ice magma_block nether_wart_block red_nether_bricks bone_block structure_void observer').split(' ');
const pickOf = (list: string, d: number) => { const l = list.split(' '); return l[d] ?? l[0]; };
const SLABS = 'smooth_stone sandstone oak cobblestone brick stone_brick nether_brick quartz';

/** Nummer und Zusatzwert → Name und Eigenschaften wie in neueren Versionen. */
export function modernBlock(id: number, data: number): [string, Props] {
  if (id >= 219 && id <= 234) return [`${COLORS[id - 219]}_shulker_box`, {}];
  if (id >= 235 && id <= 250) return [`${COLORS[id - 235]}_glazed_terracotta`, {}];
  if (id === 251) return [`${COLORS[data]}_concrete`, {}];
  if (id === 252) return [`${COLORS[data]}_concrete_powder`, {}];
  const name = LEGACY[id], half = data & 8 ? 'top' : 'bottom', wood = LEGACY_WOOD[data & 7] ?? 'oak', axis = { axis: ['y', 'x', 'z', 'y'][(data >> 2) & 3] };
  if (!name) return ['stone', {}];
  if (name.endsWith('_stairs')) return [name, { facing: ['east', 'west', 'south', 'north'][data & 3], half: data & 4 ? 'top' : 'bottom' }];
  if (/_fence_gate$/.test(name)) return [name, { facing: ['south', 'west', 'north', 'east'][data & 3], open: String(!!(data & 4)) }];
  if (/_door$/.test(name)) return [name, data & 8 ? { upper: 'true' } : { facing: ['east', 'south', 'west', 'north'][data & 3], open: String(!!(data & 4)) }];
  if (/trapdoor$/.test(name)) return [name === 'trapdoor' ? 'oak_trapdoor' : name, { facing: ['north', 'south', 'west', 'east'][data & 3], open: String(!!(data & 4)), half }];
  if (/^(torch|redstone_torch)$/.test(name)) { const f = [, 'east', 'west', 'south', 'north'][data]; return f ? [name === 'torch' ? 'wall_torch' : 'redstone_wall_torch', { facing: f }] : [name, {}]; }
  if (/^(ladder|chest|trapped_chest|ender_chest)$/.test(name)) return [name, { facing: ['north', 'north', 'north', 'south', 'west', 'east'][data] ?? 'north' }];
  if (/_pressure_plate$/.test(name)) return [name, {}];
  switch (name) {
    case 'stone': return [pickOf('stone granite polished_granite diorite polished_diorite andesite polished_andesite', data), {}];
    case 'dirt': return [pickOf('dirt coarse_dirt podzol', data), {}];
    case 'planks': return [`${wood}_planks`, {}];
    case 'sapling': return [`${wood}_sapling`, {}];
    case 'water': case 'lava': return [name, { level: String(data) }];
    case 'sand': return [data === 1 ? 'red_sand' : 'sand', {}];
    case 'log': return [`${LEGACY_WOOD[data & 3]}_${data >> 2 === 3 ? 'wood' : 'log'}`, axis];
    case 'log2': return [`${LEGACY_WOOD[4 + (data & 1)]}_${data >> 2 === 3 ? 'wood' : 'log'}`, axis];
    case 'leaves': return [`${LEGACY_WOOD[data & 3]}_leaves`, {}];
    case 'leaves2': return [`${LEGACY_WOOD[4 + (data & 1)]}_leaves`, {}];
    case 'bed': return ['red_bed', {}];
    case 'tallgrass': return [pickOf('dead_bush short_grass fern', data), {}];
    case 'wool': case 'stained_glass': case 'stained_terracotta': case 'stained_glass_pane': case 'carpet': return [`${COLORS[data]}_${name.replace('stained_terracotta', 'terracotta')}`, {}];
    case 'flower': return [pickOf('poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy', data), {}];
    case 'double_slab': return [pickOf('smooth_stone sandstone oak_planks cobblestone bricks stone_bricks nether_bricks quartz_block', data & 7), {}];
    case 'slab': return [`${pickOf(SLABS, data & 7)}_slab`, { type: half }];
    case 'double_wood_slab': return [`${wood}_planks`, {}];
    case 'wood_slab': return [`${wood}_slab`, { type: half }];
    case 'double_red_sandstone_slab': return ['red_sandstone', {}];
    case 'double_purpur_slab': return ['purpur_block', {}];
    case 'red_sandstone_slab': case 'purpur_slab': return [name, { type: half }];
    case 'snow': return ['snow', { layers: String((data & 7) + 1) }];
    case 'stone_bricks': return [pickOf('stone_bricks mossy_stone_bricks cracked_stone_bricks chiseled_stone_bricks', data), {}];
    case 'quartz_block': return [data === 1 ? 'chiseled_quartz_block' : data >= 2 ? 'quartz_pillar' : name, { axis: data === 3 ? 'x' : data === 4 ? 'z' : 'y' }];
    case 'purpur_pillar': case 'hay_block': case 'bone_block': return [name, axis];
    case 'prismarine': return [pickOf('prismarine prismarine_bricks dark_prismarine', data), {}];
    case 'cobblestone_wall': return [data === 1 ? 'mossy_cobblestone_wall' : name, {}];
    case 'double_plant': return [data & 8 ? 'tall_grass' : pickOf('sunflower lilac tall_grass large_fern rose_bush peony', data), data & 8 ? { upper: 'true' } : {}];
    case 'vine': return [name, { south: String(!!(data & 1)), west: String(!!(data & 2)), north: String(!!(data & 4)), east: String(!!(data & 8)) }];
    case 'end_rod': return [name, { facing: ['down', 'up', 'north', 'south', 'west', 'east'][data] ?? 'up' }];
    case 'nether_portal': return [name, { axis: data === 2 ? 'z' : 'x' }];
    default: return [name, {}];
  }
}
/** In alten Dateien steht nicht, womit Zäune, Scheiben und Mauern verbunden sind. */
export const connects = (name: string) => /(_fence|_pane|_wall|_bars)$/.test(name);

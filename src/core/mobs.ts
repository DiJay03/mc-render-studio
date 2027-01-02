import { blockPanels, itemPanels, type Item } from './gameItems';
import { animOf, tickOf, type Frame } from './mobAnims';
import { buildFx, type FxSheet } from './mobFx';
import { copyPart, findPart, follow, layerPanels, swing, type Layer, type Part, type State } from './mobModels';
import { restPose } from './mobRest';
import type { Nbt, NbtObject } from './nbt';
import type { Vec3 } from './nodes';
import { parseOrigin } from './packBlocks';
import type { PixelImage } from './pixels';
import { DYE, place, Pose, skull, skullKind, type Env, type Panel } from './shapes';
import { armorLayers, assetLayers, type Wear } from './wear';

/** Tiere, Monster, Dorfbewohner, Boote, Loren und alles andere mit einer eigenen Körperform. */
export interface Mob {
  kind: 'mob'; at: Vec3; id: string; yaw: number; pitch?: number; baby?: boolean; scale?: number;
  /** Was das Aussehen bestimmt, je nach Art: Farbe, Rasse, Beruf, sitzt, … */
  v?: Record<string, number | string>;
  wear?: Partial<Record<Wear | 'saddle' | 'coat', Item>>;
  /** Getragener oder geladener Block */
  block?: string; skin?: string;
}

/* ---------- Lesen ---------- */
const ALIAS: Record<string, string> = {
  pig_zombie: 'zombified_piglin', zombie_pigman: 'zombified_piglin', villager_golem: 'iron_golem', lava_slime: 'magma_cube', snow_man: 'snow_golem', snowman: 'snow_golem', mushroom_cow: 'mooshroom', ozelot: 'ocelot', entity_horse: 'horse', wither_boss: 'wither',
  evocation_illager: 'evoker', vindication_illager: 'vindicator', illusion_illager: 'illusioner', commandblock_minecart: 'command_block_minecart', minecart_rideable: 'minecart', minecart_chest: 'chest_minecart', minecart_furnace: 'furnace_minecart', minecart_t_n_t: 'tnt_minecart', minecart_hopper: 'hopper_minecart',
  minecart_spawner: 'spawner_minecart', minecart_mob_spawner: 'spawner_minecart', minecart_command_block: 'command_block_minecart', ender_crystal: 'end_crystal', primed_tnt: 'tnt', thrown_trident: 'trident',
};
const KNOWN = new Set(('allay armadillo axolotl bat bee blaze bogged breeze camel camel_husk cat cave_spider chicken cod copper_golem cow creaking creeper dolphin donkey drowned elder_guardian ender_dragon enderman endermite evoker fox frog frostbite ghast giant glow_squid goat guardian happy_ghast hoglin horse husk illusioner iron_golem llama magma_cube mannequin mooshroom mule nautilus ocelot panda parched parrot phantom pig piglin piglin_brute pillager polar_bear pufferfish rabbit ravager salmon sheep shulker silverfish skeleton skeleton_horse slime sniffer snow_golem spider squid stray strider sulfur_cube tadpole trader_llama tropical_fish turtle vex villager vindicator wandering_trader warden witch wither wither_skeleton wolf zoglin zombie zombie_horse zombie_nautilus zombie_villager zombified_piglin '
  + 'minecart chest_minecart furnace_minecart tnt_minecart hopper_minecart spawner_minecart command_block_minecart end_crystal tnt leash_knot arrow spectral_arrow trident cushion').split(' '));
const AXOLOTL = ['lucy', 'wild', 'gold', 'cyan', 'blue'], PARROT = ['red_blue', 'blue', 'green', 'yellow_blue', 'grey'], LLAMA = ['creamy', 'white', 'brown', 'gray'], HORSE = ['white', 'creamy', 'chestnut', 'brown', 'black', 'gray', 'darkbrown'], MARKS = ['', 'white', 'whitefield', 'whitedots', 'blackdots'];
const RABBIT: Record<number, string> = { 0: 'brown', 1: 'white', 2: 'black', 3: 'white_splotched', 4: 'gold', 5: 'salt', 99: 'caerbannog' }, CAT = ['tabby', 'black', 'red', 'siamese', 'british_shorthair', 'calico', 'persian', 'ragdoll', 'white', 'jellie', 'all_black'];
const JOBS = ['farmer', 'librarian', 'cleric', 'armorer', 'butcher', 'nitwit'];
const COLORS = Object.keys(DYE), FACES = ['down', 'up', 'north', 'south', 'west', 'east'];

export interface MobTools { num: (v: Nbt | undefined, or?: number) => number; str: (v: Nbt | undefined) => string; obj: (v: unknown) => NbtObject | undefined; list: (v: Nbt | undefined) => Nbt[]; item: (v: Nbt | undefined) => Item | undefined; state: (v: Nbt | undefined) => string | null; dye: (n: number) => string; skin: (v: Nbt | undefined) => string | undefined; slim: (v: Nbt | undefined) => boolean }
/** null = diese Art gibt es hier nicht. */
export function readMob(name: string, d: NbtObject, at: Vec3, { num, str, obj, list, item, state, dye, skin, slim }: MobTools): Mob | null {
  const plain = (v: Nbt | undefined) => str(v).replace(/^minecraft:/, ''), on = (v: Nbt | undefined) => num(v) !== 0, snake = /[A-Z]/.test(name) ? name.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/([A-Z])([A-Z])/g, '$1_$2').toLowerCase() : name;
  let id = ALIAS[snake] ?? snake;
  const v: NonNullable<Mob['v']> = {}, [yaw, pitch] = list(d.Rotation).map((n) => num(n)), boat = id.match(/^(?:(\w+?)_)??(chest_)?(boat|raft)$/);
  if (boat) { v.wood = boat[1] ?? (plain(d.Type) || 'oak'); if (boat[2]) v.chest = 1; id = 'boat'; }
  if (id === 'horse' && num(d.Type) > 0 && num(d.Type) < 5) id = ['', 'donkey', 'mule', 'zombie_horse', 'skeleton_horse'][num(d.Type)];
  if (id === 'skeleton' && on(d.SkeletonType)) id = num(d.SkeletonType) === 2 ? 'stray' : 'wither_skeleton';
  if (id === 'guardian' && on(d.Elder)) id = 'elder_guardian';
  if (id === 'zombie' && (on(d.IsVillager) || on(d.ZombieType))) id = num(d.ZombieType) === 6 ? 'husk' : 'zombie_villager';
  if (id === 'ocelot' && on(d.CatType)) { id = 'cat'; v.kind = ['', 'all_black', 'red', 'siamese'][num(d.CatType)] ?? 'tabby'; }
  if (id !== 'boat' && !KNOWN.has(id)) return null;
  const color = (n: Nbt | undefined, or: number) => (typeof n === 'string' && plain(n) ? plain(n) : dye(num(n, or))), pick = (n: Nbt | undefined, names: string[]) => (typeof n === 'string' && plain(n) ? plain(n) : names[num(n)] ?? names[0]);
  if (/^(cow|pig|chicken|frog|wolf|zombie_nautilus)$/.test(id) && plain(d.variant)) v.kind = plain(d.variant);
  if (on(d.Sitting)) v.sit = 1;
  if (on(d.Sleeping)) v.sleep = 1;
  switch (id) {
    case 'sheep': v.color = color(d.Color, 0); if (on(d.Sheared)) v.sheared = 1; break;
    case 'bogged': if (on(d.sheared)) v.sheared = 1; break;
    case 'wolf': if (d.Owner ?? d.OwnerUUID ?? d.Tame) { v.tame = 1; v.color = color(d.CollarColor, 14); } else if (on(d.AngerTime) || on(d.Angry) || num(d.anger_end_time) > 0) v.angry = 1; break;
    case 'cat': v.kind ??= plain(d.variant) || CAT[num(d.CatType)] || 'black'; if (d.Owner ?? d.OwnerUUID) { v.tame = 1; v.color = color(d.CollarColor, 14); } break;
    case 'axolotl': v.kind = pick(d.Variant, AXOLOTL); break;
    case 'parrot': v.kind = pick(d.Variant, PARROT); break;
    case 'llama': case 'trader_llama': v.kind = pick(d.Variant, LLAMA); if (on(d.ChestedHorse)) v.chest = 1; break;
    case 'donkey': case 'mule': if (on(d.ChestedHorse)) v.chest = 1; break;
    case 'horse': v.kind = HORSE[num(d.Variant) & 255] ?? 'white'; if (MARKS[(num(d.Variant) >> 8) & 255]) v.marks = MARKS[(num(d.Variant) >> 8) & 255]; break;
    case 'rabbit': v.kind = /Toast/.test(JSON.stringify(d.CustomName ?? '')) ? 'toast' : plain(d.RabbitType) || RABBIT[num(d.RabbitType)] || 'brown'; break;
    case 'fox': if (/snow/.test(str(d.Type))) v.kind = 'snow'; break;
    case 'mooshroom': if (str(d.Type) === 'brown') v.kind = 'brown'; break;
    case 'tropical_fish': v.code = num(d.Variant) | 0; break;
    case 'panda': { const main = str(d.MainGene) || 'normal'; v.kind = /^(brown|weak)$/.test(main) && main !== str(d.HiddenGene) ? 'normal' : main; break; }
    case 'villager': case 'zombie_villager': {
      const data = obj(d.VillagerData);
      v.job = plain(data?.profession) || (d.Profession !== undefined ? JOBS[num(d.Profession)] ?? 'none' : 'none'); v.level = num(data?.level, 1); v.kind = plain(data?.type) || 'plains';
      break;
    }
    case 'shulker': if (d.Color !== undefined && (typeof d.Color === 'string' || num(d.Color, 16) < 16)) v.color = color(d.Color, 16); v.peek = num(d.Peek) / 100; v.side = typeof d.AttachFace === 'string' ? d.AttachFace : FACES[num(d.AttachFace)] ?? 'down'; break;
    case 'slime': case 'magma_cube': case 'sulfur_cube': v.size = Math.min(127, Math.max(0, num(d.Size))) + 1; break;
    case 'phantom': v.size = Math.min(64, Math.max(0, num(d.size ?? d.Size))); break;
    case 'pufferfish': v.size = Math.min(2, Math.max(0, num(d.PuffState))); break;
    case 'salmon': if (str(d.type)) v.kind = str(d.type); break;
    case 'bee': if (on(d.HasNectar)) v.nectar = 1; if (on(d.HasStung)) v.stung = 1; if (on(d.AngerTime) || on(d.Anger)) v.angry = 1; break;
    case 'goat': if (d.HasLeftHorn !== undefined && !on(d.HasLeftHorn)) v.left = 0; if (d.HasRightHorn !== undefined && !on(d.HasRightHorn)) v.right = 0; break;
    case 'snow_golem': if (d.Pumpkin === undefined || on(d.Pumpkin)) v.pumpkin = 1; break;
    case 'iron_golem': v.health = num(d.Health, 100); break;
    case 'copper_golem': if (/exposed|weathered|oxidized/.test(str(d.weather_state))) v.kind = str(d.weather_state); break;
    case 'camel': case 'camel_husk': if (num(d.LastPoseTick) < 0) v.sit = 1; break;
    case 'armadillo': if (/scared|rolling/.test(str(d.state))) v.hide = 1; break;
    case 'bat': if (num(d.BatFlags) & 1) v.rest = 1; break;
    case 'turtle': if (on(d.has_egg ?? d.HasEgg)) v.egg = 1; break;
    case 'end_crystal': if (d.ShowBottom === undefined || on(d.ShowBottom)) v.base = 1; break;
    case 'cushion': v.color = color(d.color, 0); break;
    case 'mannequin': if (slim(d.profile)) v.slim = 1; break;
  }
  const out: Mob = { kind: 'mob', at, id, yaw: yaw || 0 }, size = [...list(d.attributes), ...list(d.Attributes)].map(obj).find((a) => /(^|[.:])scale$/.test(str(a?.id ?? a?.Name))), scale = num(size?.base ?? size?.Base, 1);
  if (pitch) out.pitch = pitch;
  if (num(d.Age) < 0 && !/^(item|boat)$/.test(id) || on(d.IsBaby)) out.baby = true;
  if (scale > 0 && scale <= 16 && scale !== 1) out.scale = scale;
  const block = id === 'enderman' ? state(d.carriedBlockState) : id === 'tnt' ? state(d.block_state) ?? 'tnt' : /minecart$/.test(id) ? (on(d.CustomDisplayTile) || d.DisplayState ? state(d.DisplayState) : null) : null;
  if (block) out.block = block;
  if (block && d.DisplayOffset !== undefined) v.offset = num(d.DisplayOffset);
  const face = id === 'mannequin' ? skin(d.profile) : undefined;
  if (face) out.skin = face;
  const eq = obj(d.equipment), hands = list(d.HandItems), armor = list(d.ArmorItems), all = list(d.Equipment), wear: Mob['wear'] = {};
  const carpet = list(d.Items).length ? undefined : d.DecorItem;
  for (const [k, n] of [['main', eq?.mainhand ?? hands[0] ?? all[0]], ['off', eq?.offhand ?? hands[1]], ['feet', eq?.feet ?? armor[0] ?? all[1]], ['legs', eq?.legs ?? armor[1] ?? all[2]], ['chest', eq?.chest ?? armor[2] ?? all[3]], ['head', eq?.head ?? armor[3] ?? all[4]], ['saddle', eq?.saddle ?? d.SaddleItem], ['coat', eq?.body ?? d.body_armor_item ?? d.ArmorItem ?? carpet]] as const) { const i = item(n); if (i) wear[k] = i; }
  if (on(d.Saddle)) wear.saddle ??= { id: 'saddle' };
  if (Object.keys(wear).length) out.wear = wear;
  if (Object.keys(v).length) out.v = v;
  return on(d.Invisible) ? null : out;
}

/* ---------- Zeichnen ---------- */
interface Coat { /** Form; die erste vorhandene zählt */ keys: string[]; tex: string[]; tint?: string; lit?: boolean; sheer?: boolean; hide?: RegExp; /** Deckkraft; 0 = nicht zu sehen */ power?: number }
interface Look { body: Coat; over: Coat[]; model: string[]; state: State; /** Größe, die ältere Versionen erst beim Zeichnen festlegen */ old?: number; scale?: number }
const CAMEL = (id: string) => id.replace(/(^|_)(\w)/g, (_, __, c: string) => c.toUpperCase());
/** Arten, die sich die Klasse eines Modells teilen */
const MODEL: Record<string, string> = { stray: 'Skeleton', parched: 'Skeleton', wither_skeleton: 'Skeleton', husk: 'Zombie', giant: 'GiantZombie', mooshroom: 'Cow', cave_spider: 'Spider', evoker: 'Illager', vindicator: 'Illager', pillager: 'Illager', illusioner: 'Illager', zoglin: 'Hoglin', mule: 'Donkey', skeleton_horse: 'Horse', zombie_horse: 'Horse', glow_squid: 'Squid', elder_guardian: 'Guardian', wandering_trader: 'Villager', trader_llama: 'Llama', wither: 'WitherBoss', camel_husk: 'Camel', mannequin: 'Player', zombie_nautilus: 'Nautilus', piglin_brute: 'Piglin' };
const OLD_SCALE: Record<string, number> = { ghast: 4.5, giant: 6, elder_guardian: 2.35, cave_spider: 0.7, wither_skeleton: 1.2, husk: 1.0625, polar_bear: 1.2, donkey: 0.87, mule: 0.92, cat: 0.8, horse: 1.1, witch: 0.9375, villager: 0.9375, wandering_trader: 0.9375, evoker: 0.9375, vindicator: 0.9375, pillager: 0.9375, illusioner: 0.9375 };
const OLD_TEX: Record<string, string> = { polar_bear: 'bear/polarbear', glow_squid: 'squid/glow_squid', turtle: 'turtle/big_sea_turtle', ender_dragon: 'enderdragon/dragon', elder_guardian: 'guardian_elder', cave_spider: 'spider/cave_spider', magma_cube: 'slime/magmacube' };
const first = (v: Record<string, number | string>, k: string) => String(v[k] ?? '');

async function variant(env: Env, id: string, kind: string, pick: (j: Record<string, unknown>) => unknown): Promise<{ tex: string[]; model: string }> {
  const [ns, name] = kind.includes(':') ? kind.split(':') : ['minecraft', kind], [j] = (await env.json(`${ns}/${id}_variant/${name}.json`)) as Record<string, unknown>[], tex = j && pick(j);
  return { tex: typeof tex === 'string' ? [tex.replace(/^minecraft:/, '')] : [], model: typeof j?.model === 'string' ? j.model : 'normal' };
}

async function lookOf(env: Env, t: Mob, f?: Frame): Promise<Look> {
  const look = await plainLook(env, t, f);
  return f ? { ...look, state: { ...look.state, ...f.state }, body: f.tex ? { ...look.body, tex: [f.tex, ...look.body.tex] } : look.body } : look;
}
async function plainLook(env: Env, t: Mob, f?: Frame): Promise<Look> {
  const { id, baby } = t, v = t.v ?? {}, own = `entity/${id}/${id}`, kid = (list: string[]) => list.flatMap((n) => (baby ? [`${n}_baby`, n] : [n])).map((n) => (n.startsWith('entity/') ? n : `entity/${n}`));
  const over: Coat[] = [], state: State = { ageInTicks: 1, ...(t.pitch && { xRot: Math.max(-90, Math.min(90, t.pitch)) }), ...(baby && { isBaby: 1 }) }, name = CAMEL(id), base = MODEL[id] ?? name;
  let keys = [baby ? `${id}_baby#main` : '', `${id}#main`], tex: string[] = [own, ...(OLD_TEX[id] ? [OLD_TEX[id]] : []), `entity/${id}`], model = baby ? [`Baby${base}Model`, `${base}Model`] : [`Adult${base}Model`, `${base}Model`], scale = 1, hide: RegExp | undefined, lit = false, sheer = false;
  const part = (p: string) => keys.filter(Boolean).map((k) => k.replace('#main', `#${p}`)), add = (p: string, files: string[], more: Partial<Coat> = {}) => over.push({ keys: p ? part(p) : keys.filter(Boolean), tex: kid(files), ...more }), kind = first(v, 'kind');
  const wool = (c: string) => DYE[c]?.[0] ?? '#ffffff', lines = t.wear?.saddle ? /reins|_line|_baby_leg/ : /saddle|bridle|reins|_line|_baby_leg/, bags = v.chest ? lines : new RegExp(`${lines.source}|chest`);
  if (v.sit) { state.isSitting = 1; state.sitAmount = 1; }
  if (v.sleep) state.isSleeping = 1;
  switch (id) {
    case 'cow': case 'pig': case 'chicken': case 'frog': case 'zombie_nautilus': {
      const k = await variant(env, id, kind || 'temperate', (j) => (baby ? j.baby_asset_id ?? j.asset_id : j.asset_id));
      tex = [...k.tex, ...tex, `${id}/${id}_temperate`, 'frog/temperate_frog'.replace('frog/', `${id}/`), `entity/nautilus/${id}`];
      if (k.model !== 'normal') { keys = [baby ? `${k.model}_${id}_baby#main` : '', `${k.model}_${id}#main`, ...keys].filter((n) => (!baby || /_baby#/.test(n) || n === `${id}#main`)); model = [...(baby ? [] : [`${CAMEL(k.model)}${base}Model`]), ...model]; if (id === 'zombie_nautilus') { keys = ['zombie_nautilus_coral#main', ...keys]; model = ['ZombieNautilusCoralModel']; } }
      break;
    }
    case 'wolf': {
      const mood = v.tame ? 'tame' : v.angry ? 'angry' : 'wild', k = await variant(env, id, kind || 'pale', (j) => ((baby ? j.baby_assets ?? j.assets : j.assets) as Record<string, unknown> | undefined)?.[mood] ?? j[`${mood}_texture`]);
      tex = [...k.tex, mood === 'wild' ? 'wolf/wolf' : `wolf/wolf_${mood}`];
      if (v.angry) state.isAngry = 1;
      state.tailAngle = v.tame ? 0.55 * Math.PI : v.angry ? 1.5393804 : 0.62831855;
      if (v.tame) add('', ['wolf/wolf_collar'], { tint: wool(first(v, 'color')) });
      break;
    }
    case 'cat': { const k = await variant(env, id, kind || 'black', (j) => (baby ? j.baby_asset_id ?? j.asset_id : j.asset_id)); tex = [...k.tex, `cat/cat_${kind}`, `cat/${kind}`]; if (v.tame) add('collar', ['cat/cat_collar'], { tint: wool(first(v, 'color')) }); break; }
    case 'ocelot': tex = ['cat/ocelot']; break;
    case 'sheep': {
      const c = first(v, 'color'), tint = c === 'white' ? '#e7e7e7' : shade(wool(c), 0.75);
      if (c !== 'white' || v.sheared) add('wool_undercoat', ['sheep/sheep_wool_undercoat'], { tint });
      if (!v.sheared) over.push({ keys: [...part('wool'), ...part('fur')], tex: kid(['sheep/sheep_wool', 'sheep/sheep_fur']), tint });
      break;
    }
    case 'mooshroom': tex = [`cow/mooshroom_${kind || 'red'}`, `cow/${kind || 'red'}_mooshroom`]; break;
    case 'horse': tex = [`horse/horse_${kind}`]; if (v.marks) add('', [`horse/horse_markings_${v.marks}`]); hide = lines; break;
    case 'donkey': case 'mule': tex = [`horse/${id}`]; state.hasChest = v.chest ?? 0; hide = bags; break;
    case 'skeleton_horse': case 'zombie_horse': tex = [`horse/horse_${id.slice(0, -6)}`]; hide = lines; break;
    case 'llama': case 'trader_llama': tex = [`llama/llama_${kind}`, `llama/${kind}`]; state.hasChest = v.chest ?? 0; if (!v.chest) hide = /chest/; break;
    case 'camel': case 'camel_husk': tex = [`camel/${id}`]; if (id === 'camel_husk') keys = ['camel_husk#main', 'camel#main']; hide = lines; if (v.sit) { state.sitPoseAnimationState = 'start'; state.ageInTicks = 1000; } break;
    case 'axolotl': tex = [`axolotl/axolotl_${kind}`]; state.onGroundFactor = 1; break;
    case 'parrot': tex = [`parrot/parrot_${kind}`]; state.pose = v.sit ? '@SITTING' : '@STANDING'; break;
    case 'rabbit': tex = [`rabbit/rabbit_${kind}`, `rabbit/${kind}`]; break;
    case 'fox': { const s = v.sleep ? '_sleep' : ''; tex = kind === 'snow' ? [`fox/fox_snow${s}`, `fox/snow_fox${s}`] : [`fox/fox${s}`]; break; }
    case 'panda': tex = [...(baby && kind !== 'normal' ? [`panda/${kind}_panda_baby`] : []), kind === 'normal' ? 'panda/panda' : `panda/panda_${kind}`]; break;
    case 'bee': tex = [`bee/bee${v.angry ? '_angry' : ''}${v.nectar ? '_nectar' : ''}`]; state.hasStinger = v.stung ? 0 : 1; break;
    case 'goat': state.hasLeftHorn = v.left ?? 1; state.hasRightHorn = v.right ?? 1; if (v.left === 0) hide = /left_horn/; if (v.right === 0) hide = v.left === 0 ? /_horn/ : /right_horn/; break;
    case 'turtle': state.isOnLand = 1; state.hasEgg = v.egg ?? 0; if (!v.egg) hide = /egg/; break;
    case 'bat': state[v.rest ? 'restAnimationState' : 'flyAnimationState'] = 'start'; if (v.rest) state.isResting = 1; break;
    case 'armadillo': if (v.hide) state.isHidingInShell = 1; break;
    case 'sniffer': tex = baby ? ['sniffer/snifflet', 'sniffer/sniffer'] : ['sniffer/sniffer']; break;
    case 'squid': case 'glow_squid': tex = [`squid/${id}`]; break;
    case 'polar_bear': tex = ['bear/polarbear']; break;
    case 'cod': case 'salmon': tex = [`fish/${id}`]; if (kind === 'small' || kind === 'large') keys = [`salmon_${kind}#main`, 'salmon#main']; break;
    case 'pufferfish': { const s = ['small', 'medium', 'big'][Number(v.size ?? 0)]; keys = [`pufferfish_${s}#main`]; model = [`Pufferfish${s === 'medium' ? 'Mid' : CAMEL(s)}Model`]; tex = ['fish/pufferfish']; break; }
    case 'tropical_fish': {
      const code = Number(v.code ?? 0), large = (code & 255) === 1, abc = large ? 'b' : 'a', size = large ? 'large' : 'small', c = (n: number) => wool(COLORS[(code >> n) & 255] ?? 'white');
      keys = [`tropical_fish_${size}#main`]; model = [`TropicalFish${CAMEL(size)}Model`]; tex = [`fish/tropical_${abc}`];
      add('pattern', [`fish/tropical_${abc}_pattern_${Math.min(5, (code >> 8) & 255) + 1}`], { tint: c(24) });
      return { body: { keys, tex: kid(tex), tint: c(16) }, over, model, state };
    }
    case 'slime': add('outer', ['slime/slime'], { sheer: true }); scale = Number(v.size ?? 1) * 0.999; break;
    case 'magma_cube': scale = Number(v.size ?? 1); tex = ['slime/magmacube', 'slime/magma_cube', ...tex]; break;
    case 'sulfur_cube': {
      const s = baby ? '_small' : ''; keys = [`sulfur_cube${s}#main`]; model = [`${baby ? 'Small' : ''}SulfurCubeModel`]; sheer = true;
      over.push({ keys: [`sulfur_cube${s}#inner`], tex: [`entity/sulfur_cube/sulfur_cube_inner${s}`] }); tex = [`sulfur_cube/sulfur_cube_outer${s}`];
      scale = 0.5 * Number(v.size ?? 1);
      return { body: { keys, tex: [`entity/${tex[0]}`], sheer }, over, model, state, scale };
    }
    case 'phantom': scale = 1 + 0.15 * Number(v.size ?? 0); add('', ['phantom/phantom_eyes', 'phantom_eyes'], { lit: true }); break;
    case 'spider': case 'cave_spider': tex = [`spider/${id}`]; add('', ['spider/spider_eyes', 'spider_eyes'], { lit: true }); break;
    case 'enderman': add('', ['enderman/enderman_eyes'], { lit: true }); break;
    case 'ender_dragon': tex = ['enderdragon/dragon']; add('', ['enderdragon/dragon_eyes'], { lit: true }); break;
    case 'wither': scale = 2; if (v.shield) add('armor', ['wither/wither_armor'], { lit: true, sheer: true }); break;
    case 'guardian': case 'elder_guardian': tex = id === 'guardian' ? ['guardian/guardian', 'guardian'] : ['guardian/guardian_elder', 'guardian_elder']; break;
    case 'warden': for (const [p, n, on] of [['bioluminescent', 'bioluminescent_layer', 1], ['pulsating_spots', 'pulsating_spots_1', 0], ['pulsating_spots', 'pulsating_spots_2', 0], ['heart', 'heart', 1]] as const) add(p, [`warden/warden_${n}`], { lit: true, power: f?.glow?.[n] ?? on }); break;
    case 'creaking': add('eyes', ['creaking/creaking_eyes'], { lit: true, power: f?.glow?.glow ?? Number(v.awake ?? 0) }); break;
    case 'creeper': if (v.charged) add('armor', ['creeper/creeper_armor'], { lit: true, sheer: true }); break;
    case 'strider': if (v.cold) tex = ['strider/strider_cold', own]; break;
    case 'evoker_fangs': tex = ['illager/evoker_fangs']; state.biteProgress = 0.25; break;
    case 'breeze': over.push({ keys: ['breeze#eyes'], tex: ['entity/breeze/breeze_eyes', 'entity/breeze/breeze'], lit: true }, { keys: ['breeze#wind'], tex: ['entity/breeze/breeze_wind'], sheer: true }); break;
    case 'blaze': lit = true; break;
    case 'shulker': tex = [v.color ? `shulker/shulker_${v.color}` : 'shulker/shulker']; state.peekAmount = v.peek ?? 0; break;
    case 'iron_golem': { const h = Number(v.health ?? 100) / 100; if (h < 0.75) add('', [`iron_golem/iron_golem_crackiness_${h < 0.25 ? 'high' : h < 0.5 ? 'medium' : 'low'}`]); break; }
    case 'copper_golem': tex = kind ? [`copper_golem/copper_golem_${kind}`, `copper_golem/${kind}_copper_golem`] : ['copper_golem/copper_golem']; over.push({ keys: ['copper_golem#eyes', 'copper_golem#main'], tex: [`entity/copper_golem/copper_golem_eyes${kind && `_${kind}`}`, `entity/copper_golem/${kind && `${kind}_`}copper_golem_eyes`], lit: true }); break;
    case 'villager': case 'zombie_villager': {
      const job = first(v, 'job') || 'none', full = (tex: string) => /^(farmer|fisherman|fletcher|librarian|shepherd)$/.test(tex), worn = job !== 'none' && !baby, covered = worn && (full(job) || (job === 'butcher' && /^(desert|snow)$/.test(kind)));
      const bald = keys.filter(Boolean).map((k) => k.replace('#main', '_no_hat#main')), set = id === 'villager' ? 'villager' : 'zombie_villager';
      over.push({ keys: [...(covered ? bald : []), ...keys.filter(Boolean)], tex: [...(baby ? [`entity/${set}/baby/${kind}`] : []), `entity/${set}/type/${kind}`], ...(covered && { hide: /^(hat|hat_rim|headwear)$/ }) });
      if (worn) { add('', [`${set}/profession/${job}`]); if (job !== 'nitwit') add('', [`${set}/profession_level/${['stone', 'iron', 'gold', 'emerald', 'diamond'][Math.min(5, Math.max(1, Number(v.level ?? 1))) - 1]}`]); }
      break;
    }
    case 'zombie': case 'husk': tex = [`zombie/${id}`]; break;
    case 'giant': tex = ['zombie/zombie']; break;
    case 'drowned': case 'frostbite': tex = [`zombie/${id}`]; add('outer', [`zombie/${id}_outer_layer`]); break;
    case 'skeleton': case 'wither_skeleton': case 'parched': tex = [`skeleton/${id}`]; break;
    case 'stray': case 'bogged': tex = [`skeleton/${id}`]; if (v.sheared) state.isSheared = 1; add('outer', [`skeleton/${id}_overlay`]); break;
    case 'piglin': case 'piglin_brute': case 'zombified_piglin': tex = [`piglin/${id}`]; if (id === 'piglin_brute') state.isBrute = 1; if (id === 'zombified_piglin') model = baby ? ['BabyZombifiedPiglinModel'] : ['AdultZombifiedPiglinModel', 'ZombifiedPiglinModel']; break;
    case 'evoker': case 'vindicator': case 'illusioner': tex = [`illager/${id}`]; state.armPose = '@CROSSED'; break;
    case 'pillager': tex = ['illager/pillager']; state.armPose = t.wear?.main?.id.includes('crossbow') ? '@CROSSBOW_HOLD' : '@NEUTRAL'; break;
    case 'ravager': tex = ['illager/ravager']; break;
    case 'vex': tex = ['illager/vex']; break;
    case 'hoglin': case 'zoglin': tex = [`hoglin/${id}`, id]; break;
    case 'happy_ghast': tex = ['ghast/happy_ghast']; break;
    case 'mannequin': keys = [v.slim ? 'player_slim#main' : 'player#main']; tex = [`player/${v.slim ? 'slim' : 'wide'}/steve`]; scale = 0.9375; break;
    case 'boat': { const set = v.chest ? 'chest_boat' : 'boat'; keys = [`${set}/${v.wood}#main`, `${set}/oak#main`]; tex = [`${set}/${v.wood}`]; model = [/bamboo/.test(first(v, 'wood')) ? 'RaftModel' : 'BoatModel']; break; }
    case 'end_crystal': state.showsBottom = v.base ?? 0; if (!v.base) hide = /^base$/; break;
    case 'leash_knot': tex = ['lead_knot/lead_knot', 'lead_knot']; break;
    case 'arrow': case 'spectral_arrow': keys = ['arrow#main']; tex = id === 'arrow' ? ['projectiles/arrow'] : ['projectiles/arrow_spectral', 'projectiles/spectral_arrow']; model = ['ArrowModel']; break;
    case 'trident': tex = ['trident/trident', 'trident']; break;
    case 'cushion': tex = [`cushion/${v.color}_cushion`]; break;
  }
  if (f) { /* Die Animation bestimmt die Bewegung. */ } else if (v.walk) { state.walkAnimationSpeed = Number(v.walk); state.walkAnimationPos = Number(v.step ?? 0); }
  if (v.time && !f) state.ageInTicks = Number(v.time);
  if (/minecart$/.test(id)) { keys = [`${id}#main`, 'minecart#main']; tex = ['minecart/minecart', 'minecart']; model = ['MinecartModel']; }
  return { body: { keys: keys.filter(Boolean), tex: kid(tex), lit, sheer, hide }, over, model, state, scale, old: OLD_SCALE[id] };
}
const shade = (c: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
const hidden = (p: Part, names: RegExp): Part => ({ ...p, kids: Object.fromEntries(Object.entries(p.kids).filter(([k]) => !names.test(k)).map(([k, v]) => [k, hidden(v, names)])) });
const turn = (root: Part, names: RegExp, work: (p: Part, name: string) => void) => { for (const [k, v] of Object.entries(root.kids)) { if (names.test(k)) work(v, k); turn(v, names, work); } };

const ASSET: [RegExp, (m: RegExpMatchArray) => string][] = [[/^saddle$/, () => 'saddle'], [/^(\w+)_(harness|carpet)$/, (m) => m[0]], [/^wolf_armor$/, () => 'armadillo_scute'], [/^(\w+)_(horse|nautilus)_armor$/, (m) => ({ golden: 'gold' })[m[1]] ?? m[1]]];
const assetOf = (i: Item) => { if (i.asset) return i.asset; const id = i.id.replace(/^minecraft:/, ''); for (const [r, f] of ASSET) { const m = id.match(r); if (m) return f(m); } return null; };
const ARMOR = { head: ['helmet', /^head$/], chest: ['chestplate', /^(body|left_arm|right_arm)$/], legs: ['leggings', /^(body|left_leg|right_leg)$/], feet: ['boots', /^(left_leg|right_leg)$/] } as const;
const MINE: Record<string, [string, Record<string, string>, number]> = { chest_minecart: ['chest', { facing: 'north' }, 8], furnace_minecart: ['furnace', { facing: 'north', lit: 'false' }, 6], tnt_minecart: ['tnt', {}, 6], hopper_minecart: ['hopper', { facing: 'down', enabled: 'true' }, 1], spawner_minecart: ['spawner', {}, 6], command_block_minecart: ['command_block', { facing: 'north' }, 6] };
const ATTACH: Record<string, [number, number, number]> = { up: [180, 0, 0], south: [90, 0, 180], north: [90, 0, 0], east: [90, 0, 90], west: [90, 0, -90] };

/** Stellung eines Wesens: aufrecht stehend, in die gespeicherte Richtung gedreht. */
function stand(t: Mob, scale: number): Pose {
  const at = new Pose().move(...t.at).scale(t.scale ?? 1), flip = (p: Pose) => p.scale(-1, -1, 1);
  switch (t.id) {
    case 'shulker': { const a = ATTACH[String(t.v?.side)]; let p = at.y(-t.yaw); if (a) p = p.move(0, 0.5, 0).x(a[0]).y(a[1]).z(a[2]).move(0, -0.5, 0); return flip(p).move(0, -1.501, 0); }
    case 'squid': case 'glow_squid': return flip(at.move(0, t.baby ? 0.25 : 0.5, 0).y(180 - t.yaw).move(0, t.baby ? -0.6 : -1.2, 0)).move(0, -1.501, 0);
    case 'ender_dragon': return flip(at.y(-t.yaw).move(0, 0, 1)).move(0, -1.501, 0);
    case 'phantom': return flip(at.y(180 - t.yaw)).scale(scale).move(0, 1.3125, 0.1875).move(0, -1.501, 0);
    case 'sulfur_cube': return flip(at.y(180 - t.yaw)).scale(scale).move(0, -1.501, 0);
    case 'boat': return flip(at.move(0, 0.375, 0).y(180 - t.yaw)).y(90);
    case 'end_crystal': return at.scale(2).move(0, -0.5, 0);
    case 'leash_knot': return flip(at);
    case 'arrow': case 'spectral_arrow': return at.y(t.yaw - 90).z(t.pitch ?? 0);
    case 'trident': return at.y(t.yaw - 90).z((t.pitch ?? 0) + 90);
    case 'evoker_fangs': return flip(at.y(90 - t.yaw)).move(0, -1.501, 0);
    case 'cushion': return at.y(180 - t.yaw).z(180).move(0, -0.25, 0);
  }
  return /minecart$/.test(t.id) ? flip(at.move(0, 0.375, 0).y(180 - t.yaw)) : flip(at.y(180 - t.yaw)).scale(scale).move(0, -1.501, 0);
}

/** Eine Schicht des Körpers: Haut, Fell, Kleidung, leuchtende Augen … */
export interface Shape { name: string; layer: Layer; image: PixelImage; grow: number; only?: RegExp; lit?: boolean; sheer?: boolean }
/** Was an einem Körperteil hängt und keine eigene Form hat: Blöcke und Items. */
export interface Solid { name: string; part: string | null; panels: Panel[]; pose: Pose }
export interface MobPieces { root: Pose; body: Part; shapes: Shape[]; solids: Solid[]; /** Bewegung des ganzen Körpers */ warp?: Pose; fx?: FxSheet[] }
const NO_BODY: Part = { at: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], cubes: [], kids: {} };

export async function mobPanels(env: Env, t: Mob): Promise<Panel[]> {
  const pieces = await mobPieces(env, t);
  if (!pieces) return [];
  const all = [
    ...pieces.shapes.flatMap((s) => layerPanels(s.layer, s.image, pieces.root, s).map((q) => ({ ...q, ...(s.lit && { lit: true }), ...(s.sheer && { sheer: true }) }))),
    ...pieces.solids.flatMap((s) => place(s.panels, s.pose)),
  ];
  return pieces.warp ? place(all, pieces.warp) : all;
}
const washed = new WeakMap<PixelImage, Map<string, PixelImage>>();
/** Färbt ein Bild ein und behält das Ergebnis, denn beim Abspielen kommt es immer wieder vor. */
function wash(image: PixelImage, key: string, work: (data: Uint8ClampedArray, i: number, x: number, y: number) => void): PixelImage {
  const all = washed.get(image) ?? new Map<string, PixelImage>();
  washed.set(image, all);
  let out = all.get(key);
  if (!out) {
    out = { ...image, data: new Uint8ClampedArray(image.data) };
    for (let i = 0; i < out.data.length; i += 4) work(out.data, i, (i / 4) % image.width, Math.floor(i / 4 / image.width));
    all.set(key, out);
  }
  return out;
}
/** Treffer färben rot, Zünder blitzen weiß, der Drache zerfällt nach einer Vorlage. */
function effectOn(f: Frame, mask: PixelImage | null): (i: PixelImage) => PixelImage {
  const level = Math.round((f.flash ?? 0) * 15), white = (level / 15) * 0.75, gone = Math.round((f.fade ?? 0) * 40) / 40;
  return (image) => {
    let out = image;
    if (f.hurt) out = wash(out, 'hurt', (d, i) => { d[i] = d[i] * 0.7 + 76; d[i + 1] *= 0.7; d[i + 2] *= 0.7; });
    else if (level) out = wash(out, `flash${level}`, (d, i) => { for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - white) + 255 * white; });
    if (gone && mask) out = wash(out, `fade${gone}`, (d, i, x, y) => { if (mask.data[(Math.floor((y * mask.height) / image.height) * mask.width + Math.floor((x * mask.width) / image.width)) * 4 + 3] / 255 <= gone) d[i + 3] = 0; });
    return out;
  };
}
/** Standpunkt eines Wesens ohne seine Haltung; nach vorn zeigt −z. */
const ground = (t: Mob) => new Pose().move(...t.at).scale(t.scale ?? 1).y((/^(ender_dragon|shulker)$/.test(t.id) ? 0 : 180) - t.yaw);
/** Alle Teile eines Wesens, schon in seiner Haltung. null = diese Minecraft-Version hat es nicht. */
export async function mobPieces(env: Env, mob: Mob): Promise<MobPieces | null> {
  const anim = animOf(mob, !!env.mobs?.named), f = anim?.at(tickOf(mob, anim), mob);
  if (!anim || !f) return shapeOf(env, mob);
  // Wer läuft oder springt, sitzt, schläft und versteckt sich nicht.
  const rest: Mob['v'] = anim.plain ? {} : { sit: 0, sleep: 0, hide: 0 }, now: Mob = { ...mob, v: { ...mob.v, ...rest, ...f.v }, wear: { ...mob.wear, ...f.wear } }, pieces = await shapeOf(env, now, f);
  if (!pieces) return null;
  const change = effectOn(f, f.fade ? await env.face({ tex: 'entity/enderdragon/dragon_exploding' }) : null), at = ground(mob);
  if (f.hurt || f.flash || f.fade) for (const s of pieces.shapes) if (!s.lit || f.fade) s.image = change(s.image);
  if (f.flash) for (const s of pieces.solids) s.panels = s.panels.map((q) => ({ ...q, image: change(q.image) }));
  if (f.warp) pieces.warp = at.then(f.warp(new Pose())).then(new Pose(at.m.clone().invert()));
  if (anim.fx && mob.v?.fx !== 0) pieces.fx = await buildFx(anim.fx(tickOf(mob, anim), mob), at, mob.scale ?? 1, (tex) => (env.has(tex) ? env.face({ tex }) : Promise.resolve(null)));
  return pieces;
}
async function shapeOf(env: Env, t: Mob, f?: Frame): Promise<MobPieces | null> {
  const models = env.mobs, shapes: Shape[] = [], solids: Solid[] = [], solid = (name: string, part: string | null, panels: Panel[], pose: Pose) => { if (panels.length) solids.push({ name, part, panels, pose }); };
  if (t.id === 'tnt') { solid('block', null, await blockPanels(env, ...parseOrigin(t.block ?? 'tnt')), new Pose().move(...t.at).move(-0.5, 0, -0.5)); return { root: new Pose().move(...t.at), body: NO_BODY, shapes, solids }; }
  if (!models) return null;
  const look = await lookOf(env, t, f), find = async (keys: string[]): Promise<[string, Layer] | null> => { for (const k of keys) { const l = await models.layer(k); if (l) return [k, l]; } return null; };
  const face = async (tex: string[], tint?: string) => { const f = tex.find(env.has); return f ? env.face({ tex: f, ...(tint && { tint: tint as `#${string}` }) }) : null; };
  const main = await find(look.body.keys), skin = t.id === 'mannequin' && t.skin ? await env.skin(t.skin) : null;
  // Ein neueres Texturepack hat eigene Bilder für Jungtiere, zu denen ältere Versionen keine Form haben.
  const grown = !!main && t.baby && !/_baby#|_small#/.test(main[0]), aged = (tex: string[]) => (grown ? tex.filter((n) => !/_baby$/.test(n)) : tex), image = skin ?? (await face(aged(look.body.tex), look.body.tint));
  if (!main || !image) return null;
  const [key, layer] = main, model = look.model.find(models.hasModel), posed = model ? await models.pose(key, model, look.state) : null, body = posed ?? copyPart(layer.root);
  if (!posed) { restPose(t.id, body, t.v ?? {}, /_baby#/.test(key)); const go = f ? f.state?.walkAnimationSpeed : t.v?.walk; if (go) swing(body, Number(go), Number((f ? f.state?.walkAnimationPos : t.v?.step) ?? 0)); }
  // Das Spiel hebt die Arme, sobald ein Block darin liegt.
  if (t.id === 'enderman' && t.block) turn(body, /_arm$/, (p, n) => { p.rot = [-0.5, 0, n === 'right_arm' ? 0.05 : -0.05]; });
  const small = t.baby && !/_baby#|_small#/.test(key), fitted = models.named || layer.root.scale[0] !== 1 || layer.root.at[1] !== 0;
  // Ältere Versionen haben keine eigenen Jungtiere: halb so groß mit größerem Kopf.
  if (small) turn(body, /^(head|hat|head_parts)$/, (p) => { p.scale = p.scale.map((n) => n * 1.5); });
  const root = stand(t, (look.scale ?? 1) * (fitted ? 1 : look.old ?? 1) * (small ? 0.5 : 1));
  // Jungtiere mit eigener Form tragen nichts in der Größe der Alten.
  const ofAge = (keys: string[]) => (/_baby#/.test(key) ? keys.filter((k) => /_baby/.test(k)) : keys);
  const own = models.named || !look.body.hide ? body : hidden(body, look.body.hide);
  const dress = (l: Layer): Layer => ({ ...l, root: follow(l.root, layer.root, body) }), count = { n: 0 };
  const wear = (name: string, l: Layer, images: PixelImage[], { only, lit, sheer }: { only?: RegExp; lit?: boolean; sheer?: boolean } = {}) => { for (const [n, i] of images.entries()) shapes.push({ name: n ? `${name}${n}` : name, layer: l, image: i, grow: ++count.n * 0.015, only, lit, sheer }); };
  shapes.push({ name: 'skin', layer: { ...layer, root: own }, image, grow: 0, lit: look.body.lit, sheer: look.body.sheer });
  for (const c of look.over) {
    const power = Math.round((c.power ?? 1) * 16) / 16;
    if (!power) continue;
    const l = await find(ofAge(c.keys)), full = l && (await face(aged(c.tex), c.tint)), i = full && power < 1 ? wash(full, `power${power}`, (d, n) => { d[n + 3] *= power; }) : full;
    if (!l || !i) continue;
    const d = l[0] === key ? { ...l[1], root: own } : dress(l[1]);
    wear(c.lit ? 'glow' : l[0].split('#')[1], c.hide && l[0] === key ? { ...d, root: hidden(d.root, c.hide) } : d, [i], c);
  }
  // Sättel, Decken, Pferderüstung, Geschirre
  const { saddle, coat } = t.wear ?? {}, kin = t.id === 'trader_llama' ? 'llama' : t.id, plain = key.replace('#main', '');
  if (saddle) {
    const a = assetOf(saddle), l = await find([`${plain}#saddle`, `${kin}#saddle`, ...(/nautilus/.test(kin) ? ['nautilus#saddle'] : [])]), images = a ? await assetLayers(env, a, `${kin.replace('zombie_nautilus', 'nautilus')}_saddle`) : [], old = images.length ? null : await face([`entity/${kin}/${kin}_saddle`]);
    if (l) wear('saddle', { ...dress(l[1]), root: hidden(dress(l[1]).root, /_line$|^reins$/) }, images.length ? images : old ? [old] : []);
  }
  const decor = coat && assetOf(coat), set = /horse/.test(kin) ? 'horse' : /nautilus/.test(kin) ? 'nautilus' : kin;
  if ((decor || t.id === 'trader_llama') && /^(horse|llama|wolf|nautilus|happy_ghast)$/.test(set)) {
    const l = await find([...(t.baby ? [`${set}_baby#decor`, `${set}_baby_harness#main`] : []), ...(/^(zombie|skeleton)_horse$/.test(kin) ? ['undead_horse_armor#main'] : []), `${set}_armor#main`, `${set}#decor`, `${set}_harness#main`, `${set}#main`]);
    const images = await assetLayers(env, decor || `trader_llama${t.baby ? '_baby' : ''}`, `${set}_body`, coat?.color !== undefined ? `#${coat.color.toString(16).padStart(6, '0')}` : undefined);
    const old = images.length ? null : await face([`entity/horse/armor/horse_armor_${decor}`, `entity/llama/decor/${decor ? decor.replace('_carpet', '') : 'trader_llama'}`]);
    if (l) wear('coat', dress(l[1]), images.length ? images : old ? [old] : []);
  }
  const at = (name: string) => { const hit = findPart(body, name, root); return hit && !hit.part.hidden ? hit.pose : null; };
  for (const slot of ['feet', 'legs', 'chest', 'head'] as const) {
    const item = t.wear?.[slot], images = item && (await armorLayers(env, item, slot, t.baby)), [part, only] = ARMOR[slot];
    if (!item) continue;
    const now = await find([`${plain}#${part}`]), l = now ?? (await find([`${plain}#${slot === 'legs' ? 'inner' : 'outer'}_armor`]));
    if (images && l) wear(slot, dress(l[1]), images, now ? {} : { only });
    const head = slot === 'head' && !images && at('head');
    if (!head || !/^(zombie|husk|drowned|skeleton|stray|bogged|parched|wither_skeleton|piglin|piglin_brute|zombified_piglin|pillager|vindicator|evoker|illusioner|villager|zombie_villager|wandering_trader|mannequin|frostbite)$/.test(t.id)) continue;
    const k = skullKind(item.id.replace(/^minecraft:/, ''));
    if (k && !item.model) solid('hat', 'head', (await skull(env, k, item.skin)) ?? [], head.scale(1.1875));
    else solid('hat', 'head', await itemPanels(env, item, 'head'), head.move(0, -0.25, 0).y(180).scale(0.625, -0.625, -0.625));
  }
  for (const [item, name, side] of [[t.wear?.main, 'right_arm', 1], [t.wear?.off, 'left_arm', -1]] as const) {
    const arm = item && !/^(witch|villager|wandering_trader|fox|dolphin|panda)$/.test(t.id) && at(name);
    if (arm) solid('held', name, await itemPanels(env, item, side > 0 ? 'thirdperson_righthand' : 'thirdperson_lefthand'), arm.x(-90).y(180).move(side / 16, 0.125, -0.625));
  }
  const block = async (name: string, part: string | null, origin: string, p: Pose) => solid(name, part, await blockPanels(env, ...parseOrigin(origin)), p);
  if (t.id === 'mooshroom' && !t.baby) {
    const m = `${t.v?.kind ?? 'red'}_mushroom`, put = (p: Pose, on: string) => block('mushroom', on, m, p.scale(-1, -1, 1).move(-0.5, -0.5, -0.5)), back = root.move(0.2, -0.35, 0.5), head = at('head');
    await put(back.y(-48), 'body'); await put(back.y(42).move(0.1, 0, -0.6).y(-48), 'body'); if (head) await put(head.move(0, -0.7, -0.2).y(-78), 'head');
  }
  if (t.id === 'snow_golem' && t.v?.pumpkin) { const head = at('head'); if (head) await block('pumpkin', 'head', 'carved_pumpkin[facing=north]', head.move(0, -0.34375, 0).y(180).scale(0.625, -0.625, -0.625).move(-0.5, -0.5, -0.5)); }
  if (t.id === 'enderman' && t.block) await block('block', /* hängt am Körper, die Arme greifen nur darum */ 'body', t.block, root.move(0, 0.6875, -0.75).x(20).y(45).move(0.25, 0.1875, 0.25).scale(-0.5, -0.5, 0.5).y(90));
  if (f?.flower) { const arm = at('right_arm'); if (arm) await block('flower', 'right_arm', 'poppy', arm.move(-0.6875, 1.5625, -0.4375).scale(0.5).x(-90).move(-0.5, -0.5, -0.5)); }
  if (f?.beam) {
    // Zwei gekreuzte Bänder, deren Farbe mit dem Aufladen von Violett nach Gelb wandert
    const k = (Number(t.v?.charge) || 0) ** 2, hexed = `#${[64 + k * 191, 32 + k * 191, 128 - k * 64].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}` as const, image = await env.face({ tex: 'entity/guardian/guardian_beam', tint: hexed }), big = t.id === 'elder_guardian' ? 2.35 : 1, w = 0.2, l = f.beam, v0 = ((Number(f.state?.ageInTicks) || 0) * 0.05) % 1;
    if (image) solid('beam', null, [45, -45].flatMap((a) => place([{ image, lit: true, p: [-w, 0, 0, w, 0, 0, w, 0, -l, -w, 0, -l], uv: [0, v0, 0.5, v0, 0.5, v0 + l * 2.5, 0, v0 + l * 2.5] }], new Pose().z(a))), ground(t).move(0, 0.43 * big, -0.3 * big));
  }
  if (/minecart$/.test(t.id)) {
    const [name, props, lift] = MINE[t.id] ?? ['', {}, 6], origin = t.block ? parseOrigin(t.block) : name ? [name, props] as const : null;
    if (origin) solid('block', null, await blockPanels(env, ...origin), new Pose().move(...t.at).move(0, 0.375, 0).y(180 - t.yaw).scale(0.75).move(-0.5, (Number(t.v?.offset ?? lift) - 8) / 16, 0.5).y(90));
  }
  return { root, body, shapes, solids };
}

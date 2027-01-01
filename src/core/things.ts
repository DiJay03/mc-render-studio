import { itemPanels, blockPanels, hex, readMatrix, type Context, type Item } from './gameItems';
import { readText, textPanels, type Run } from './gameText';
import type { Nbt, NbtObject } from './nbt';
import type { Vec3 } from './nodes';
import { isOrigin, originOf, parseOrigin, type Props } from './packBlocks';
import { KEY_TEXTURES, paintTrim, paletteTextures, readPalette } from './trims';
import type { PixelImage } from './pixels';
import { both, box, DYE, place, Pose, signPose, skull, skullKind, specialBlock, YAW, type Env, type Extra, type Panel } from './shapes';

/** Zusatzdaten von Blöcken und Entities einer Map, vereinheitlicht aus allen Spielversionen. Orte zählen wie in Cells. */
interface SignSide { lines: Run[][]; color: string; glow?: boolean }
export type BlockThing = { kind: 'block'; at: Vec3; id: string; front?: SignSide; back?: SignSide; items?: (Item | null)[]; low?: boolean } & Extra;
type Stand = { head?: Vec3; body?: Vec3; leftArm?: Vec3; rightArm?: Vec3; leftLeg?: Vec3; rightLeg?: Vec3 };
export type Thing = BlockThing
  | { kind: 'frame'; at: Vec3; side: number; turn: number; item?: Item; map?: boolean; hidden?: boolean; glow?: boolean }
  | { kind: 'painting'; at: Vec3; side: number; art: string }
  | { kind: 'item'; at: Vec3; item: Item }
  | { kind: 'stand'; at: Vec3; yaw: number; small?: boolean; arms?: boolean; bare?: boolean; hidden?: boolean; pose: Stand; wear: Partial<Record<Wear, Item>> }
  | ({ kind: 'display'; at: Vec3; yaw: number; pitch: number; matrix: number[]; face: 'fixed' | 'vertical' | 'horizontal' | 'center' } & (
    { show: 'item'; item: Item; context: Context } | { show: 'block'; origin: string }
    | { show: 'text'; text: Run[]; limit: number; align: 'left' | 'center' | 'right'; background: number; shadow?: boolean }));
type Wear = 'head' | 'chest' | 'legs' | 'feet' | 'main' | 'off';
export const MAX_THINGS = 50000;

/* ---------- Lesen aus NBT ---------- */
const obj = (v: unknown): NbtObject | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v) ? (v as NbtObject) : undefined);
const list = (v: Nbt | undefined): Nbt[] => (Array.isArray(v) ? v : ArrayBuffer.isView(v) ? (Array.from(v as Int32Array) as Nbt[]) : []);
const num = (v: Nbt | undefined, or = 0) => { const n = typeof v === 'bigint' ? Number(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? n : or; };
const str = (v: Nbt | undefined) => (typeof v === 'string' ? v : '');
const on = (v: Nbt | undefined) => num(v) !== 0;
const bare = (v: Nbt | undefined) => str(v).replace(/^minecraft:/, '');
const three = (v: Nbt | undefined): Vec3 | undefined => { const l = list(v).map((n) => num(n, NaN)); return l.length === 3 && l.every(Number.isFinite) ? (l as Vec3) : undefined; };
const camel = (s: string) => s.replace(/(^|[_: ])(\w)/g, (_, __, c: string) => c.toUpperCase()).replace(/^Minecraft/, '');

const OLD_PATTERNS: Record<string, string> = {
  b: 'base', bl: 'square_bottom_left', br: 'square_bottom_right', tl: 'square_top_left', tr: 'square_top_right', bs: 'stripe_bottom', ts: 'stripe_top', ls: 'stripe_left', rs: 'stripe_right', cs: 'stripe_center', ms: 'stripe_middle', drs: 'stripe_downright', dls: 'stripe_downleft', ss: 'small_stripes', cr: 'cross', sc: 'straight_cross',
  bt: 'triangle_bottom', tt: 'triangle_top', bts: 'triangles_bottom', tts: 'triangles_top', ld: 'diagonal_left', rd: 'diagonal_up_right', lud: 'diagonal_up_left', rud: 'diagonal_right', mc: 'circle', mr: 'rhombus', vh: 'half_vertical', hh: 'half_horizontal', vhr: 'half_vertical_right', hhb: 'half_horizontal_bottom',
  bo: 'border', cbo: 'curly_border', gra: 'gradient', gru: 'gradient_up', bri: 'bricks', glb: 'globe', cre: 'creeper', sku: 'skull', flo: 'flower', moj: 'mojang', pig: 'piglin', flw: 'flow', gus: 'guster',
};
/** Farbnummern 0 = Weiß, im Format vor 1.13 umgekehrt. */
const DYE_ORDER = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
export const dyeAt = (n: number, old: boolean) => DYE_ORDER[old ? 15 - n : n] ?? 'white';
function patternsOf(v: Nbt | undefined, old: boolean): [string, string][] | undefined {
  const out = list(v).flatMap((p): [string, string][] => {
    const o = obj(p);
    if (!o) return [];
    if (o.Pattern !== undefined) return [[OLD_PATTERNS[str(o.Pattern)] ?? 'base', dyeAt(num(o.Color), old)]];
    // Eigene Muster können auch ausgeschrieben dastehen.
    const name = bare(o.pattern) || bare(obj(o.pattern)?.asset_id);
    return name ? [[name, str(o.color) || 'white']] : [];
  });
  return out.length ? out.slice(0, 16) : undefined;
}
/** Kennung des Skins aus den Daten eines Spielerkopfes: die Prüfsumme in der Adresse bei Mojang. */
function skinOf(v: Nbt | undefined): string | undefined {
  const o = obj(v), props = o?.properties ?? o?.Properties, old = list(obj(props)?.textures), now = list(props).find((p) => str(obj(p)?.name) === 'textures');
  const value = str(obj(old[0])?.Value ?? obj(old[0])?.value) || str(obj(now)?.value);
  if (!value) return undefined;
  try { return atob(value).match(/textures\.minecraft\.net\/texture\/([0-9a-f]{32,80})/i)?.[1].toLowerCase(); } catch { return undefined; }
}

/** Item-Stapel in den Formaten vor und nach 1.20.5. */
export function readItem(v: Nbt | undefined, old = false): Item | undefined {
  const o = obj(v), id = str(o?.id).toLowerCase();
  if (!o || !id || bare(id) === 'air') return undefined;
  const out: Item = { id }, c = obj(o.components), tag = obj(o.tag);
  if (c) {
    const get = (k: string) => c[`minecraft:${k}`] ?? c[k], custom = get('custom_model_data'), co = obj(custom), dye = get('dyed_color'), trim = obj(get('trim')), equip = obj(get('equippable'));
    if (get('item_model')) out.model = str(get('item_model'));
    if (co) out.custom = { floats: list(co.floats).map((n) => num(n)), flags: list(co.flags).map(on), strings: list(co.strings).map(str), colors: list(co.colors).map((n) => (Array.isArray(n) ? n.reduce((s: number, x) => s * 256 + Math.round(num(x) * 255), 0) : num(n))) };
    else if (custom !== undefined) out.custom = { floats: [num(custom)], flags: [], strings: [], colors: [] };
    const color = dye !== undefined ? num(obj(dye)?.rgb ?? dye, NaN) : num(obj(get('potion_contents'))?.custom_color ?? get('map_color'), NaN);
    if (Number.isFinite(color)) out.color = color;
    out.skin = skinOf(get('profile')); out.patterns = patternsOf(get('banner_patterns'), false); out.base = str(get('base_color')) || undefined;
    out.sherds = list(get('pot_decorations')).map(str); out.damage = num(get('damage')); out.asset = str(equip?.asset_id ?? equip?.model) || undefined;
    if (trim) out.trim = [bare(trim.material), bare(trim.pattern)];
    const state = obj(get('block_state'));
    if (state) out.state = Object.fromEntries(Object.entries(state).map(([k, x]) => [k, String(x)]));
  } else if (tag) {
    const block = obj(tag.BlockEntityTag), trim = obj(tag.Trim), color = num(obj(tag.display)?.color ?? tag.CustomPotionColor, NaN);
    if (tag.CustomModelData !== undefined) out.custom = { floats: [num(tag.CustomModelData)], flags: [], strings: [], colors: [] };
    if (Number.isFinite(color)) out.color = color;
    out.skin = skinOf(tag.SkullOwner); out.patterns = patternsOf(block?.Patterns, old); out.sherds = list(block?.sherds).map(str); out.damage = num(tag.Damage);
    if (block?.Base !== undefined) out.base = dyeAt(num(block.Base), old);
    if (trim) out.trim = [bare(trim.material), bare(trim.pattern)];
  }
  for (const k of Object.keys(out) as (keyof Item)[]) { const x = out[k]; if (x === undefined || x === 0 && k === 'damage' || Array.isArray(x) && !x.length) delete out[k]; }
  return out;
}

/** Bei welchen Blöcken die Zusatzdaten sichtbar sind */
const TELLING = /(sign|banner|_head|_skull|decorated_pot|_shelf|campfire)$/;
export function readBlockEntity(d: NbtObject, at: Vec3, origin: string, old = false): BlockThing | null {
  const [id] = parseOrigin(origin);
  if (!TELLING.test(id)) return null;
  const out: BlockThing = { kind: 'block', at, id };
  if (/sign$/.test(id)) {
    const side = (v: Nbt | undefined): SignSide | undefined => {
      const o = obj(v), lines = list(o?.messages).slice(0, 4).map(readText);
      return lines.some((l) => l.some((r) => r.t.trim() || r.k)) ? { lines, color: str(o!.color) || 'black', ...(on(o!.has_glowing_text) && { glow: true }) } : undefined;
    };
    const first = d.front_text ? side(d.front_text) : side({ messages: [d.Text1 ?? '', d.Text2 ?? '', d.Text3 ?? '', d.Text4 ?? ''], color: d.Color ?? 'black', has_glowing_text: d.GlowingText ?? 0 }), second = side(d.back_text);
    if (first) out.front = first;
    if (second) out.back = second;
    return first || second ? out : null;
  }
  if (/banner$/.test(id)) { const p = patternsOf(d.patterns ?? d.Patterns, old); return p ? { ...out, patterns: p } : null; }
  if (skullKind(id)) { const skin = skinOf(d.profile ?? d.SkullOwner ?? d.Owner); return skin ? { ...out, skin } : null; }
  if (id === 'decorated_pot') { const s = list(d.sherds).map(str); return s.length ? { ...out, sherds: s.slice(0, 4) } : null; }
  const items: (Item | null)[] = [];
  for (const i of list(d.Items)) { const o = obj(i), slot = num(o?.Slot ?? o?.slot), item = readItem(o, old); if (item && slot >= 0 && slot < 4) items[slot] = item; }
  return items.length ? { ...out, items: Array.from(items, (i) => i ?? null), ...(on(d.align_items_to_bottom) && { low: true }) } : null;
}

const ROT: [string, keyof Stand, Vec3][] = [['Head', 'head', [0, 0, 0]], ['Body', 'body', [0, 0, 0]], ['LeftArm', 'leftArm', [-10, 0, -10]], ['RightArm', 'rightArm', [-15, 0, 10]], ['LeftLeg', 'leftLeg', [-1, 0, -1]], ['RightLeg', 'rightLeg', [1, 0, 1]]];
const SIDES = ['down', 'up', 'north', 'south', 'west', 'east'];
/** Liest ein Entity. null = wird nicht gezeichnet; der Name steht dann im Hinweis nach dem Import. */
export function readEntity(d: NbtObject, at: Vec3, old = false): Thing | null {
  const id = bare(d.id ?? d.Id).replace(/^[A-Z]/, (c) => c), name = /[A-Z]/.test(id) ? id : camel(id), [yaw, pitch] = list(d.Rotation).map((n) => num(n));
  const item = (v: Nbt | undefined) => readItem(v, old);
  switch (name) {
    case 'ItemFrame': case 'GlowItemFrame': {
      const i = item(d.Item), side = num(d.Facing, 3), frame: Thing = { kind: 'frame', at, side: old ? [3, 4, 2, 5][side] ?? 3 : side, turn: num(d.ItemRotation) & 7 };
      if (i) { if (bare(i.id) === 'filled_map') frame.map = true; else frame.item = i; }
      if (on(d.Invisible)) frame.hidden = true;
      if (name === 'GlowItemFrame') frame.glow = true;
      return frame;
    }
    case 'Painting': return { kind: 'painting', at, side: num(d.facing ?? d.Facing) & 3, art: bare(d.variant) || bare(obj(d.variant)?.asset_id) || bare(d.Motive).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase() || 'kebab' };
    case 'Item': { const i = item(d.Item); return i ? { kind: 'item', at, item: i } : null; }
    case 'FallingBlock': { const o = stateOrigin(d.BlockState); return o ? { kind: 'display', show: 'block', at, yaw: 0, pitch: 0, matrix: new Pose().move(-0.5, 0, -0.5).m.toArray(), face: 'fixed', origin: o } : null; }
    case 'ArmorStand': {
      const pose = obj(d.Pose), eq = obj(d.equipment), hands = list(d.HandItems), armor = list(d.ArmorItems), all = list(d.Equipment), wear: Partial<Record<Wear, Item>> = {};
      const found: [Wear, Nbt | undefined][] = [['main', eq?.mainhand ?? hands[0] ?? all[0]], ['off', eq?.offhand ?? hands[1]], ['feet', eq?.feet ?? armor[0] ?? all[1]], ['legs', eq?.legs ?? armor[1] ?? all[2]], ['chest', eq?.chest ?? armor[2] ?? all[3]], ['head', eq?.head ?? armor[3] ?? all[4]]];
      for (const [k, v] of found) { const i = item(v); if (i) wear[k] = i; }
      const out: Thing = { kind: 'stand', at, yaw: yaw || 0, wear, pose: Object.fromEntries(ROT.map(([from, to, usual]) => [to, three(pose?.[from]) ?? usual])) };
      if (on(d.Small)) out.small = true;
      if (on(d.ShowArms)) out.arms = true;
      if (on(d.NoBasePlate)) out.bare = true;
      if (on(d.Invisible)) out.hidden = true;
      return out.hidden && !Object.keys(wear).length ? null : out;
    }
    case 'ItemDisplay': case 'BlockDisplay': case 'TextDisplay': {
      const face = str(d.billboard), base = { kind: 'display' as const, at, yaw: yaw || 0, pitch: pitch || 0, matrix: readMatrix(Array.isArray(d.transformation) ? d.transformation : plain(obj(d.transformation))).toArray(), face: (['vertical', 'horizontal', 'center'] as const).find((f) => f === face) ?? ('fixed' as const) };
      if (name === 'ItemDisplay') { const i = item(d.item); return i ? { ...base, show: 'item', item: i, context: (str(d.item_display) || 'none') as Context } : null; }
      if (name === 'BlockDisplay') { const o = stateOrigin(d.block_state); return o ? { ...base, show: 'block', origin: o } : null; }
      const text = readText(d.text), opacity = num(d.text_opacity, 255) & 255, align = str(d.alignment);
      if (!text.length || opacity < 26) return null;
      return { ...base, show: 'text', text, limit: num(d.line_width, 200), align: align === 'left' || align === 'right' ? align : 'center', background: on(d.default_background) ? 0x40000000 : num(d.background, 0x40000000) >>> 0, ...(on(d.shadow) && { shadow: true }) };
    }
    default: return null;
  }
}
/** Zahlenlisten als gewöhnliche Listen */
const plain = (o: NbtObject | undefined) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) || ArrayBuffer.isView(v) ? list(v).map((n) => num(n)) : obj(v) ? { angle: num(obj(v)!.angle), axis: list(obj(v)!.axis).map((n) => num(n)) } : v])) : {});
export function stateOrigin(v: Nbt | undefined): string | null {
  const o = obj(v), name = str(o?.Name), origin = name && originOf(name, Object.fromEntries(Object.entries(obj(o!.Properties) ?? {}).map(([k, x]) => [k, String(x)])));
  return origin && isOrigin(origin) && !/^(air|cave_air|void_air)(\[|$)/.test(origin) ? origin : null;
}
/** Alle Skins, die Köpfe, Items und Rüstungsständer brauchen */
export function skinsOf(things: Thing[]): string[] {
  const out = new Set<string>(), add = (i?: Item | null) => { if (i?.skin) out.add(i.skin); };
  for (const t of things) {
    if (t.kind === 'block') { if (t.skin) out.add(t.skin); t.items?.forEach(add); }
    if (t.kind === 'frame' || t.kind === 'item' || (t.kind === 'display' && t.show === 'item')) add(t.item);
    if (t.kind === 'stand') Object.values(t.wear).forEach(add);
  }
  return [...out].filter((s) => /^[0-9a-f]{32,80}$/.test(s));
}
/** Skins von Köpfen liegen unter ihrer Kennung bei den Bildern des Projekts. */
export const skinAsset = (skin: string) => `head-${skin}`;
/** Aus Projektdateien: Ort und Art müssen stimmen, alles andere wird beim Zeichnen geprüft. */
export function readThings(v: unknown): Thing[] {
  const kinds = ['block', 'frame', 'painting', 'item', 'stand', 'display'];
  return (Array.isArray(v) ? v : []).filter((t): t is Thing => typeof t === 'object' && t !== null && kinds.includes((t as Thing).kind) && Array.isArray((t as Thing).at) && (t as Thing).at.length === 3 && (t as Thing).at.every((n) => Number.isFinite(n) && Math.abs(n) < 2000)).slice(0, MAX_THINGS);
}

/* ---------- Zeichnen ---------- */
/** Flächen im Raum des Baus. `face` gesetzt: dreht sich zur Kamera, dann liegen sie um `at`. */
export interface Drawn { panels: Panel[]; at?: Vec3; face?: 'vertical' | 'horizontal' | 'center'; yaw?: number }

async function signText(env: Env, id: string, p: Props, side: SignSide, back: boolean): Promise<Panel[]> {
  const hanging = id.includes('hanging'), lineHeight = hanging ? 9 : 10, limit = hanging ? 60 : 90, dye = DYE[side.color]?.[1] ?? '#000000';
  const dark = hex([1, 3, 5].reduce((s, i) => s * 256 + Math.floor(parseInt(dye.slice(i, i + 2), 16) * 0.4), 0)), color = side.glow ? dye : dark;
  const at = signPose(id, p).y(back ? 180 : 0), base = hanging ? at.move(0, -0.32, 0.073).scale(0.0140625) : at.move(0, 1 / 3, 0.046666667).scale(0.010416667);
  const rows = await Promise.all(side.lines.map(async (l, i) => {
    const t = await textPanels(env, l, { limit, lineHeight, align: 'left', color, maxLines: 1, ...(side.glow && { outline: side.color === 'black' ? '#f0ebcc' : dark }) });
    return place(t.panels, base.move(-t.width / 2, 2 * lineHeight - i * lineHeight, 0));
  }));
  return rows.flat().map((q) => ({ ...q, lit: side.glow }));
}

/** Zusätze eines Blocks: selbst gezeichnete Modelle, Schrift, Muster, abgelegte Items. `drawn` = es gibt schon ein Modell aus den Dateien. */
export async function blockExtras(env: Env, origin: string, t: BlockThing | undefined, drawn: boolean): Promise<Panel[]> {
  const [id, p] = parseOrigin(origin), yaw = YAW[p.facing] ?? 0, out: Panel[] = drawn ? [] : (await specialBlock(env, id, p, t)) ?? [];
  if (t?.front) out.push(...(await signText(env, id, p, t.front, false)));
  if (t?.back) out.push(...(await signText(env, id, p, t.back, true)));
  for (const [i, item] of (t?.items ?? []).entries()) {
    if (!item) continue;
    if (/shelf$/.test(id)) {
      const list = await itemPanels(env, item, 'on_shelf'), ys = list.flatMap((q) => q.p.filter((_, k) => k % 3 === 1)), low = Math.min(...ys), high = Math.max(...ys);
      if (list.length) out.push(...place(list, new Pose().move(0.5, 0.5, 0.5).y(-yaw).move((i - 1) * 0.3125, t!.low ? -0.25 : 0, -0.25).scale(0.25).move(0, t!.low ? -low : -(low + high) / 2, 0)));
    } else out.push(...place(await itemPanels(env, item, 'fixed'), new Pose().move(0.5, 0.44921875, 0.5).y(-((i * 90 + yaw) % 360)).x(90).move(-0.3125, -0.3125, 0).scale(0.375)));
  }
  return out;
}

/** Breite und Höhe der Gemälde des Spiels in Blöcken. */
const ART: [string, string][] = [['1x1', 'alban aztec aztec2 bomb kebab meditative plant wasteland'], ['2x1', 'courbet pool sea creebet sunset'], ['1x2', 'graham wanderer prairie_ride'], ['2x2', 'bust match skull_and_roses stage void wither baroque humble earth fire water wind'], ['4x2', 'fighters changing finding lowmist passage'],
  ['3x3', 'bouquet cavebird cotan endboss fern owlemons sunflowers tides dennis'], ['4x3', 'donkey_kong skeleton'], ['3x4', 'backyard pond'], ['4x4', 'burning_skull pigscene pointer orb unpacked']];

const MADE_OF: Record<string, string> = { golden: 'gold', turtle: 'turtle_scute' };
const SLOT_FILE: Record<string, [string, string]> = { head: ['humanoid', 'layer_1'], chest: ['humanoid', 'layer_1'], legs: ['humanoid_leggings', 'layer_2'], feet: ['humanoid', 'layer_1'] };
/** Bilder einer getragenen Rüstung, null = das Item ist keine. */
async function armorLayers(env: Env, item: Item, slot: 'head' | 'chest' | 'legs' | 'feet'): Promise<PixelImage[] | null> {
  const made = item.id.replace(/^.*:/, '').match(/^(\w+?)_(helmet|chestplate|leggings|boots)$/)?.[1];
  if (!item.asset && !made) return null;
  const asset = item.asset ?? MADE_OF[made!] ?? made!, i = asset.indexOf(':'), ns = i < 0 ? 'minecraft' : asset.slice(0, i), name = asset.slice(i + 1), [folder, old] = SLOT_FILE[slot], dye = item.color !== undefined ? hex(item.color) : undefined, out: PixelImage[] = [];
  const spaced = (s: string, path: string) => { const k = s.indexOf(':'), n = k < 0 ? 'minecraft' : s.slice(0, k); return `${n === 'minecraft' ? '' : `${n}:`}${path}${s.slice(k + 1)}`; };
  const [info] = [...(await env.json(`${ns}/equipment/${name}.json`)), ...(await env.json(`${ns}/models/equipment/${name}.json`))] as { layers?: Record<string, { texture?: string; dyeable?: { color_when_undyed?: number } }[]> }[];
  const layers = info?.layers?.[folder];
  for (const l of Array.isArray(layers) ? layers : []) {
    const plain = l.dyeable?.color_when_undyed;
    if (l.dyeable && !dye && plain === undefined) continue;
    const image = await env.face({ tex: spaced(String(l.texture), `entity/equipment/${folder}/`), ...(l.dyeable && { tint: dye ?? hex(plain!) }) });
    if (image) out.push(image);
  }
  if (!out.length) {
    const file = made === 'turtle' ? 'turtle' : name, leather = name === 'leather';
    for (const [tex, tint] of [[`models/armor/${file}_${old}`, leather ? dye ?? ('#a06540' as const) : undefined], ...(leather ? [[`models/armor/${file}_${old}_overlay`, undefined] as const] : [])] as const) { const image = env.has(tex) ? await env.face({ tex, ...(tint && { tint }) }) : null; if (image) out.push(image); }
  }
  if (item.trim && out.length) {
    const [stuff, pattern] = item.trim, find = async (names: string[]) => { const t = names.find(env.has); return t ? env.face({ tex: t }) : null; }, same = stuff === name;
    const [mask, keys, colors] = await Promise.all([find([`trims/entity/${folder}/${pattern}`, `trims/models/armor/${pattern}${slot === 'legs' ? '_leggings' : ''}`]), find(KEY_TEXTURES), find([...(same ? paletteTextures(`${stuff}_darker`) : []), ...paletteTextures(stuff)])]);
    if (mask && keys && colors) out.push(paintTrim(mask, readPalette(keys), readPalette(colors)));
  }
  return out.length ? out : null;
}

async function standPanels(env: Env, t: Extract<Thing, { kind: 'stand' }>): Promise<Panel[]> {
  const root = new Pose().move(...t.at).y(180 - t.yaw).scale(-1, -1, 1).move(0, -1.501, 0), out: Panel[] = [];
  // Kleine Ständer haben einen halb so großen Körper und einen etwas größeren Kopf.
  const headRoot = t.small ? root.scale(0.75).move(0, 1, 0) : root, bodyRoot = t.small ? root.scale(0.5).move(0, 1.5, 0) : root, turn = (r: Vec3 | undefined): Vec3 => r ?? [0, 0, 0];
  const head = headRoot.joint(0, 1, 0, ...turn(t.pose.head)), body = bodyRoot.joint(0, 0, 0, ...turn(t.pose.body)), armR = bodyRoot.joint(-5, 2, 0, ...turn(t.pose.rightArm)), armL = bodyRoot.joint(5, 2, 0, ...turn(t.pose.leftArm));
  const leg = (left: boolean, y: number) => bodyRoot.joint(left ? 1.9 : -1.9, y, 0, ...turn(left ? t.pose.leftLeg : t.pose.rightLeg));
  const wood = t.hidden ? null : await env.face({ tex: ['entity/armorstand/armorstand', 'entity/armorstand/wood'].find(env.has) ?? '' });
  if (wood) {
    const add = (at: [number, number], size: number[], pose: Pose, mirror = false) => out.push(...place(box(wood, at, size, { mirror }), pose));
    add([0, 0], [-1, -7, -1, 2, 7, 2], head); add([0, 26], [-6, 0, -1.5, 12, 3, 3], body); add([16, 0], [-3, 3, -1, 2, 7, 2], body); add([48, 16], [1, 3, -1, 2, 7, 2], body); add([0, 48], [-4, 10, -1, 8, 2, 2], body);
    add([8, 0], [-1, 0, -1, 2, 11, 2], leg(false, 12)); add([40, 16], [-1, 0, -1, 2, 11, 2], leg(true, 12), true);
    if (t.arms) { add([24, 0], [-2, -2, -1, 2, 12, 2], armR); add([32, 16], [0, -2, -1, 2, 12, 2], armL, true); }
    if (!t.bare) add([0, 32], [-6, 11, -6, 12, 1, 12], bodyRoot.joint(0, 12, 0, 0, -t.yaw));
  }
  if (/(^|:)elytra$/.test(t.wear.chest?.id ?? '')) {
    const image = await env.face({ tex: ['entity/equipment/wings/elytra', 'entity/elytra'].find(env.has) ?? '' });
    for (const s of [1, -1]) if (image) out.push(...place(box(image, [22, 0], [s > 0 ? -10 : 0, 0, 0, 10, 20, 2], { grow: 1, mirror: s < 0, tex: [64, 32] }), bodyRoot.move(0, 0, 0.125).joint(5 * s, 0, 0, 15, 0, -15 * s)));
  }
  for (const slot of ['feet', 'legs', 'chest', 'head'] as const) {
    const item = t.wear[slot], layers = item && (await armorLayers(env, item, slot));
    (layers || []).forEach((image, n) => {
      const g = (slot === 'legs' ? 0.5 : 1) + n * 0.01, add = (at: [number, number], size: number[], pose: Pose, grow = g, mirror = false) => out.push(...place(both(box(image, at, size, { grow, mirror, tex: [64, image.height * 2 > image.width ? 64 : 32] })), pose));
      if (slot === 'head') { add([0, 0], [-4, -8, -4, 8, 8, 8], head); add([32, 0], [-4, -8, -4, 8, 8, 8], head, g + 0.5); }
      if (slot === 'chest' || slot === 'legs') add([16, 16], [-4, 0, -2, 8, 12, 4], body);
      if (slot === 'chest') { add([40, 16], [-3, -2, -2, 4, 12, 4], armR); add([40, 16], [-1, -2, -2, 4, 12, 4], armL, g, true); }
      if (slot === 'legs' || slot === 'feet') { add([0, 16], [-2, 0, -2, 4, 12, 4], leg(false, 11), g - 0.1); add([0, 16], [-2, 0, -2, 4, 12, 4], leg(true, 11), g - 0.1, true); }
    });
    if (slot === 'head' && item && !layers) {
      const kind = skullKind(item.id.replace(/^minecraft:/, ''));
      if (kind && !item.model) out.push(...place((await skull(env, kind, item.skin)) ?? [], head.scale(1.1875)));
      else out.push(...place(await itemPanels(env, item, 'head'), head.move(0, -0.25, 0).y(180).scale(0.625, -0.625, -0.625)));
    }
  }
  for (const [item, arm, side] of [[t.wear.main, armR, 1], [t.wear.off, armL, -1]] as const) if (item) out.push(...place(await itemPanels(env, item, side > 0 ? 'thirdperson_righthand' : 'thirdperson_lefthand'), arm.x(-90).y(180).move(side / 16, 0.125, -0.625)));
  return out;
}

/** Zeichnet ein Entity. Blöcke gehören zu `blockExtras`. */
export async function drawThing(env: Env, t: Exclude<Thing, BlockThing>): Promise<Drawn> {
  const at = new Pose().move(...t.at);
  switch (t.kind) {
    case 'frame': {
      const side = SIDES[t.side] ?? 'south', flat = side in YAW, cell = t.at.map(Math.floor) as Vec3;
      // Rahmen hängen fest an ihrem Block; der gespeicherte Ort ist nur ungefähr.
      const pose = new Pose().move(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5).x(flat ? 0 : side === 'up' ? -90 : 90).y(180 - (flat ? YAW[side] : 0)), out: Panel[] = [];
      if (!t.hidden) out.push(...place(await blockPanels(env, `minecraft:${t.glow ? 'glow_' : ''}item_frame`, { map: String(!!t.map) }), pose.move(-0.5, -0.5, -0.5)));
      const inner = pose.move(0, 0, t.hidden ? 0.5 : 0.4375);
      if (t.map) { const image = await env.face({ tex: 'map/map_background' }); if (image) out.push({ image, p: place([{ image, p: [0.5, -0.5, -0.008, -0.5, -0.5, -0.008, -0.5, 0.5, -0.008, 0.5, 0.5, -0.008], uv: [0, 1, 1, 1, 1, 0, 0, 0] }], inner.z((t.turn % 4) * 90))[0].p, uv: [0, 1, 1, 1, 1, 0, 0, 0] }); }
      if (t.item) out.push(...place(await itemPanels(env, t.item, 'fixed'), inner.z(t.turn * 45).scale(0.5)).map((q) => ({ ...q, lit: q.lit || t.glow })));
      return { panels: out };
    }
    case 'painting': {
      const image = await env.face({ tex: `painting/${t.art}` }), back = await env.face({ tex: 'painting/back' });
      if (!image || !back) return { panels: [] };
      const [w, h] = ART.find(([, names]) => names.split(' ').includes(t.art))?.[0].split('x').map(Number) ?? [Math.max(1, image.width >> 4), Math.max(1, image.height >> 4)], x = w / 2, y = h / 2, z = 1 / 32;
      const edge = box(back, [0, 0], [-x * 16, -y * 16, -0.5, w * 16, h * 16, 1], { skip: 'n' }).map((q) => ({ ...q, uv: [1, 1 / 16, 0, 1 / 16, 0, 0, 1, 0] }));
      return { panels: place([{ image, p: [x, -y, -z, -x, -y, -z, -x, y, -z, x, y, -z], uv: [0, 1, 1, 1, 1, 0, 0, 0] }, ...edge], at.y(180 - t.side * 90)) };
    }
    case 'item': {
      const list = await itemPanels(env, t.item, 'ground'), low = Math.min(...list.flatMap((q) => q.p.filter((_, i) => i % 3 === 1)));
      return { panels: list.length ? place(list, at.move(0, 0.1625 - low, 0).y(((t.at[0] * 37 + t.at[2] * 59) % 1) * 360)) : [] };
    }
    case 'stand': return { panels: await standPanels(env, t) };
    case 'display': {
      const shape = new Pose(); shape.m.fromArray(t.matrix);
      let panels: Panel[];
      if (t.show === 'item') panels = place(await itemPanels(env, t.item, t.context), shape.y(180));
      else if (t.show === 'block') panels = place(await blockPanels(env, ...parseOrigin(t.origin)), shape);
      else {
        const text = await textPanels(env, t.text, { limit: t.limit, lineHeight: 10, align: t.align, color: '#ffffff', shadow: t.shadow, background: t.background });
        panels = place(text.panels, shape.scale(0.025).move(1 - text.width / 2, text.height, 0));
      }
      if (t.face !== 'fixed') return { panels: t.face === 'vertical' ? place(panels, new Pose().x(t.pitch)) : panels, at: t.at, face: t.face, yaw: t.yaw };
      return { panels: place(panels, at.y(-t.yaw).x(t.pitch)) };
    }
  }
}

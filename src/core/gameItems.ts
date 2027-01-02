import { Matrix4, Quaternion, Vector3 } from 'three';
import { gameTint, type Props, type Tint } from './packBlocks';
import type { PixelImage } from './pixels';
import { DYE_NAMES, ITEM_POSE, place, Pose, skullKind, specialBlock, specialItem, type Env, type Extra, type Panel } from './shapes';

/** Ein Item mit allem, was sein Aussehen bestimmt. Vereinheitlicht aus den Formaten aller Spielversionen. */
export interface Item extends Extra {
  id: string;
  /** Component „item_model“ */
  model?: string;
  /** Component „custom_model_data“; früher nur eine Zahl */
  custom?: { floats: number[]; flags: boolean[]; strings: string[]; colors: number[] };
  color?: number; base?: string; trim?: [material: string, pattern: string];
  /** Aussehen als getragene Rüstung */
  asset?: string; damage?: number; state?: Props;
  /** Seit so vielen Ticks benutzt: Bogen und Armbrust werden gespannt */
  use?: number; loaded?: boolean;
}
export type Context = 'none' | 'fixed' | 'ground' | 'gui' | 'head' | 'on_shelf' | 'thirdperson_righthand' | 'thirdperson_lefthand' | 'firstperson_righthand' | 'firstperson_lefthand';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const bare = (v: unknown) => str(v).replace(/^minecraft:/, '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const vec = (v: unknown, or: number): [number, number, number] => [0, 1, 2].map((i) => { const n = Number(list(v)[i]); return Number.isFinite(n) ? n : or; }) as [number, number, number];
export const hex = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}` as const;
const split = (id: string): [string, string] => { const i = id.indexOf(':'); return i < 0 ? ['minecraft', id] : [id.slice(0, i), id.slice(i + 1)]; };

/** Umformung als 16 Zahlen (zeilenweise) oder zerlegt in Ort, Drehungen und Größe. */
export function readMatrix(v: unknown): Matrix4 {
  const all = list(v).map(Number);
  if (all.length === 16 && all.every(Number.isFinite)) return new Matrix4().set(...(all as Parameters<Matrix4['set']>));
  const o = isObj(v) ? v : {};
  const turn = (r: unknown) => {
    if (isObj(r)) return new Quaternion().setFromAxisAngle(new Vector3(...vec(r.axis, 0)).normalize(), Number(r.angle) || 0);
    const q = list(r).map(Number);
    return q.length === 4 && q.every(Number.isFinite) && Math.hypot(...q) > 1e-6 ? new Quaternion(...(q as [number, number, number, number])).normalize() : new Quaternion();
  };
  return new Pose().move(...vec(o.translation, 0)).quat(turn(o.left_rotation)).scale(...vec(o.scale, 1)).quat(turn(o.right_rotation)).m;
}

const DEFAULT_CUSTOM: NonNullable<Item['custom']> = { floats: [], flags: [], strings: [], colors: [] };
function yes(o: Json, item: Item): boolean {
  const index = Number(o.index) || 0;
  switch (bare(o.property)) {
    case 'custom_model_data': return (item.custom ?? DEFAULT_CUSTOM).flags[index] === true;
    case 'using_item': return item.use !== undefined;
    case 'damaged': return (item.damage ?? 0) > 0;
    case 'has_component': return { dyed_color: item.color !== undefined, trim: !!item.trim, custom_model_data: !!item.custom, damage: !!item.damage, banner_patterns: !!item.patterns?.length, profile: !!item.skin }[bare(o.component)] ?? false;
    default: return false;
  }
}
function chosen(o: Json, item: Item, context: Context): unknown {
  const index = Number(o.index) || 0;
  const have = { custom_model_data: (item.custom ?? DEFAULT_CUSTOM).strings[index], display_context: context, trim_material: item.trim?.[0], block_state: item.state?.[str(o.block_state_property)], main_hand: 'right', charge_type: item.loaded ? 'arrow' : 'none' }[bare(o.property)];
  const hit = have !== undefined && list(o.cases).find((c) => isObj(c) && (Array.isArray(c.when) ? c.when : [c.when]).some((w) => bare(String(w)) === have.replace(/^minecraft:/, '')));
  return hit ? (hit as Json).model : o.fallback;
}
function ranged(o: Json, item: Item): unknown {
  const index = Number(o.index) || 0, value = ({ custom_model_data: (item.custom ?? DEFAULT_CUSTOM).floats[index] ?? 0, damage: item.damage ?? 0, count: 1, use_duration: item.use ?? 0, 'crossbow/pull': (item.use ?? 0) / 25 }[bare(o.property)] ?? 0) * (Number.isFinite(o.scale) ? Number(o.scale) : 1);
  let best: unknown = o.fallback, at = -Infinity;
  for (const e of list(o.entries)) if (isObj(e) && Number(e.threshold) <= value && Number(e.threshold) >= at) { at = Number(e.threshold); best = e.model; }
  return best;
}
function tintOf(t: unknown, item: Item): Tint | undefined {
  if (!isObj(t)) return undefined;
  const fixed = (v: unknown): Tint | undefined => (Array.isArray(v) ? hex(v.reduce((s: number, x) => s * 256 + Math.round(Number(x) * 255), 0)) : Number.isFinite(v) ? hex(Number(v)) : undefined);
  switch (bare(t.type)) {
    case 'constant': return fixed(t.value);
    case 'dye': case 'potion': case 'map_color': case 'firework': return item.color !== undefined ? hex(item.color) : fixed(t.default);
    case 'custom_model_data': { const c = (item.custom ?? DEFAULT_CUSTOM).colors[Number(t.index) || 0]; return c !== undefined ? hex(c) : fixed(t.default); }
    case 'grass': return 'grass';
    default: return fixed(t.default);
  }
}

/** Flaches Bild als 1/16 Block dickes Item, mit Rändern an jeder Kante des Umrisses. */
export function extrude(image: PixelImage): Panel[] {
  const { width: w, height: h, data } = image, on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 25, out: Panel[] = [], a = 7.5 / 16, b = 8.5 / 16;
  out.push({ image, p: [0, 0, b, 1, 0, b, 1, 1, b, 0, 1, b], uv: [0, 1, 1, 1, 1, 0, 0, 0] }, { image, p: [1, 0, a, 0, 0, a, 0, 1, a, 1, 1, a], uv: [1, 1, 0, 1, 0, 0, 1, 0] });
  // Gleich verlaufende Kanten werden zu einem Streifen.
  const strip = (x0: number, y0: number, x1: number, y1: number, p: number[]) => out.push({ image, p, uv: [x0 / w, y1 / h, x1 / w, y1 / h, x1 / w, y0 / h, x0 / w, y0 / h] });
  for (let y = 0; y < h; y++) for (const d of [-1, 1]) for (let x = 0; x < w; x++) {
    if (!on(x, y) || on(x, y + d)) continue;
    const from = x;
    while (on(x + 1, y) && !on(x + 1, y + d)) x++;
    const l = from / w, r = (x + 1) / w, t = 1 - (d < 0 ? y : y + 1) / h;
    strip(from, y, x + 1, y + 1, d < 0 ? [l, t, b, r, t, b, r, t, a, l, t, a] : [l, t, a, r, t, a, r, t, b, l, t, b]);
  }
  for (let x = 0; x < w; x++) for (const d of [-1, 1]) for (let y = 0; y < h; y++) {
    if (!on(x, y) || on(x + d, y)) continue;
    const from = y;
    while (on(x, y + 1) && !on(x + d, y + 1)) y++;
    const t = 1 - from / h, u = 1 - (y + 1) / h, e = (d < 0 ? x : x + 1) / w;
    strip(x, from, x + 1, y + 1, d < 0 ? [e, u, a, e, u, b, e, t, b, e, t, a] : [e, u, b, e, u, a, e, t, a, e, t, b]);
  }
  return out;
}

/** Haltung aus dem Abschnitt „display“ eines Modells, samt Verschiebung auf die Mitte. */
function held(display: unknown, context: Context): Pose {
  const all = isObj(display) ? display : {}, left = context.endsWith('lefthand'), own = all[context] ?? (left ? all[context.replace('left', 'right')] : undefined), side = left ? -1 : 1;
  if (!isObj(own)) return new Pose().move(-0.5, -0.5, -0.5);
  const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n)), [tx, ty, tz] = vec(own.translation, 0).map((n) => clamp(n / 16, 5)), [rx, ry, rz] = vec(own.rotation, 0), [sx, sy, sz] = vec(own.scale, 1).map((n) => clamp(n, 4));
  return new Pose().move(side * tx, ty, tz).x(rx).y(side * ry).z(side * rz).scale(sx, sy, sz).move(-0.5, -0.5, -0.5);
}

async function modelPanels(env: Env, name: string, tint: (index: number) => Tint | undefined): Promise<{ panels: Panel[]; display: unknown; builtin: unknown; overrides: unknown } | null> {
  const model = await env.book.model(name);
  if (!model) return null;
  let panels: Panel[] = [];
  if (Array.isArray(model.elements)) {
    const quads = env.book.quads(model, { x: 0, y: 0, z: 0, lock: false }, tint);
    panels = (await Promise.all(quads.map(async (q) => ({ p: q.p, uv: q.uv, lit: q.lit, sheer: q.sheer, image: await env.face(q.tex) })))).filter((q): q is typeof q & { image: PixelImage } => !!q.image);
  } else if (model.builtin === 'generated' || model.builtin === undefined) {
    for (let i = 0; i < 16; i++) {
      const t = env.book.texture(model, `#layer${i}`);
      if (!t) break;
      const color = tint(i), image = await env.face({ tex: t.tex, ...(color && { tint: color }) });
      if (image) panels.push(...extrude(image));
    }
  }
  return { panels, display: model.display, builtin: model.builtin, overrides: model.overrides };
}

/** Folgt einer Item-Beschreibung (ab 1.21.4) bis zu den Modellen, die gerade gelten. */
async function follow(env: Env, v: unknown, item: Item, context: Context, pose: Pose | null, depth: number): Promise<Panel[]> {
  if (!isObj(v) || depth > 24) return [];
  const own = v.transformation !== undefined ? (pose ?? new Pose()).then(new Pose(readMatrix(v.transformation))) : pose, next = (o: unknown) => follow(env, o, item, context, own, depth + 1);
  switch (bare(v.type)) {
    case 'model': {
      const tints = list(v.tints), m = await modelPanels(env, str(v.model), (i) => tintOf(tints[i], item));
      return m ? place(m.panels, held(m.display, context).then(own ?? new Pose())) : [];
    }
    case 'composite': return (await Promise.all(list(v.models).map(next))).flat();
    case 'condition': return next(yes(v, item) ? v.on_true : v.on_false);
    case 'select': return next(chosen(v, item, context));
    case 'range_dispatch': return next(ranged(v, item));
    case 'special': {
      const o = isObj(v.model) ? v.model : {}, kind = bare(o.type), base = await env.book.model(str(v.base));
      const panels = await specialItem(env, kind, { texture: str(o.texture) || undefined, color: str(o.color) || undefined, kind: str(o.kind) || undefined, pose: str(o.pose) || undefined, wood: str(o.wood_type) || undefined }, item);
      return panels ? place(panels, held(base?.display, context).then(own ?? ITEM_POSE[kind] ?? new Pose())) : [];
    }
    default: return [];
  }
}

/** Vor 1.21.4: Modelldatei mit Ausnahmen („overrides“), die letzte passende gilt. */
async function legacy(env: Env, item: Item, context: Context): Promise<Panel[]> {
  const [ns, id] = split(item.model ?? item.id), number = item.custom?.floats[0] ?? 0, leather = /^leather_/.test(id), color = item.color !== undefined ? hex(item.color) : undefined;
  const tint = (i: number): Tint | undefined => (leather ? (i === 0 ? color ?? '#a06540' : undefined) : /potion|tipped_arrow/.test(id) ? (i === 0 ? color ?? '#385dc6' : undefined) : color && i === 0 ? color : gameTint(id, {}, i));
  let name = `${ns}:item/${id}`;
  for (let hop = 0; hop < 8; hop++) {
    const over = list((await env.book.model(name))?.overrides).filter((o): o is Json => {
      if (!isObj(o) || !isObj(o.predicate)) return false;
      return Object.entries(o.predicate).every(([k, v]) => (({ custom_model_data: number, damaged: item.damage ? 1 : 0, damage: 0 } as Record<string, number>)[bare(k)] ?? 0) >= Number(v));
    }).pop();
    if (!over || str(over.model) === name) break;
    name = str(over.model);
  }
  const m = await modelPanels(env, name, tint);
  if (!m) return [];
  if (m.builtin !== 'entity') return place(m.panels, held(m.display, context));
  const dye = id.match(new RegExp(`^(${DYE_NAMES.join('|')})_`))?.[1], kind = /chest$/.test(id) ? 'chest' : /banner$/.test(id) ? 'banner' : skullKind(id) ? 'head' : /shulker_box$/.test(id) ? 'shulker_box' : /_bed$/.test(id) ? 'bed' : /^trident/.test(id) ? 'trident' : id;
  const panels = await specialItem(env, skullKind(id) === 'player' ? 'player_head' : kind, { color: dye, kind: skullKind(id) ?? undefined, texture: kind === 'chest' ? { ender_chest: 'ender', trapped_chest: 'trapped' }[id] ?? 'normal' : dye ? `shulker_${dye}` : undefined }, item);
  return panels ? place(panels, held(m.display, context).then(ITEM_POSE[kind] ?? new Pose())) : [];
}

/** Flächen eines Items um seinen Mittelpunkt, in der Haltung, die `context` verlangt. */
export async function itemPanels(env: Env, item: Item, context: Context): Promise<Panel[]> {
  const [ns, name] = split(item.model ?? item.id);
  if (!name || name === 'air') return [];
  const [own] = await env.json(`${ns}/items/${name}.json`);
  return isObj(own) ? follow(env, own.model, item, context, null, 0) : legacy(env, item, context);
}

/** Flächen eines einzelnen Blocks im Raum 0–1, ohne Nachbarn. */
export async function blockPanels(env: Env, id: string, props: Props, extra: Extra = {}): Promise<Panel[]> {
  const parts = await env.book.bake(id, props), bareId = bare(id);
  if (parts?.length) return (await Promise.all(parts.flatMap((p) => p[0].quads).map(async (q) => ({ p: q.p, uv: q.uv, lit: q.lit, sheer: q.sheer, image: await env.face(q.tex) })))).filter((q): q is typeof q & { image: PixelImage } => !!q.image);
  return (await specialBlock(env, bareId, props, extra)) ?? [];
}

import { Matrix4, Quaternion, Vector3 } from 'three';
import type { MobModels } from './mobModels';
import { ModelBook } from './models';
import type { Tex, Props } from './packBlocks';
import { blankImage, overlayImage, tintImage, type PixelImage } from './pixels';

/** Fläche mit fertigem Bild: Ecken gegen den Uhrzeigersinn in Blöcken, Bildstellen 0–1 von oben links. */
export interface Panel { p: number[]; uv: number[]; image: PixelImage; lit?: boolean; sheer?: boolean; /** Farbe 0–1 (sRGB), mit der das Bild überzogen wird */ color?: [number, number, number] }
/** Woher Modelle und Bilder kommen: Texturepack über Minecraft. */
export interface Env {
  book: ModelBook;
  json: (path: string) => Promise<unknown[]>;
  has: (texture: string) => boolean;
  face: (t: Tex) => Promise<PixelImage | null>;
  /** Skin eines Kopfes nach seiner Kennung */
  skin: (id: string) => Promise<PixelImage | null>;
  /** Körperformen aus der Minecraft-Datei */
  mobs?: MobModels;
  /** Zeichen, die keine Schrift des Spiels hat */
  glyph?: (char: string) => PixelImage | null;
}

const RAD = Math.PI / 180;
/** Verkettete Umformung, Winkel in Grad. Der letzte Schritt wirkt zuerst auf die Punkte, wie im Spiel. */
export class Pose {
  constructor(readonly m = new Matrix4()) {}
  private with = (n: Matrix4) => new Pose(this.m.clone().multiply(n));
  move = (x: number, y: number, z: number) => this.with(new Matrix4().makeTranslation(x, y, z));
  scale = (x: number, y = x, z = x) => this.with(new Matrix4().makeScale(x, y, z));
  x = (deg: number) => this.with(new Matrix4().makeRotationX(deg * RAD));
  y = (deg: number) => this.with(new Matrix4().makeRotationY(deg * RAD));
  z = (deg: number) => this.with(new Matrix4().makeRotationZ(deg * RAD));
  quat = (q: Quaternion) => this.with(new Matrix4().makeRotationFromQuaternion(q));
  then = (o: Pose) => this.with(o.m);
  /** Gelenk eines Modells: Ort in Pixeln, Drehung in der Reihenfolge Z, Y, X. */
  joint = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => this.move(x / 16, y / 16, z / 16).z(rz).y(ry).x(rx);
}
const v = new Vector3();
export function place(list: Panel[], { m }: Pose): Panel[] {
  const flip = m.determinant() < 0;
  return list.map((q) => {
    const order = flip ? [3, 2, 1, 0] : [0, 1, 2, 3];
    return { ...q, p: order.flatMap((i) => v.set(q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]).applyMatrix4(m).toArray()), uv: order.flatMap((i) => [q.uv[i * 2], q.uv[i * 2 + 1]]) };
  });
}
/** Dieselben Flächen auch von hinten sichtbar. Die Rückseite liegt eine Spur tiefer, sonst wirft sie Schattenstreifen auf die Vorderseite. */
export const both = (list: Panel[]): Panel[] => [...list, ...list.map((q) => ({ ...q, p: [3, 2, 1, 0].flatMap((i) => { const { p } = q, a = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], b = [p[9] - p[3], p[10] - p[4], p[11] - p[5]], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1; return p.slice(i * 3, i * 3 + 3).map((c, k) => c - (n[k] / l) * 0.01); }), uv: [3, 2, 1, 0].flatMap((i) => q.uv.slice(i * 2, i * 2 + 2)) }))];

type Side = 'd' | 'u' | 'w' | 'n' | 'e' | 's';
interface BoxOptions { grow?: number; mirror?: boolean; skip?: string; only?: string; tex?: [number, number] }
/** Kiste im Bildaufbau der Spielmodelle: Bildstelle (u, v), Ecke und Größe in Pixeln. `tex` = Größe, für die das Bild gedacht ist. */
export function box(image: PixelImage, [u, w]: [number, number], [x, y, z, sx, sy, sz]: number[], { grow = 0, mirror = false, skip = '', only, tex = [64, 64] }: BoxOptions = {}): Panel[] {
  const [x0, x1] = mirror ? [x + sx + grow, x - grow] : [x - grow, x + sx + grow], y0 = y - grow, y1 = y + sy + grow, z0 = z - grow, z1 = z + sz + grow;
  const a = u + sz, b = a + sx, t = w + sz;
  const faces: [Side, number[][], number[]][] = [
    ['d', [[x1, y0, z1], [x0, y0, z1], [x0, y0, z0], [x1, y0, z0]], [a, w, b, t]], ['u', [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [b, t, b + sx, w]],
    ['w', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [u, t, a, t + sy]], ['n', [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [a, t, b, t + sy]],
    ['e', [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [b, t, b + sz, t + sy]], ['s', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [b + sz, t, b + sz + sx, t + sy]],
  ];
  const size: Record<Side, number> = { d: sx * sz, u: sx * sz, w: sz * sy, e: sz * sy, n: sx * sy, s: sx * sy };
  return faces.filter(([s]) => size[s] > 0 && !skip.includes(s) && (!only || only.includes(s))).map(([, c, [u0, v0, u1, v1]]) => {
    const at = [[u1, v0], [u0, v0], [u0, v1], [u1, v1]], order = mirror ? [3, 2, 1, 0] : [0, 1, 2, 3];
    return { image, p: order.flatMap((i) => c[i].map((n) => n / 16)), uv: order.flatMap((i) => [at[i][0] / tex[0], at[i][1] / tex[1]]) };
  });
}

/** Blickrichtung → Winkel des Spiels: Süden 0, Westen 90, Norden 180, Osten 270. */
export const YAW: Record<string, number> = { south: 0, west: 90, north: 180, east: 270 };
export const STEP: Record<string, [number, number, number]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const yawOf = (p: Props) => YAW[p.facing ?? 'north'] ?? 180;
/** Stehende Schilder, Banner und Köpfe kennen 16 Richtungen. */
const turnOf = (p: Props) => (Number(p.rotation) || 0) * 22.5;
const CENTER = new Pose().move(0.5, 0.5, 0.5);

/** Farbstoffe: [Grundfarbe, Schriftfarbe auf Schildern] */
export const DYE: Record<string, [string, string]> = {
  white: ['#f9fffe', '#ffffff'], orange: ['#f9801d', '#ff681f'], magenta: ['#c74ebd', '#ff00ff'], light_blue: ['#3ab3da', '#9ac0cd'], yellow: ['#fed83d', '#ffff00'], lime: ['#80c71f', '#bfff00'], pink: ['#f38baa', '#ff69b4'], gray: ['#474f52', '#808080'],
  light_gray: ['#9d9d97', '#d3d3d3'], cyan: ['#169c9c', '#00ffff'], purple: ['#8932b8', '#a020f0'], blue: ['#3c44aa', '#0000ff'], brown: ['#835432', '#8b4513'], green: ['#5e7c16', '#00ff00'], red: ['#b02e26', '#ff0000'], black: ['#1d1d21', '#000000'],
};
export const DYE_NAMES = Object.keys(DYE);
const COLOR = new RegExp(`^(${DYE_NAMES.join('|')})_`);
const colorOf = (id: string) => id.match(COLOR)?.[1] ?? null;

/** Zusatzdaten eines Blocks, die nicht in seinem Blockstate stehen. */
export interface Extra { skin?: string; patterns?: [string, string][]; sherds?: string[] }

/** Erstes vorhandenes Bild; zwischen Spielversionen sind manche Dateien umgezogen. */
const first = async (env: Env, ...names: string[]) => { const t = names.find(env.has); return t ? env.face({ tex: t }) : null; };
const split = (id: string): [string, string] => { const i = id.indexOf(':'); return i < 0 ? ['minecraft', id] : [id.slice(0, i), id.slice(i + 1)]; };
const inSpace = (id: string, path: string) => { const [ns, name] = split(id); return (ns === 'minecraft' ? '' : `${ns}:`) + path + name; };

const bones = (image: PixelImage) => (at: [number, number], size: number[], o?: BoxOptions) => box(image, at, size, o);

async function chest(env: Env, texture: string, type: string): Promise<Panel[] | null> {
  const image = await first(env, inSpace(texture, 'entity/chest/'));
  if (!image) return null;
  const b = bones(image), x = type === 'left' ? 0 : 1, w = type === 'left' || type === 'right' ? 15 : 14, lid = new Pose().joint(0, 9, 1), skip = type === 'left' ? 'w' : type === 'right' ? 'e' : '';
  return [...b([0, 19], [x, 0, 1, w, 10, 14], { skip }), ...place([...b([0, 0], [x, 0, 0, w, 5, 14], { skip }), ...b([0, 0], type === 'left' ? [0, -2, 14, 1, 4, 1] : type === 'right' ? [15, -2, 14, 1, 4, 1] : [7, -2, 14, 2, 4, 1], { skip })], lid)];
}
const chestName = (id: string, type: string) => {
  const copper = id.replace('waxed_', '').match(/^(exposed_|weathered_|oxidized_)?copper_chest$/);
  const base = id === 'ender_chest' ? 'ender' : id === 'trapped_chest' ? 'trapped' : copper ? `copper${copper[1] ? `_${copper[1].slice(0, -1)}` : ''}` : 'normal';
  return base === 'ender' || type === 'single' ? base : `${base}_${type}`;
};

/** Grundfarbe und Muster übereinander gezeichnet, auch für Schilde. */
export async function bannerImage(env: Env, base: PixelImage | null, color: string | null, patterns: [string, string][], folder: 'banner' | 'shield'): Promise<PixelImage | null> {
  let out = base;
  for (const [name, dye] of [...(color ? [['base', color]] : []), ...patterns].slice(0, 17)) {
    const mask = await first(env, inSpace(name, `entity/${folder}/`));
    if (!mask) continue;
    const layer = tintImage(mask, DYE[dye]?.[0] ?? '#ffffff');
    out = out ? overlayImage(out, layer) : layer;
  }
  return out;
}
async function banner(env: Env, color: string, patterns: [string, string][], wall: boolean): Promise<Panel[] | null> {
  const base = await first(env, 'entity/banner/banner_base', 'entity/banner_base');
  if (!base) return null;
  const b = bones(base), cloth = bones((await bannerImage(env, base, color, patterns, 'banner'))!), y = wall ? -20.5 : -44, z = wall ? 10.5 : 0;
  return [...(wall ? [] : b([44, 0], [-1, -42, -1, 2, 42, 2])), ...b([0, 42], [-10, y, z - 1, 20, 2, 2]), ...place(cloth([0, 0], [-10, 0, -2, 20, 40, 1]), new Pose().joint(0, y, z))];
}

const MOB_SKINS: Record<string, string> = { skeleton: 'skeleton/skeleton', wither_skeleton: 'skeleton/wither_skeleton', zombie: 'zombie/zombie', creeper: 'creeper/creeper', piglin: 'piglin/piglin', dragon: 'enderdragon/dragon' };
/** Kopf im Aufbau der Figuren: y zeigt nach unten, das Gesicht nach -z. */
export async function skull(env: Env, kind: string, skin?: string): Promise<Panel[] | null> {
  const image = kind === 'player' ? ((skin && (await env.skin(skin))) || (await first(env, 'entity/player/wide/steve', 'entity/steve'))) : await first(env, `entity/${MOB_SKINS[kind]}`);
  if (!image) return null;
  const b = bones(image);
  if (kind === 'dragon') {
    const tex: [number, number] = [256, 256], at = new Pose().joint(0, -7.986666, 0).scale(0.75);
    return place([...b([176, 44], [-6, -1, -24, 12, 5, 16], { tex }), ...b([112, 30], [-8, -8, -10, 16, 16, 16], { tex }), ...b([0, 0], [-5, -12, -4, 2, 4, 6], { tex, mirror: true }), ...b([112, 0], [-5, -3, -22, 2, 2, 4], { tex, mirror: true }),
      ...b([0, 0], [3, -12, -4, 2, 4, 6], { tex }), ...b([112, 0], [3, -3, -22, 2, 2, 4], { tex }), ...place(b([176, 65], [-6, 0, -16, 12, 4, 16], { tex }), new Pose().joint(0, 4, -8, 11.5))], at);
  }
  if (kind === 'piglin') return [...b([0, 0], [-5, -8, -4, 10, 8, 8]), ...b([31, 1], [-2, -4, -5, 4, 4, 1]), ...b([2, 4], [2, -2, -5, 1, 2, 1]), ...b([2, 0], [-3, -2, -5, 1, 2, 1]),
    ...place(b([51, 6], [0, 0, -2, 1, 5, 4]), new Pose().joint(4.5, -6, 0, 0, 0, -30)), ...place(b([39, 6], [-1, 0, -2, 1, 5, 4]), new Pose().joint(-4.5, -6, 0, 0, 0, 30))];
  const tex: [number, number] = kind === 'skeleton' || kind === 'wither_skeleton' || kind === 'creeper' || image.width === image.height * 2 ? [64, 32] : [64, 64];
  return [...b([0, 0], [-4, -8, -4, 8, 8, 8], { tex }), ...(kind === 'player' || kind === 'zombie' ? both(b([32, 0], [-4, -8, -4, 8, 8, 8], { tex, grow: 0.25 })) : [])];
}
const SKULL = /^(skeleton|wither_skeleton|zombie|player|creeper|dragon|piglin)_(wall_)?(head|skull)$/;
export const skullKind = (id: string) => id.match(SKULL)?.[1] ?? null;

async function shulker(env: Env, color: string | null): Promise<Panel[] | null> {
  const image = await first(env, `entity/shulker/shulker${color ? `_${color}` : ''}`);
  if (!image) return null;
  const b = bones(image);
  return place([...b([0, 28], [-8, -8, -8, 16, 8, 16]), ...b([0, 0], [-8, -16, -8, 16, 12, 16])], new Pose().joint(0, 24, 0));
}
/** Richtungen für Blöcke, die in alle sechs Seiten zeigen können; Ausgang ist „oben“. */
const TOWARD: Record<string, Pose> = { up: new Pose(), down: new Pose().x(180), north: new Pose().x(90).z(180), south: new Pose().x(90), west: new Pose().x(90).z(90), east: new Pose().x(90).z(-90) };

async function pot(env: Env, sherds: string[]): Promise<Panel[] | null> {
  const base = await first(env, 'entity/decorated_pot/decorated_pot_base');
  if (!base) return null;
  const tex: [number, number] = [32, 32], b = bones(base);
  const sides = await Promise.all([0, 1, 2, 3].map((i) => first(env, `entity/decorated_pot/${split(sherds[i] ?? 'brick')[1].replace(/_sherd$/, '_pattern')}`, 'entity/decorated_pot/decorated_pot_side')));
  const plate = b([-14, 13], [0, 0, 0, 14, 0, 14], { tex }), side = (i: number, at: Pose) => (sides[i] ? place(box(sides[i]!, [1, 0], [0, 0, 0, 14, 16, 0], { tex: [16, 16], only: 'n' }), at) : []);
  return [...place([...b([0, 0], [4, 17, 4, 8, 3, 8], { tex, grow: -0.1 }), ...b([0, 5], [5, 20, 5, 6, 1, 6], { tex, grow: 0.2 })], new Pose().joint(0, 37, 16, 180)), ...place(plate, new Pose().joint(1, 16, 1)), ...place(plate, new Pose().joint(1, 0, 1)),
    ...side(0, new Pose().joint(15, 16, 1, 0, 0, 180)), ...side(1, new Pose().joint(1, 16, 1, 0, -90, 180)), ...side(2, new Pose().joint(15, 16, 15, 0, 90, 180)), ...side(3, new Pose().joint(1, 16, 15, 180))];
}

/** Aufgeschlagenes oder geschlossenes Buch. */
async function book(env: Env, open: number): Promise<Panel[] | null> {
  const image = await first(env, 'entity/enchantment/enchanting_table_book', 'entity/enchanting_table_book');
  if (!image) return null;
  const tex: [number, number] = [64, 32], f = open * 1.25, deg = f / RAD, x = Math.sin(f), o = { tex }, b = bones(image), thin = 0.005;
  const at = (q: Panel[], turn: number, px = 0, pz = 0) => place(q, new Pose().joint(px, 0, pz, 0, turn));
  return [...at(b([0, 0], [-6, -5, -thin, 6, 10, thin], o), 180 + deg, 0, -1), ...at(b([16, 0], [0, -5, -thin, 6, 10, thin], o), -deg, 0, 1), ...at(b([12, 0], [-1, -5, 0, 2, 10, thin], o), 90),
    ...at(b([0, 10], [0, -4, -0.99, 5, 8, 1], o), deg, x), ...at(b([12, 10], [0, -4, -0.01, 5, 8, 1], o), -deg, x), ...(open ? [0.1, 0.9].flatMap((k) => at(b([24, 10], [0, -4, 0, 5, 8, thin], o), deg - 2 * deg * k, x)) : [])];
}

async function sign(env: Env, wood: string, hanging: boolean, wall: boolean, attached: boolean): Promise<Panel[] | null> {
  const image = await first(env, `entity/signs/${hanging ? 'hanging/' : ''}${wood}`);
  if (!image) return null;
  const tex: [number, number] = [64, 32], b = bones(image), o = { tex };
  if (!hanging) return [...b([0, 0], [-12, -14, -1, 24, 12, 2], o), ...(wall ? [] : b([0, 14], [-1, -2, -1, 2, 14, 2], o))];
  const link = (u: number, x: number, turn: number) => place(both(b([u, 6], [-1.5, 0, 0, 3, 6, 0], { tex, only: 'n' })), new Pose().joint(x, -6, 0, 0, turn));
  return [...b([0, 12], [-7, 0, -1, 14, 10, 2], o), ...(wall ? b([0, 0], [-8, -6, -2, 16, 2, 4], o) : []),
    ...(attached ? both(b([14, 6], [-6, -6, 0, 12, 6, 0], { tex, only: 'n' })) : [...link(0, -5, -45), ...link(6, -5, 45), ...link(0, 5, -45), ...link(6, 5, 45)])];
}
/** Nullpunkt der Schilder samt Drehung, für Tafel und Schrift. */
export function signPose(id: string, p: Props): Pose {
  const wall = id.includes('_wall_') || id === 'wall_sign', angle = wall ? yawOf(p) : turnOf(p);
  if (id.includes('hanging')) return new Pose().move(0.5, 0.9375, 0.5).y(-angle).move(0, -0.3125, 0);
  return wall ? CENTER.y(-angle).move(0, -0.3125, -0.4375) : CENTER.y(-angle);
}

async function bed(env: Env, color: string, foot: boolean): Promise<Panel[] | null> {
  const image = await first(env, `entity/bed/${color}`);
  if (!image) return null;
  const b = bones(image), leg = (at: [number, number], size: number[], rz: number) => place(b(at, size), new Pose().joint(0, 0, 0, 90, 0, rz));
  return foot ? [...b([0, 22], [0, 0, 0, 16, 16, 6]), ...leg([50, 0], [0, 6, -16, 3, 3, 3], 0), ...leg([50, 12], [-16, 6, -16, 3, 3, 3], 270)]
    : [...b([0, 0], [0, 0, 0, 16, 16, 6]), ...leg([50, 6], [0, 6, 0, 3, 3, 3], 90), ...leg([50, 18], [-16, 6, 0, 3, 3, 3], 180)];
}
const bedPose = (yaw: number) => new Pose().move(0, 0.5625, 0).x(90).move(0.5, 0.5, 0.5).z(180 + yaw).move(-0.5, -0.5, -0.5);

async function golem(env: Env, id: string, pose: string): Promise<Panel[] | null> {
  const stage = id.replace('waxed_', '').match(/^(exposed|weathered|oxidized)_/)?.[1], image = await first(env, `entity/copper_golem/${stage ? `${stage}_` : ''}copper_golem`, `entity/copper_golem/copper_golem${stage ? `_${stage}` : ''}`);
  if (!image) return null;
  const b = bones(image), sit = pose === 'sitting', run = pose === 'running', star = pose === 'star';
  const part = (at: [number, number], size: number[], j: [number, number, number, number?, number?, number?], grow = 0) => place(b(at, size, { grow }), new Pose().joint(...j));
  const head = (x: number, y: number, z: number, lift = 0) => place([...b([0, 0], [-4, -5 + lift, -5 - (sit ? 2.325 : 0), 8, 5, 10], { grow: 0.015 }), ...b([56, 0], [-1, -2 + lift, -6 - (sit ? 2.325 : 0), 2, 3, 2]), ...b([37, 8], [-1, -9 + lift, -1 - (sit ? 2.3 : 0), 2, 4, 2], { grow: -0.015 }), ...b([37, 0], [-2, -13 + lift, -2 - (sit ? 2.3 : 0), 4, 4, 4], { grow: -0.015 })], new Pose().joint(x, y, z));
  const body = new Pose().joint(run ? -1.064 : 0, sit ? -3 : -5, sit ? 2.325 : 0), arm = [[36, 16], [50, 16]] as [number, number][], leg = [[0, 27], [16, 27]] as [number, number][];
  const inner = sit ? [...b([0, 15], [-4, -3, -3.525, 8, 6, 6]), ...head(0, -6, -0.2, 2), ...part(arm[0], [-3, -1, -2, 3, 10, 4], [-4, -5.6, -1.8, -35]), ...part(arm[1], [0, -1, -2, 3, 10, 4], [4, -5.6, -1.7, -35]), ...part(leg[0], [-2, 0.975, 0, 4, 5, 4], [-2.05, -4, -1, -90]), ...part(leg[1], [-2, 0.975, 0, 4, 5, 4], [2.05, -4, -1, -90])]
    : run ? [...part([0, 15], [-4.02, -6.116, -3.5, 8, 6, 6], [1.1, 0.1, 0.7, 6.9, -0.4, -4.5]), ...head(0.7, -5.6, -1.8), ...part(arm[0], [-3.052, -1.11, -2.036, 3, 10, 4], [-3.3, -6.248, -1.62, 57.5]), ...part(arm[1], [0.032, -1.1, -2, 3, 10, 4], [4.732, -6, 0, -49.9, -3.1, -2.6])]
    : [...b([0, 15], [-4, -6, -3, 8, 6, 6]), ...head(0, -6, 0), ...(star ? [...part(arm[0], [-1.5, -5, -2, 3, 10, 4], [-3, -5, 0, 0, 0, 110]), ...part(arm[1], [-1.5, -5, -2, 3, 10, 4], [3, -5, 0, 0, 0, -110])] : [...part(arm[0], [-3, -1, -2, 3, 10, 4], [-4, -6, 0]), ...part(arm[1], [0, -1, -2, 3, 10, 4], [4, -6, 0])])];
  const legs = sit ? [] : run ? [...part(leg[0], [-1.856, -0.1, -1.09, 4, 5, 4], [-2.016, -5, -0.9, -50]), ...part(leg[1], [-2.088, -0.1, -2, 4, 5, 4], [1.936, -5, 0, 45])] : star ? [...part(leg[0], [-2, -2.5, -2, 4, 5, 4], [-2.65, -3, 0, 0, 0, 15]), ...part(leg[1], [-2, -2.5, -2, 4, 5, 4], [2.65, -3, 0, 0, 0, -15])] : [...part(leg[0], [-4, 0, -2, 4, 5, 4], [0, -5, 0]), ...part(leg[1], [0, 0, -2, 4, 5, 4], [0, -5, 0])];
  return [...place(inner, body), ...legs];
}

const quad = (image: PixelImage, p: number[][], lit = false): Panel => ({ image, lit, p: p.flat(), uv: [0, 1, 1, 1, 1, 0, 0, 0] });
async function portal(env: Env, gateway: boolean): Promise<Panel[] | null> {
  const stars = await first(env, 'entity/end_portal/end_portal', 'entity/end_portal');
  if (!stars) return null;
  // Im Spiel laufen mehrere Sternebenen übereinander; hier eine auf dunklem Grund.
  const night = blankImage(stars.width, stars.height);
  for (let i = 0; i < night.data.length; i += 4) night.data.set([stars.data[i] * 0.55 + 2, stars.data[i + 1] * 0.75 + 8, stars.data[i + 2] * 0.75 + 12, 255], i);
  if (!gateway) return [quad(night, [[0, 0.75, 1], [1, 0.75, 1], [1, 0.75, 0], [0, 0.75, 0]], true), quad(night, [[0, 0.375, 0], [1, 0.375, 0], [1, 0.375, 1], [0, 0.375, 1]], true)];
  return box(night, [0, 0], [0, 0, 0, 16, 16, 16]).map((q) => ({ ...q, lit: true, uv: [1, 0, 0, 0, 0, 1, 1, 1] }));
}

/** Blöcke, die das Spiel nicht aus Modelldateien zeichnet, sondern selbst. Manche haben je nach Version doch eine Modelldatei. */
export const SPECIAL = /^((trapped_|ender_|(waxed_)?((exposed|weathered|oxidized)_)?copper_)?chest|(.*_)?(wall_)?(banner|bed|sign)|.*_(wall_)?hanging_sign|(skeleton|wither_skeleton|zombie|player|creeper|dragon|piglin)_(wall_)?(head|skull)|(.*_)?shulker_box|decorated_pot|conduit|(.*_)?copper_golem_statue|end_portal|end_gateway)$/;
/** Blöcke mit Modelldatei, zu denen das Spiel noch etwas Bewegliches zeichnet. */
export const ADDED = /^(bell|lectern|enchanting_table)$/;

export async function specialBlock(env: Env, id: string, p: Props, extra: Extra = {}): Promise<Panel[] | null> {
  const at = async (q: Promise<Panel[] | null>, pose: Pose) => { const list = await q; return list && place(list, pose); };
  const facing = (yaw: number) => CENTER.y(-yaw).move(-0.5, -0.5, -0.5), color = colorOf(id);
  if (/chest$/.test(id)) return at(chest(env, chestName(id, p.type ?? 'single'), id === 'ender_chest' ? 'single' : p.type ?? 'single'), facing(yawOf(p)));
  if (/banner$/.test(id)) { const wall = id.endsWith('wall_banner'); return at(banner(env, color ?? 'white', extra.patterns ?? [], wall), new Pose().move(0.5, 0, 0.5).y(-(wall ? yawOf(p) : turnOf(p))).scale(2 / 3, -2 / 3, -2 / 3)); }
  const kind = skullKind(id);
  if (kind) {
    const wall = id.includes('_wall_'), step = STEP[p.facing ?? 'north'] ?? STEP.north;
    return at(skull(env, kind, extra.skin), (wall ? new Pose().move(0.5 - step[0] * 0.25, 0.25, 0.5 - step[2] * 0.25).y(-(yawOf(p) + 180)) : new Pose().move(0.5, 0, 0.5).y(-turnOf(p))).scale(-1, -1, 1));
  }
  if (/shulker_box$/.test(id)) return at(shulker(env, color), CENTER.scale(0.9995).then(TOWARD[p.facing ?? 'up'] ?? TOWARD.up).scale(1, -1, -1).move(0, -1, 0));
  if (id === 'decorated_pot') return at(pot(env, extra.sherds ?? []), CENTER.y(180 - yawOf(p)).move(-0.5, -0.5, -0.5));
  if (id === 'conduit') { const image = await first(env, 'entity/conduit/base'); return image && place(box(image, [0, 0], [-3, -3, -3, 6, 6, 6], { tex: [32, 16] }), CENTER); }
  if (/sign$/.test(id)) {
    const hanging = id.includes('hanging'), wood = id.replace(/_?(wall_)?(hanging_)?sign$/, '') || 'oak';
    return at(sign(env, wood, hanging, id.includes('_wall_') || id === 'wall_sign', p.attached === 'true'), hanging ? signPose(id, p).scale(1, -1, -1) : signPose(id, p).scale(2 / 3, -2 / 3, -2 / 3));
  }
  if (/bed$/.test(id)) return at(bed(env, color ?? 'red', p.part !== 'head'), bedPose(yawOf(p)));
  if (/copper_golem_statue$/.test(id)) return at(golem(env, id, p.copper_golem_pose ?? 'standing'), new Pose().move(0.5, 0, 0.5).y(180 - yawOf(p)).z(180));
  if (id === 'end_portal' || id === 'end_gateway') return portal(env, id === 'end_gateway');
  if (id === 'bell') { const image = await first(env, 'entity/bell/bell_body'); const tex: [number, number] = [32, 32]; return image && [...box(image, [0, 0], [5, 6, 5, 6, 7, 6], { tex }), ...box(image, [0, 13], [4, 4, 4, 8, 2, 8], { tex })]; }
  if (id === 'lectern') return p.has_book === 'true' ? at(book(env, 1.2), new Pose().move(0.5, 1.0625, 0.5).y(-(yawOf(p) + 90)).z(67.5).move(0, -0.125, 0)) : [];
  if (id === 'enchanting_table') return at(book(env, 0), new Pose().move(0.5, 0.85, 0.5).z(80));
  return null;
}

/** Was Items zeigen, die das Spiel selbst zeichnet; im Raum 0–1 eines Blocks, noch ohne die Umformung ihrer Beschreibung. */
export async function specialItem(env: Env, type: string, o: { texture?: string; color?: string; kind?: string; pose?: string; wood?: string }, extra: Extra & { base?: string | null }): Promise<Panel[] | null> {
  switch (type) {
    case 'chest': return chest(env, o.texture ?? 'normal', 'single');
    case 'banner': return banner(env, o.color ?? 'white', extra.patterns ?? [], false);
    case 'head': case 'player_head': return skull(env, type === 'head' ? o.kind ?? 'skeleton' : 'player', extra.skin);
    case 'shulker_box': return shulker(env, o.texture?.match(/shulker_(\w+)$/)?.[1] ?? null);
    case 'decorated_pot': return pot(env, extra.sherds ?? []);
    case 'conduit': { const image = await first(env, 'entity/conduit/base'); return image && box(image, [0, 0], [-3, -3, -3, 6, 6, 6], { tex: [32, 16] }); }
    case 'copper_golem_statue': { const stage = o.texture?.match(/(exposed|weathered|oxidized)/)?.[1]; const q = await golem(env, `${stage ? `${stage}_` : ''}copper_golem_statue`, o.pose ?? 'standing'); return q; }
    case 'bed': { const [head, foot] = await Promise.all([false, true].map((f) => bed(env, o.color ?? o.texture?.split(':').pop() ?? 'red', f))); return head && foot && [...place(head, bedPose(0)), ...place(foot, new Pose().move(0, 0, -1).then(bedPose(0)))]; }
    case 'standing_sign': case 'hanging_sign': { const hanging = type === 'hanging_sign', q = await sign(env, o.wood ?? 'oak', hanging, false, false); return q; }
    case 'shield': {
      const plain = !extra.base && !extra.patterns?.length, image = await first(env, `entity/shield/shield_base${plain ? '_nopattern' : ''}`, `entity/shield_base${plain ? '_nopattern' : ''}`);
      const plate = image && !plain ? await bannerImage(env, image, extra.base ?? 'white', extra.patterns ?? [], 'shield') : image;
      return image && [...box(plate!, [0, 0], [-6, -11, -2, 12, 22, 1]), ...box(image, [26, 0], [-1, -3, -1, 2, 6, 6])];
    }
    case 'trident': {
      const image = await first(env, 'entity/trident/trident', 'entity/trident'), tex: [number, number] = [32, 32];
      return image && [...box(image, [0, 6], [-0.5, 2, -0.5, 1, 25, 1], { tex }), ...box(image, [4, 0], [-1.5, 0, -0.5, 3, 2, 1], { tex }), ...box(image, [4, 3], [-2.5, -3, -0.5, 1, 4, 1], { tex }), ...box(image, [0, 0], [-0.5, -4, -0.5, 1, 4, 1], { tex }), ...box(image, [4, 3], [1.5, -3, -0.5, 1, 4, 1], { tex, mirror: true })];
    }
    default: return null;
  }
}
/** Umformungen dieser Items in Spielversionen, die sie nicht selbst angeben. */
export const ITEM_POSE: Record<string, Pose> = {
  banner: new Pose().move(0.5, 0, 0.5).scale(2 / 3, -2 / 3, -2 / 3), head: new Pose().move(0.5, 0, 0.5).x(180), player_head: new Pose().move(0.5, 0, 0.5).x(180), shield: new Pose().scale(1, -1, -1), trident: new Pose().scale(1, -1, -1),
  shulker_box: CENTER.scale(0.9995).scale(1, -1, -1).move(0, -1, 0), conduit: CENTER, copper_golem_statue: new Pose().move(0.5, 0, 0.5).z(180), standing_sign: CENTER.scale(2 / 3, -2 / 3, -2 / 3), hanging_sign: new Pose().move(0.5, 0.625, 0.5).scale(1, -1, -1),
};

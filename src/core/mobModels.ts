import { JMap, JObject, JSet, Machine, Vec, type Cls, type Val } from './jvm';
import { box, place, Pose, type Panel } from './shapes';
import { openPanels } from './panels';
import type { PixelImage } from './pixels';

/** Ein Quader eines Körperteils, in Pixeln. `faces` fehlt, wenn alle Seiten sichtbar sind. */
export interface Cube { at: number[]; size: number[]; grow: number[]; uv: number[]; per: number[]; mirror: boolean; faces?: string }
export interface Part { at: number[]; rot: number[]; scale: number[]; cubes: Cube[]; kids: Record<string, Part>; hidden?: boolean }
export interface Layer { w: number; h: number; root: Part }
/** Zugriff auf die Klassen der Minecraft-Datei */
export interface ClassFiles { names: string[]; size: (name: string) => number; read: (name: string) => Promise<Uint8Array | null> }
/** Werte, die das Spiel vor dem Zeichnen setzt. „@NAME“ ist eine Konstante, „start“ eine laufende Bewegung. */
export type State = Record<string, number | string | number[]>;

const ENTRY = 'net/minecraft/client/model/geom/LayerDefinitions';
const FACES: Record<string, string> = { DOWN: 'd', UP: 'u', NORTH: 'n', SOUTH: 's', WEST: 'w', EAST: 'e' };
const fieldsOf = (o: Val): Val[] => (o instanceof JObject ? Object.values(o.f) : []);
const num = (v: Val) => (typeof v === 'number' ? v : 0);
const holds = (bytes: Uint8Array, text: string) => { const t = new TextEncoder().encode(text); for (let i = bytes.indexOf(t[0]); i >= 0; i = bytes.indexOf(t[0], i + 1)) if (t.every((c, k) => bytes[i + k] === c)) return true; return false; };

/* Die Felder werden nach Reihenfolge und Art gelesen, nicht nach Namen: Bis 1.21 sind die Namen in der Datei unkenntlich gemacht. */
function readCube(o: JObject): Cube {
  const all = fieldsOf(o), vecs = all.filter((v): v is Vec => v instanceof Vec), objects = all.filter((v): v is JObject => v instanceof JObject), [grow, uv, per] = objects.map((v) => fieldsOf(v).map(num)), set = all.find((v): v is JSet => v instanceof JSet);
  const faces = set && set.s.size < 6 ? [...set.s].map((d) => FACES[String((d as JObject).f.$n)] ?? '').join('') : undefined;
  return { at: [...vecs[0].v], size: [...vecs[1].v], grow, uv, per, mirror: all.some((v) => v === 1), ...(faces !== undefined && { faces }) };
}
function readPart(o: JObject): Part {
  const all = fieldsOf(o), cubes = all.find((v) => v && typeof v === 'object' && 'a' in v) as { a: JObject[] }, kids = all.find((v): v is JMap => v instanceof JMap), pose = fieldsOf(all.find((v) => v instanceof JObject)).map(num);
  return { at: pose.slice(0, 3), rot: pose.slice(3, 6), scale: pose.length > 6 ? pose.slice(6, 9) : [1, 1, 1], cubes: cubes.a.map(readCube), kids: Object.fromEntries([...(kids?.m ?? [])].map(([k, v]) => [String(k), readPart(v as JObject)])) };
}
/** Überträgt Haltung und Sichtbarkeit eines ausgerichteten Modells. */
function takePose(part: Part, o: JObject) {
  const { f } = o;
  part.at = [f.x, f.y, f.z].map(num); part.rot = [f.xRot, f.yRot, f.zRot].map(num); part.scale = [f.xScale, f.yScale, f.zScale].map(num);
  if (f.visible === 0) part.hidden = true;
  if (f.skipDraw === 1) part.cubes = [];
  if (f.children instanceof JMap) for (const [k, v] of f.children.m) { const kid = part.kids[String(k)]; if (kid) takePose(kid, v as JObject); }
}
export const copyPart = (p: Part): Part => ({ ...p, at: [...p.at], rot: [...p.rot], scale: [...p.scale], kids: Object.fromEntries(Object.entries(p.kids).map(([k, v]) => [k, copyPart(v)])) });
/** Kleidung, Fell und Sättel machen die Bewegung des Körpers mit. */
export function follow(part: Part, plain: Part, posed: Part): Part {
  const shift = (a: number[], from: number[], to: number[]) => a.map((v, i) => v + to[i] - from[i]);
  return { ...part, at: shift(part.at, plain.at, posed.at), rot: shift(part.rot, plain.rot, posed.rot), hidden: part.hidden || posed.hidden, kids: Object.fromEntries(Object.entries(part.kids).map(([k, v]) => [k, plain.kids[k] && posed.kids[k] ? follow(v, plain.kids[k], posed.kids[k]) : v])) };
}
export function findPart(root: Part, name: string, pose = new Pose()): { part: Part; pose: Pose } | null {
  const here = poseOf(root, pose);
  for (const [k, v] of Object.entries(root.kids)) { if (k === name) return { part: v, pose: poseOf(v, here) }; const hit = findPart(v, name, here); if (hit) return hit; }
  return null;
}
/** Gehen für ältere Versionen: Gegenüberliegende Beine schwingen gemeinsam, wie im Spiel. */
export function swing(root: Part, speed: number, step: number) {
  for (const [name, p] of Object.entries(root.kids)) {
    const m = name.match(/^(right|left)_(?:(hind|front)_)?(leg|arm)$/);
    if (m) p.rot = [p.rot[0] + Math.cos(step * 0.6662 + ((m[1] === 'left') !== (m[2] === 'front' || m[3] === 'arm') ? Math.PI : 0)) * (m[3] === 'arm' ? 1 : 1.4) * speed, p.rot[1], p.rot[2]];
    swing(p, speed, step);
  }
}
const DEG = 180 / Math.PI;
const poseOf = (p: Part, at: Pose) => at.joint(p.at[0], p.at[1], p.at[2], p.rot[0] * DEG, p.rot[1] * DEG, p.rot[2] * DEG).scale(p.scale[0], p.scale[1], p.scale[2]);
/** Flächen eines Quaders im Raum seines Körperteils. Ungleich verdickte Quader werden gleich größer gezeichnet; das Bild bleibt auf den alten Maßen. */
export function cubePanels(layer: Layer, c: Cube, image: PixelImage, grow = 0): Panel[] {
  const list = box(image, [c.uv[0], c.uv[1]], [...c.at, ...c.size], { mirror: c.mirror, tex: [layer.w * c.per[0], layer.h * c.per[1]], grow: 0, ...(c.faces !== undefined && { only: c.faces }) }), mid = c.at.map((v, i) => (v + c.size[i] / 2) / 16), g = c.grow.map((v) => (v + grow) / 16);
  return list.map((q) => ({ ...q, p: q.p.map((v, i) => { const k = i % 3; return v + (v > mid[k] ? g[k] : v < mid[k] ? -g[k] : 0); }) }));
}
/** Flächen einer Form. `only` begrenzt auf Körperteile mit diesen Namen. */
export function layerPanels(layer: Layer, image: PixelImage, at: Pose, { grow = 0, only }: { grow?: number; only?: RegExp } = {}): Panel[] {
  const out: Panel[] = [], walk = (p: Part, pose: Pose, draw: boolean) => {
    if (p.hidden) return;
    const here = poseOf(p, pose);
    if (draw) for (const c of p.cubes) out.push(...openPanels(place(cubePanels(layer, c, image, grow), here)));
    for (const [k, v] of Object.entries(p.kids)) walk(v, here, draw || (only?.test(k) ?? true));
  };
  walk(layer.root, at, !only);
  return out;
}

/** Körperformen und Haltungen aller Tiere, Monster und Fahrzeuge der geladenen Minecraft-Version. */
export class MobModels {
  private machine: Machine;
  private found: Promise<Map<string, { layer: Layer; raw: JObject }>> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly posed = new Map<string, Promise<Part | null>>();
  /** Bis 1.21 fehlen die Namen der Klassen; dann bleibt es bei der Grundhaltung. */
  readonly named: boolean;
  private readonly models = new Map<string, string>();
  constructor(private readonly files: ClassFiles) {
    this.machine = new Machine(files.read);
    this.named = files.size(`${ENTRY}.class`) > 0;
    for (const n of files.names) { const m = n.match(/^(net\/minecraft\/client\/model\/(?:.+\/)?(\w+Model))\.class$/); if (m) this.models.set(m[2], m[1]); }
  }
  /** Die Maschine kann nur eins nach dem anderen. */
  private turn<T>(work: () => Promise<T>): Promise<T> { const r = this.queue.then(work); this.queue = r.catch(() => {}); return r; }
  private async entry(): Promise<string | null> {
    if (this.named) return ENTRY;
    const names = this.files.names.filter((n) => { const s = this.files.size(n); return s >= 7000 && s <= 60000 && /^[^/]+\.class$/.test(n); }).map((n) => n.slice(0, -6));
    for (let i = 0; i < names.length; i += 100) {
      const some = names.slice(i, i + 100), hit = (await Promise.all(some.map((n) => this.files.read(n)))).findIndex((b) => b && holds(b, 'ayer definitions'));
      if (hit >= 0) return some[hit];
    }
    return null;
  }
  private all() {
    return (this.found ??= this.turn(async () => {
      const out = new Map<string, { layer: Layer; raw: JObject }>(), name = await this.entry();
      if (!name) return out;
      const c = (await this.machine.classOf(name))!, m = [...c.methods.values()].find((k) => k.flags & 8 && k.desc === '()Ljava/util/Map;');
      if (!m) return out;
      const made = await this.machine.call(name, m.name, m.desc, []) as JMap;
      for (const [key, raw] of made.m) {
        try {
          const [id, part] = fieldsOf(key as JObject), path = id instanceof JObject ? String(fieldsOf(id).filter((v) => typeof v === 'string').at(-1)) : String(id), [mesh, size] = fieldsOf(raw as JObject) as JObject[], [w, h] = fieldsOf(size).map(num);
          out.set(`${path.replace(/^minecraft:/, '')}#${String(part)}`, { raw: raw as JObject, layer: { w, h, root: readPart(fieldsOf(mesh)[0] as JObject) } });
        } catch (e) { console.warn('Form nicht lesbar', e); }
      }
      return out;
    }).catch((e) => { console.warn('Die Formen der Tiere sind nicht lesbar', e); return new Map<string, { layer: Layer; raw: JObject }>(); }));
  }
  async keys() { return [...(await this.all()).keys()]; }
  async layer(key: string): Promise<Layer | null> { return (await this.all()).get(key)?.layer ?? null; }
  /** Ruft die Methode auf, mit der das Spiel dieses Modell ausrichtet. null = geht nicht, dann gilt die Grundhaltung. */
  pose(key: string, model: string, state: State): Promise<Part | null> {
    const id = JSON.stringify([key, model, state]);
    let p = this.posed.get(id);
    if (!p) {
      p = this.all().then((all) => this.turn(async () => {
        const own = all.get(key), name = this.models.get(model);
        if (!this.named || !own || !name) return null;
        const root = await this.machine.virtual(own.raw, 'bakeRoot', '()Lnet/minecraft/client/model/geom/ModelPart;', []) as JObject;
        const c = (await this.machine.classOf(name))!, make = [...c.methods.values()].find((m) => m.name === '<init>' && m.args[0] === 'Lnet/minecraft/client/model/geom/ModelPart;');
        if (!make || c.flags & 0x400) return null;
        const body = await this.machine.make(name, make.desc, [root, ...make.args.slice(1).map((a) => (/^[BCISZF]$/.test(a) ? 0 : null))]) as JObject, found = await this.setup(c);
        if (!found) return null;
        const values = await this.machine.make(found, '()V', []) as JObject;
        for (const [k, v] of Object.entries(state)) if (k in values.f) values.f[k] = await this.value(values, k, v);
        await this.machine.virtual(body, 'setupAnim', `(L${found};)V`, [values]);
        const part = copyPart(own.layer.root);
        takePose(part, root);
        return part;
      })).catch((e) => { console.warn(`Haltung von ${key} nicht lesbar`, e instanceof Error ? e.message : e); return null; });
      this.posed.set(id, p);
      // Ein Schieberegler fragt viele Zeitpunkte ab; die ältesten fallen weg.
      if (this.posed.size > 600) this.posed.delete(this.posed.keys().next().value!);
    }
    return p;
  }
  /** Art der Werte, die setupAnim erwartet: die genaueste Fassung in der Klasse oder ihren Eltern. */
  private async setup(c: Cls): Promise<string | null> {
    for (let k: Cls | null = c; k; k = k.parent ? await this.machine.classOf(k.parent) : null) for (const m of k.methods.values()) {
      const s = m.name === 'setupAnim' && m.desc.match(/^\(L([^;]+);\)V$/)?.[1];
      if (s && !(m.flags & 0x1000) && m.code && s !== 'java/lang/Object') return s;
    }
    return null;
  }
  private async value(o: JObject, name: string, v: State[string]): Promise<Val> {
    if (v === 'start') { const a = o.f[name]; if (a instanceof JObject) await this.machine.virtual(a, 'start', '(I)V', [0]); return a; }
    if (v === '%swing') {
      // Ein Schlag mit der Haupthand, sechs Ticks lang
      const swing = 'net/minecraft/world/entity/LivingEntity$SwingDescription', kind = 'net/minecraft/world/item/component/SwingAnimation', hand = 'net/minecraft/world/InteractionHand';
      return this.machine.make(swing, `(L${hand};L${kind};I)V`, [await this.machine.constantOf(hand, 'MAIN_HAND'), await this.machine.constantOf(kind, 'DEFAULT'), 6]);
    }
    if (typeof v !== 'string' || v[0] !== '@') return v;
    for (let k: Cls | null = o.c; k; k = k.parent ? await this.machine.classOf(k.parent) : null) {
      const type = k.fields.find((f) => f.name === name)?.desc.match(/^L(.+);$/)?.[1];
      if (type) return await this.machine.constantOf(type, v.slice(1)) ?? o.f[name];
    }
    return o.f[name];
  }
  hasModel = (name: string) => this.models.has(name);
}

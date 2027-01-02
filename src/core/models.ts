import type { Vec3 } from './nodes';
import { gameTint, type Props, type Tex, type Tint } from './packBlocks';

/** Liest Blockstates und Modelle im Format des Spiels. Die Dateien stammen vom Rechner der Person, mitgeliefert wird nichts davon. */
type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const nums = (v: unknown, n: number): number[] | null => (Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x)) ? (v as number[]) : null);

/** Dateien mehrerer Packs, das oberste zuerst. `path` z. B. „minecraft/models/block/stone.json“. */
export interface Source { json: (path: string) => Promise<unknown[]>; has: (texture: string) => boolean }
/** Eine Fläche: vier Ecken gegen den Uhrzeigersinn in Blöcken, dazu Bildstellen 0–1 von oben links. */
export interface Quad { p: number[]; uv: number[]; n: Vec3; tex: Tex; /** Leuchtet laut Modell selbst. */ lit: boolean; /** Soll immer durchscheinen. */ sheer: boolean }
/** Jeder Teil wird gezeichnet, von seinen Varianten wählt jede Stelle eine. */
export type Parts = { weight: number; quads: Quad[] }[][];

const SIDE_NAMES = ['down', 'up', 'north', 'south', 'west', 'east'] as const;
type Side = (typeof SIDE_NAMES)[number];
/** Ecken je Seite, 0 = `from`, 1 = `to`. Beginn oben links im Bild, dann gegen den Uhrzeigersinn. */
const CORNERS: Record<Side, number[][]> = {
  down: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]], up: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  north: [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]], south: [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]],
  west: [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]], east: [[1, 1, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0]],
};
/** Bildstelle, die eine Ecke ohne eigene Angabe bekommt (Modellpixel). */
const project = (s: Side, [x, y, z]: number[]): [number, number] =>
  s === 'down' ? [x, 16 - z] : s === 'up' ? [x, z] : s === 'north' ? [16 - x, 16 - y] : s === 'south' ? [x, 16 - y] : s === 'west' ? [z, 16 - y] : [16 - z, 16 - y];

const turn = (p: number[], axis: number, deg: number): number[] => {
  const q = ((deg % 360) + 360) % 360, exact = q % 90 === 0, a = (q * Math.PI) / 180;
  const s = exact ? [0, 1, 0, -1][q / 90] : Math.sin(a), c = exact ? [1, 0, -1, 0][q / 90] : Math.cos(a), i = (axis + 1) % 3, j = (axis + 2) % 3, out = [...p];
  out[i] = p[i] * c - p[j] * s;
  out[j] = p[i] * s + p[j] * c;
  return out;
};
const around = (p: number[], o: number[], f: (v: number[]) => number[]) => f(p.map((v, i) => v - o[i])).map((v, i) => v + o[i]);
const AXES: Record<string, number> = { x: 0, y: 1, z: 2 };

function elementTurn(r: unknown): (p: number[]) => number[] {
  if (!isObj(r)) return (p) => p;
  const o = nums(r.origin, 3) ?? [8, 8, 8], axis = AXES[r.axis as string], angle = Number(r.angle) || 0;
  const own = [r.x, r.y, r.z].map((v) => Number(v) || 0);
  if (axis === undefined) return (p) => around(p, o, (v) => [0, 1, 2].reduce((q, i) => (own[i] ? turn(q, i, own[i]) : q), v));
  // „rescale“ streckt gedrehte Flächen, damit sie wieder bis zum Rand reichen.
  const grow = r.rescale === true ? 1 / Math.cos((angle * Math.PI) / 180) : 1;
  return (p) => around(p, o, (v) => turn(v, axis, angle).map((x, i) => (i === axis ? x : x * grow)));
}

interface Choice { model: string; x: number; y: number; z: number; lock: boolean; weight: number }
const choices = (v: unknown): Choice[] => (Array.isArray(v) ? v : [v]).flatMap((c) => (isObj(c) && typeof c.model === 'string'
  ? [{ model: c.model, x: Number(c.x) || 0, y: Number(c.y) || 0, z: Number(c.z) || 0, lock: c.uvlock === true, weight: Math.max(1, Number(c.weight) || 1) }] : []));

/** Werte, die das Spiel meistens annimmt, wenn nichts anderes gesagt ist. */
const USUAL = /^(false|0|none|north|bottom|lower|straight|left|y|floor|normal|down|single|head|harp|compare|middle|tip|north_south|north_up)$/;
const fits = (want: string, have: string | undefined) => {
  const neg = want.startsWith('!'), list = (neg ? want.slice(1) : want).split('|');
  // Mauern kannten früher nur „true“.
  const hit = have === undefined ? list.some((w) => USUAL.test(w)) : list.includes(have) || (have === 'true' && list.includes('low')) || (have === 'low' && list.includes('true'));
  return hit !== neg;
};
function when(cond: unknown, p: Props): boolean {
  if (!isObj(cond)) return true;
  if (Array.isArray(cond.OR)) return cond.OR.some((c) => when(c, p));
  if (Array.isArray(cond.AND)) return cond.AND.every((c) => when(c, p));
  return Object.entries(cond).every(([k, v]) => fits(String(v), p[k]));
}
/** Modelle zu einem Zustand. Fehlende oder fremde Eigenschaften führen zur ähnlichsten Variante. */
export function pickModels(state: unknown, p: Props): Choice[][] {
  if (!isObj(state)) return [];
  if (Array.isArray(state.multipart)) return state.multipart.filter((m) => isObj(m) && when(m.when, p)).map((m) => choices((m as Json).apply)).filter((c) => c.length);
  let best: unknown, score = Infinity;
  for (const [key, v] of Object.entries(isObj(state.variants) ? state.variants : {})) {
    let s = 0;
    for (const pair of key.split(',').filter(Boolean)) { const [k, want] = pair.split('='); if (p[k] === undefined) s += USUAL.test(want) ? 0 : 1; else if (p[k] !== want) s += 100; }
    if (s < score) { score = s; best = v; }
  }
  const found = choices(best);
  return found.length ? [found] : [];
}

/** Namen, die sich zwischen Spielversionen geändert haben, in beide Richtungen. */
const RENAMED = [['grass', 'short_grass'], ['grass_path', 'dirt_path'], ['chain', 'iron_chain'], ['sign', 'oak_sign'], ['wall_sign', 'oak_wall_sign']];
const split = (name: string, fallback = 'minecraft'): [string, string] => { const i = name.indexOf(':'); return i < 0 ? [fallback, name] : [name.slice(0, i), name.slice(i + 1)]; };
const FACE_SIZE = 16;

/** Löst Blöcke zu Flächen auf und merkt sich, was schon gelesen wurde. */
export class ModelBook {
  private readonly models = new Map<string, Promise<Json | null>>();
  constructor(private readonly source: Source) {}

  private async states(id: string): Promise<unknown[]> {
    const [ns, name] = split(id), alias = RENAMED.find((r) => r.includes(name))?.find((n) => n !== name);
    const own = await this.source.json(`${ns}/blockstates/${name}.json`);
    return own.length || !alias ? own : this.source.json(`${ns}/blockstates/${alias}.json`);
  }
  knows = async (id: string) => (await this.states(id)).length > 0;

  /** Eigenschaften, von denen das Aussehen abhängt, mit allen Werten aus der Blockstate-Datei. */
  async options(id: string): Promise<Record<string, string[]>> {
    const all: Record<string, Set<string>> = {}, parts = new Set<string>();
    const add = (k: string, want: string) => { for (const v of want.replace(/^!/, '').split('|')) (all[k] ??= new Set()).add(v); };
    const walk = (c: unknown): void => { if (isObj(c)) for (const [k, v] of Object.entries(c)) if (k === 'OR' || k === 'AND') (Array.isArray(v) ? v : []).forEach(walk); else { add(k, String(v)); parts.add(k); } };
    const state = (await this.states(id))[0];
    if (!isObj(state)) return {};
    for (const key of Object.keys(isObj(state.variants) ? state.variants : {})) for (const pair of key.split(',')) { const [k, v] = pair.split('='); if (v !== undefined) add(k, v); }
    for (const m of Array.isArray(state.multipart) ? state.multipart : []) if (isObj(m)) walk(m.when);
    return Object.fromEntries(Object.entries(all).flatMap(([k, set]) => {
      const has = (r: RegExp) => [...set].every((v) => r.test(v));
      // Zusammengesetzte Blöcke nennen nur, wann ein Teil zu sehen ist, nicht den Wert ohne dieses Teil.
      const list = has(/^(true|false)$/) ? ['false', 'true'] : [...new Set([...(parts.has(k) ? (has(/^\d+$/) ? ['0'] : has(/^(low|tall|side|up)$/) ? ['none'] : []) : []), ...set])];
      if (list.every((v) => /^\d+$/.test(v))) list.sort((a, b) => Number(a) - Number(b));
      return list.length > 1 ? [[k, list]] : [];
    }));
  }
  /** Welcher Wert gilt, wenn keiner angegeben ist. */
  static usual = (values: string[]) => values.find((v) => USUAL.test(v)) ?? values[0];

  /** Modell samt allem, was es von seinen Vorlagen erbt. */
  model(name: string, depth = 0): Promise<Json | null> {
    const [ns, path] = split(name), key = `${ns}:${path}`;
    let m = this.models.get(key);
    if (!m) this.models.set(key, (m = (async () => {
      const own = (await this.source.json(`${ns}/models/${path}.json`))[0];
      if (!isObj(own) || depth > 30) return null;
      const parent = typeof own.parent === 'string' && !own.parent.includes('builtin/') ? await this.model(own.parent, depth + 1) : null;
      const builtin = typeof own.parent === 'string' ? own.parent.match(/builtin\/(\w+)$/)?.[1] : undefined;
      return {
        elements: own.elements ?? parent?.elements, textures: { ...(parent?.textures as Json), ...(isObj(own.textures) ? own.textures : {}) },
        display: { ...(parent?.display as Json), ...(isObj(own.display) ? own.display : {}) }, builtin: builtin ?? parent?.builtin, overrides: own.overrides,
      };
    })()));
    return m;
  }

  /** null = das Spiel kennt den Block nicht. Ohne Flächen zeichnet das Spiel ihn anders, etwa Truhen. */
  async bake(id: string, props: Props): Promise<Parts | null> {
    const states = await this.states(id);
    if (!states.length) return null;
    for (const s of states) {
      const picked = pickModels(s, props);
      if (!picked.length) continue;
      const parts = await Promise.all(picked.map((list) => Promise.all(list.map(async (c) => ({ weight: c.weight, quads: this.quads(await this.model(c.model), c, (i) => gameTint(split(id)[1], props, i)) })))));
      return parts.filter((p) => p.some((v) => v.quads.length));
    }
    return [];
  }

  /** Bild hinter einem Verweis wie „#side“. */
  texture(model: Json | null, ref: unknown): { tex: string; sheer: boolean } | null {
    const textures = (model?.textures ?? {}) as Json;
    let v = ref, sheer = false;
    for (let i = 0; i < 20; i++) {
      if (isObj(v)) { sheer ||= v.force_translucent === true; v = v.sprite; }
      if (typeof v !== 'string') return null;
      if (v[0] !== '#') { const [ns, path] = split(v), tex = ns === 'minecraft' ? path : `${ns}:${path}`; return this.source.has(tex) ? { tex, sheer } : null; }
      v = textures[v.slice(1)];
    }
    return null;
  }

  quads(model: Json | null, c: { x: number; y: number; z: number; lock: boolean }, tintOf: (index: number) => Tint | undefined): Quad[] {
    const out: Quad[] = [], textures = (model?.textures ?? {}) as Json;
    const spin = (p: number[]) => around(p, [8, 8, 8], (v) => turn(turn(turn(v, 2, -c.z), 0, -c.x), 1, -c.y));
    for (const e of Array.isArray(model?.elements) ? model.elements : []) {
      const from = isObj(e) && nums(e.from, 3), to = isObj(e) && nums(e.to, 3);
      if (!from || !to || !isObj(e.faces)) continue;
      const rotate = elementTurn(e.rotation);
      for (const side of SIDE_NAMES) {
        const f = e.faces[side];
        if (!isObj(f)) continue;
        const ref = typeof f.texture === 'string' ? this.texture(model, f.texture[0] === '#' ? f.texture : textures[f.texture] ? `#${f.texture}` : f.texture) : null;
        if (!ref) continue;
        const flat = CORNERS[side].map((k) => k.map((b, i) => (b ? to[i] : from[i]))), own = nums(f.uv, 4), by = (Number(f.rotation) || 0) / 90;
        let uv = own ? flat.map((_, i) => { const k = (i + by + 4) % 4; return [k === 0 || k === 1 ? own[0] : own[2], k === 0 || k === 3 ? own[1] : own[3]]; }) : flat.map((_, i) => project(side, flat[(i + by + 4) % 4]));
        const turned = flat.map(rotate), p = turned.map(spin), n = normal(p);
        if (!n) continue;
        if (c.lock) uv = locked(side, flat, uv, flat.map(spin));
        const tint = typeof f.tintindex === 'number' ? tintOf(f.tintindex) : undefined;
        const quad: Quad = { p: p.flat().map((v) => tidy(v / 16)), uv: uv.flat().map((v) => Math.min(1, Math.max(0, v / FACE_SIZE))), n, tex: { tex: ref.tex, ...(tint && { tint }) }, lit: Number(e.light_emission) > 0, sheer: ref.sheer };
        // Zwei Bilder auf derselben Fläche, wie beim Rand des Grasblocks, werden zu einem.
        const under = out.find((q) => !q.tex.over && q.p.every((v, i) => Math.abs(v - quad.p[i]) < 1e-5) && q.uv.every((v, i) => Math.abs(v - quad.uv[i]) < 1e-5));
        if (under) { if (under.tex.tex !== quad.tex.tex || under.tex.tint !== tint) under.tex = { ...under.tex, over: quad.tex }; } else out.push(quad);
      }
    }
    return out;
  }
}
const tidy = (v: number) => { const r = Math.round(v * 16) / 16; return Math.abs(v - r) < 1e-5 ? r : v; };
function normal(p: number[][]): Vec3 | null {
  const a = p[2].map((v, i) => v - p[0][i]), b = p[3].map((v, i) => v - p[1][i]), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n);
  return l < 1e-6 ? null : (n.map((v) => { const x = v / l; return Math.abs(x) < 1e-6 ? 0 : x; }) as Vec3);
}
/** „uvlock“: Das Bild bleibt beim Drehen des Blocks zur Welt ausgerichtet. */
function locked(side: Side, flat: number[][], uv: number[][], spun: number[][]): number[][] {
  const n = normal(spun);
  if (!n) return uv;
  const to = SIDE_NAMES[n[1] < -0.9 ? 0 : n[1] > 0.9 ? 1 : n[2] < -0.9 ? 2 : n[2] > 0.9 ? 3 : n[0] < -0.9 ? 4 : 5];
  const spin = ([u, v]: number[], k: number): number[] => { let [a, b] = [u - 8, v - 8]; for (let i = 0; i < k; i++) [a, b] = [-b, a]; return [a + 8, b + 8]; };
  for (let k = 0; k < 4; k++) if (flat.every((p, i) => { const a = spin(project(side, p), k), b = project(to, spun[i]); return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4; })) return uv.map((p) => spin(p, k));
  return uv;
}

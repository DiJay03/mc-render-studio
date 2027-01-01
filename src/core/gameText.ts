import type { Nbt } from './nbt';
import { blankImage, type PixelImage } from './pixels';
import type { Env, Panel } from './shapes';

/** Ein Stück Text mit einheitlichem Aussehen. `k` = Schlüssel der Übersetzung, wenn das Spiel den Text selbst kennt. */
export interface Run { t: string; k?: string; c?: string; b?: 1; i?: 1; u?: 1; s?: 1; f?: string }
type Style = Omit<Run, 't' | 'k'>;
const NAMED: Record<string, string> = {
  black: '#000000', dark_blue: '#0000aa', dark_green: '#00aa00', dark_aqua: '#00aaaa', dark_red: '#aa0000', dark_purple: '#aa00aa', gold: '#ffaa00', gray: '#aaaaaa', dark_gray: '#555555', blue: '#5555ff', green: '#55ff55', aqua: '#55ffff', red: '#ff5555', light_purple: '#ff55ff', yellow: '#ffff55', white: '#ffffff',
};
const CODES = Object.values(NAMED), MAX_TEXT = 20000;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);

/** §-Codes im Text wirken wie in alten Versionen. */
function coded(text: string, style: Style): Run[] {
  const out: Run[] = [], parts = text.split('§');
  let now = style;
  parts.forEach((part, n) => {
    if (n) {
      const k = part[0]?.toLowerCase(), color = CODES['0123456789abcdef'.indexOf(k ?? '-')];
      now = color && k ? { c: color, ...(style.f && { f: style.f }) } : k === 'r' ? style : { ...now, ...(k === 'l' ? { b: 1 } : k === 'o' ? { i: 1 } : k === 'n' ? { u: 1 } : k === 'm' ? { s: 1 } : {}) };
      part = part.slice(1);
    }
    if (part) out.push({ ...now, t: part });
  });
  return out;
}
function runs(v: unknown, from: Style, depth: number): Run[] {
  if (depth > 32) return [];
  if (typeof v === 'string' || typeof v === 'number') return coded(String(v), from);
  if (Array.isArray(v)) { const head = isObj(v[0]) ? styled(v[0], from) : from; return v.flatMap((x, i) => runs(x, i ? head : from, depth + 1)); }
  if (!isObj(v)) return [];
  const style = styled(v, from), own = v.text ?? v[''] ?? '';
  const first = typeof v.translate === 'string' ? [{ ...style, t: typeof v.fallback === 'string' ? v.fallback : v.translate, k: v.translate }] : runs(own, style, depth + 1);
  return [...first, ...(Array.isArray(v.extra) ? v.extra.flatMap((x) => runs(x, style, depth + 1)) : [])];
}
function styled(v: Obj, from: Style): Style {
  const out: Style = { ...from }, c = typeof v.color === 'string' ? NAMED[v.color] ?? (/^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : undefined) : undefined;
  if (c) out.c = c;
  for (const [key, short] of [['bold', 'b'], ['italic', 'i'], ['underlined', 'u'], ['strikethrough', 's']] as const) if (v[key] !== undefined) { if (v[key] === true || v[key] === 1 || v[key] === 'true') out[short] = 1; else delete out[short]; }
  if (typeof v.font === 'string') out.f = v.font;
  return out;
}
/** Textbaustein aus NBT: als Text mit JSON (bis 1.21.4) oder direkt verschachtelt. */
export function readText(v: Nbt | undefined): Run[] {
  let value: unknown = v;
  if (typeof v === 'string' && /^\s*["[{]/.test(v)) try { value = JSON.parse(v); } catch { /* dann ist es gewöhnlicher Text */ }
  const out: Run[] = [];
  let left = MAX_TEXT;
  for (const r of runs(value, {}, 0)) { if (left <= 0) break; out.push({ ...r, t: r.t.slice(0, left) }); left -= r.t.length; }
  return out;
}

interface Glyph { image: PixelImage | null; uv: [number, number, number, number]; width: number; height: number; /** Oberkante über der Grundlinie */ ascent: number; advance: number }
type Font = Map<string, Glyph>;
const fonts = new WeakMap<Env, Map<string, Promise<Font>>>();
/** Schriften eines Packs; das oberste Pack gewinnt je Zeichen. Nur Bildschriften und Abstände, keine TTF-Dateien. */
function fontOf(env: Env, id: string): Promise<Font> {
  const all = fonts.get(env) ?? new Map<string, Promise<Font>>();
  fonts.set(env, all);
  let f = all.get(id);
  if (!f) all.set(id, (f = load(env, id, new Set())));
  return f;
}
async function load(env: Env, id: string, seen: Set<string>): Promise<Font> {
  const out: Font = new Map(), i = id.indexOf(':'), ns = i < 0 ? 'minecraft' : id.slice(0, i), name = id.slice(i + 1);
  if (seen.has(`${ns}:${name}`)) return out;
  seen.add(`${ns}:${name}`);
  const providers = (await env.json(`${ns}/font/${name}.json`)).flatMap((file) => (isObj(file) && Array.isArray(file.providers) ? file.providers : [])).filter(isObj), texOf = (p: Obj) => String(p.file).replace(/^minecraft:/, '').replace(/\.png$/, '');
  const images = await Promise.all(providers.map((p) => (String(p.type).endsWith('bitmap') && env.has(texOf(p)) ? env.face({ tex: texOf(p) }) : null)));
  for (const [n, p] of providers.entries()) {
    if (isObj(p.filter) && p.filter.uniform === true) continue;
    const type = String(p.type).replace('minecraft:', '');
    if (type === 'reference') for (const [c, g] of await load(env, String(p.id), seen)) if (!out.has(c)) out.set(c, g);
    if (type === 'space' && isObj(p.advances)) for (const [c, n] of Object.entries(p.advances)) if (!out.has(c)) out.set(c, { image: null, uv: [0, 0, 0, 0], width: 0, height: 0, ascent: 0, advance: Number(n) || 0 });
    if (type === 'bitmap' && typeof p.file === 'string' && Array.isArray(p.chars)) {
      const rows = p.chars.map((r) => [...String(r)]), cols = Math.max(1, ...rows.map((r) => r.length)), image = images[n];
      if (!image) continue;
      const w = Math.floor(image.width / cols), h = Math.floor(image.height / rows.length), height = Number(p.height ?? 8), scale = height / h;
      rows.forEach((row, y) => row.forEach((c, x) => {
        if (c === '\0' || out.has(c)) return;
        let used = 0;
        for (let px = w - 1; px >= 0 && !used; px--) for (let py = 0; py < h; py++) if (image.data[((y * h + py) * image.width + x * w + px) * 4 + 3]) { used = px + 1; break; }
        out.set(c, { image, uv: [(x * w) / image.width, (y * h) / image.height, ((x + 1) * w) / image.width, ((y + 1) * h) / image.height], width: w * scale, height, ascent: Number(p.ascent) || 0, advance: Math.floor(0.5 + used * scale) + 1 });
      }));
    }
  }
  return out;
}

interface Letter { glyph: Glyph; run: Run; char: string }
const advance = (l: Letter) => l.glyph.advance + (l.run.b ? 1 : 0);
const lineWidth = (l: Letter[]) => l.reduce((s, x) => s + advance(x), 0);

/** Zeilen mit fertigen Zeichen, umbrochen an Leerstellen. */
async function lines(env: Env, text: Run[], limit: number): Promise<Letter[][]> {
  const out: Letter[][] = [[]], lang = text.some((r) => r.k) ? ((await env.json('minecraft/lang/en_us.json'))[0] as Record<string, string> | undefined) : undefined;
  for (const run of text) {
    const font = await fontOf(env, run.f ?? 'default'), known = run.k ? lang?.[run.k] : undefined;
    for (const char of typeof known === 'string' ? known : run.t) {
      if (char === '\n') { out.push([]); continue; }
      if (char === '\r') continue;
      let glyph = font.get(char);
      if (!glyph) { const own = char === ' ' ? null : env.glyph?.(char); glyph = own ? { image: own, uv: [0, 0, 1, 1], width: own.width / 2, height: own.height / 2, ascent: 7, advance: own.width / 2 + 1 } : { image: null, uv: [0, 0, 0, 0], width: 0, height: 0, ascent: 0, advance: 4 }; font.set(char, glyph); }
      let line = out[out.length - 1];
      line.push({ glyph, run, char });
      while (line.length > 1 && lineWidth(line) > limit) {
        const space = line.map((l) => l.char).lastIndexOf(' ', line.length - 2), cut = space > 0 ? space : line.length - 1;
        out[out.length - 1] = line.slice(0, cut);
        out.push((line = line.slice(space > 0 ? cut + 1 : cut)));
      }
    }
  }
  return out;
}

const WHITE: PixelImage = { width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) };
const fills = new Map<number, PixelImage>();
/** Ein Bildpunkt in der Farbe ARGB. */
function fill(argb: number): PixelImage {
  let f = fills.get(argb);
  if (!f) { f = blankImage(1, 1); f.data.set([(argb >> 16) & 255, (argb >> 8) & 255, argb & 255, (argb >>> 24) & 255]); fills.set(argb, f); }
  return f;
}
const channels = (c: string): [number, number, number] => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
/** Rechteck in Schriftpixeln: x nach rechts, y nach unten, z zum Betrachter. */
const rect = (image: PixelImage, x0: number, y0: number, x1: number, y1: number, z: number, uv = [0, 0, 1, 1], color?: [number, number, number], lean: [number, number] = [0, 0]): Panel =>
  ({ image, p: [x0 + lean[1], -y1, z, x1 + lean[1], -y1, z, x1 + lean[0], -y0, z, x0 + lean[0], -y0, z], uv: [uv[0], uv[3], uv[2], uv[3], uv[2], uv[1], uv[0], uv[1]], color });

export interface TextLook { limit: number; lineHeight: number; align: 'left' | 'center' | 'right'; color: string; shadow?: boolean; /** ARGB */ background?: number; /** Randfarbe leuchtender Schilder */ outline?: string; maxLines?: number }
/** Zeichnet Text in Schriftpixeln, mit der linken oberen Ecke bei (0, 0). */
export async function textPanels(env: Env, text: Run[], look: TextLook): Promise<{ panels: Panel[]; width: number; height: number; widths: number[] }> {
  const all = (await lines(env, text, look.limit)).slice(0, look.maxLines ?? 400), widths = all.map(lineWidth), width = Math.max(0, ...widths), height = all.length * look.lineHeight, panels: Panel[] = [];
  if (look.background !== undefined && look.background >>> 24) panels.push(rect(fill(look.background), -1, -1, width, height, 0));
  all.forEach((line, n) => {
    const top = n * look.lineHeight;
    let x = look.align === 'left' ? 0 : look.align === 'right' ? width - widths[n] : width / 2 - widths[n] / 2;
    for (const l of line) {
      const { glyph: g, run } = l, color = run.c ?? look.color, step = advance(l), y = top + 7 - g.ascent;
      const stamp = (dx: number, dy: number, z: number, c: string, dim = 1) => {
        const tone = channels(c).map((v) => v * dim) as [number, number, number], lean: [number, number] = run.i ? [1 - 0.25 * (7 - g.ascent), 1 - 0.25 * (7 - g.ascent + g.height)] : [0, 0];
        if (g.image) for (const b of run.b ? [0, 1] : [0]) panels.push(rect(g.image, x + dx + b, y + dy, x + dx + b + g.width, y + dy + g.height, z + b * 0.01, g.uv, tone, lean));
        if (run.s) panels.push(rect(WHITE, x + dx - 1, top + dy + 3.5, x + dx + step, top + dy + 4.5, z + 0.03, undefined, tone));
        if (run.u) panels.push(rect(WHITE, x + dx - 1, top + dy + 8, x + dx + step, top + dy + 9, z + 0.03, undefined, tone));
      };
      if (look.outline) for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) if (dx || dy) stamp(dx, dy, 0.1, look.outline);
      if (look.shadow) stamp(1, 1, 0.2, color, 0.25);
      stamp(0, 0, 0.4, color);
      x += step;
    }
  });
  return { panels, width, height, widths };
}

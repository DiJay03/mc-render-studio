import type { Field, PropValue } from './nodes';
import type { Preset } from './preset';
import { rgb } from './pixels';
import type { OverlayMode, SkinPixels } from './skin';

/** Bewegliches Gesicht auf der Vorderseite des Kopfes: einfarbige Rechtecke im Raster halber Skin-Pixel.
 *  Maße in Skin-Pixeln: x von links nach rechts, y von oben nach unten, je 0–8, so wie man die Figur von vorn sieht.
 *  Ihr rechtes Auge ist also links im Bild. */
type Props = Record<string, PropValue>;
type RGB = number[];

const on = (p: Props) => !!p.faceOn, own = (p: Props) => on(p) && !!p.faceOwn, mouth = (p: Props) => on(p) && !!p.mouthOn;
const number = (key: string, label: string, def: number, min: number, max: number, step: number, unit: string, showIf: Field['showIf'] = on): Field => ({ key, label, kind: 'number', default: def, min, max, step, unit, showIf });
const color = (key: string, label: string, def: string): Field => ({ key, label, kind: 'color', default: def, showIf: own });
const corner = (key: string, label: string): Field => ({ key, label, kind: 'choice', default: 'none', options: [{ value: 'none', label: 'Gerade' }, { value: 'up', label: 'Nach oben' }, { value: 'down', label: 'Nach unten' }], showIf: mouth });

export const EYE_FIELDS: Field[] = [
  number('lookX', 'Blick seitlich', 0, -100, 100, 50, '%'), number('lookY', 'Blick hoch/runter', 0, -50, 50, 50, '%'),
  number('shutR', 'Lid rechts zu', 0, 0, 100, 50, '%'), number('shutL', 'Lid links zu', 0, 0, 100, 50, '%'),
];
export const MOUTH_FIELDS: Field[] = [
  { key: 'mouthOn', label: 'Mund zeichnen', kind: 'bool', default: true, showIf: on },
  number('mouthWide', 'Breite', 2, 0.5, 6, 0.5, 'px', mouth), number('mouthTall', 'Höhe', 0.5, 0.5, 3, 0.5, 'px', mouth),
  number('mouthSide', 'Seitlich', 0, -2, 2, 0.25, 'px', mouth), number('mouthUp', 'Hoch/runter', 0, -1.5, 1.5, 0.5, 'px', mouth),
  corner('cornerR', 'Winkel rechts'), corner('cornerL', 'Winkel links'),
];
export const COLOR_FIELDS: Field[] = [
  { key: 'faceOwn', label: 'Eigene Farben', kind: 'bool', default: false, showIf: on },
  color('faceSkin', 'Lider und Haut', '#d99a6c'), color('faceWhite', 'Augenweiß', '#ffffff'), color('faceIris', 'Augenfarbe', '#2c6fb5'), color('faceMouth', 'Mund', '#b06a4a'), color('faceHair', 'Haare', '#4a2b1a'),
];
/** So viele Felder hat das Malfeld je Seite; ein Feld ist ein viertel Skin-Pixel. */
export const DRAW_SIZE = 32;
const BLANK = '.'.repeat(DRAW_SIZE * DRAW_SIZE);
/** Ein Zeichen je Feld: `s` Haut, `w` Augenweiß, `p` Pupille, `m` Mund, `h` Haare, `l` geschlossenes Lid, `A`–`Z` eigene Farbe aus `faceInks`, `.` nicht bemalt. Leer = nichts gemalt. */
const DRAW: Field = { key: 'faceDraw', label: 'Gemaltes', kind: 'text', default: '', max: BLANK.length, showIf: () => false };
/** Eigene Farben zum Malen, durch Kommas getrennt. */
const INKS: Field = { key: 'faceInks', label: 'Malfarben', kind: 'text', default: '', max: 26 * 8, showIf: () => false };
/** Bis Version 2.2 war das Feld halb so fein. */
const readDrawing = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[.swpmhlA-Z]+$/.test(v)) return '';
  if (v.length === BLANK.length) return v === BLANK ? '' : v;
  return v.length === 256 ? Array.from({ length: BLANK.length }, (_, i) => v[(i >> 6) * 16 + ((i % DRAW_SIZE) >> 1)]).join('') : '';
};
const readInks = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-f]{6}(,#[0-9a-f]{6}){0,25}$/.test(v) ? v : '');
export const drawingOf = (p: Props) => readDrawing(p.faceDraw) || BLANK;
export const inksOf = (p: Props) => { const t = readInks(p.faceInks); return t ? t.split(',') : []; };
/** Malt Felder an. Ist nichts mehr bemalt, bleibt der Text leer. */
export const paintCells = (drawing: string, cells: number[], ch: string) => {
  const out = [...drawing];
  for (const i of cells) if (i >= 0 && i < out.length) out[i] = ch;
  return out.every((c) => c === '.') ? '' : out.join('');
};
/** Felder über den Augen einer Seite (0 = im Bild links, also ihr rechtes), so wie sie im Skin liegen. */
export const eyeCells = (map: string, side: 0 | 1): number[] => [...map].flatMap((ch, i) => ((ch === 'w' || ch === 'p') && (i % 8 > 3 ? 1 : 0) === side
  ? Array.from({ length: 16 }, (_, n) => ((i >> 3) * 4 + (n >> 2)) * DRAW_SIZE + (i % 8) * 4 + (n % 4)) : []));
/** Ein geschlossenes Lid ist etwas dunkler als die Haut ringsum, unten liegen die Wimpern. */
export const lidTone = (c: RGB, lash = false): RGB => c.map((v, i) => v * (lash ? [0.5, 0.42, 0.4][i] : [0.9, 0.86, 0.84][i]));
export const lidColor = (skin: string) => hex(lidTone(rgb(skin)));
/** Felder eines Pinselstrichs von `from` nach `to`, in Einheiten des Pinsels (1, 2 oder 4 Felder breit), ohne Lücken. */
export const strokeCells = (from: [number, number], to: [number, number], brush: number) => strokeIn(from, to, brush, DRAW_SIZE, DRAW_SIZE);
/** Dasselbe auf einem Malfeld beliebiger Größe. */
export function strokeIn(from: [number, number], to: [number, number], brush: number, wide: number, high: number): number[] {
  const steps = Math.max(1, Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])), out = new Set<number>();
  for (let i = 0; i <= steps; i++) {
    const [bx, by] = [0, 1].map((a) => Math.round(from[a] + ((to[a] - from[a]) * i) / steps) * brush);
    for (let y = by; y < by + brush; y++) for (let x = bx; x < bx + brush; x++) if (x >= 0 && y >= 0 && x < wide && y < high) out.add(y * wide + x);
  }
  return [...out];
}
/** Sucht einen Platz für eine eigene Farbe. Schon Gemaltes behält seine; ungenutzte Plätze werden wieder frei. */
export function inkFor(p: Props, color: string, current: string, drawing = drawingOf(p)): { ch: string; faceInks: string } | null {
  const inks = inksOf(p), used = new Set(drawing), letter = (i: number) => String.fromCharCode(65 + i), known = inks.indexOf(color);
  if (known >= 0) return { ch: letter(known), faceInks: inks.join() };
  const now = current.charCodeAt(0) - 65, free = now >= 0 && now < inks.length && !used.has(current) ? now : inks.length < 26 ? inks.length : inks.findIndex((_, i) => !used.has(letter(i)));
  if (free < 0) return null;
  inks[free] = color;
  return { ch: letter(free), faceInks: inks.join() };
}

const EXPRESSION = [...EYE_FIELDS, ...MOUTH_FIELDS, DRAW, INKS];
export const FACE_FIELDS: Field[] = [
  { key: 'faceOn', label: 'Mimik', kind: 'bool', default: false },
  /** 64 Zeichen, siehe `detectFace`. Leer = selbst erkennen. */
  { key: 'faceMap', label: 'Gesichtspixel', kind: 'text', default: '', max: 64, showIf: () => false },
  ...EXPRESSION, ...COLOR_FIELDS,
];
export const FACE_KEYS = new Set(FACE_FIELDS.map((f) => f.key));

export type Expression = Record<string, PropValue>;
const NEUTRAL = Object.fromEntries(EXPRESSION.map((f) => [f.key, f.default])) as Expression;
export const expressionOf = (p: Props): Expression => Object.fromEntries(EXPRESSION.map((f) => [f.key, p[f.key] ?? f.default]));
const face = (name: string, over: Expression = {}): Preset<Expression> => ({ name, value: { ...NEUTRAL, ...over } });
export const BUILTIN_EXPRESSIONS: Preset<Expression>[] = [
  face('Neutral'),
  face('Schmunzeln', { shutR: 50, shutL: 50, mouthUp: -0.5, cornerL: 'up' }),
  face('Pfeifen', { shutR: 50, shutL: 50, mouthWide: 0.5, mouthSide: -0.5, mouthUp: -0.5 }),
  face('Skeptisch', { shutR: 50, lookX: 100, lookY: -50, mouthUp: 0.5 }),
  face('Erstaunt', { lookX: -100, lookY: -50, mouthTall: 2, mouthUp: 0.5 }),
  face('Abwartend', { lookX: -100, lookY: -50, mouthWide: 3 }),
  face('Blick nach unten', { lookY: -50, mouthUp: 0.5 }),
  face('Reden', { mouthTall: 1.5 }),
  face('Lächeln', { cornerR: 'up', cornerL: 'up' }),
  face('Breites Lächeln', { mouthWide: 3, cornerR: 'up', cornerL: 'up' }),
  face('Lachen', { shutR: 100, shutL: 100, mouthWide: 3, mouthTall: 1, cornerR: 'up', cornerL: 'up' }),
  face('Jubeln', { mouthWide: 3, mouthTall: 1.5, cornerR: 'up', cornerL: 'up' }),
  face('Schiefes Grinsen', { shutR: 50, mouthWide: 3, cornerR: 'up' }),
  face('Zwinkern', { shutL: 100, cornerL: 'up' }),
  face('Traurig', { shutR: 50, shutL: 50, cornerR: 'down', cornerL: 'down' }),
  face('Enttäuscht', { lookY: -50, mouthWide: 3, cornerR: 'down', cornerL: 'down' }),
  face('Genervt', { shutR: 50, shutL: 50, lookX: 100, mouthWide: 1.5, cornerR: 'down' }),
  face('Misstrauisch', { shutL: 50, lookX: -100, mouthWide: 1.5, mouthSide: -0.5 }),
  face('Seitenblick', { lookX: 100, mouthWide: 1.5, mouthSide: 0.5 }),
  face('Blick nach oben', { lookY: 50, mouthWide: 1 }),
  face('Oh', { mouthWide: 1, mouthTall: 1 }),
  face('Rufen', { mouthWide: 3, mouthTall: 2, mouthUp: 0.5 }),
  face('Müde', { shutR: 50, shutL: 50, mouthWide: 1 }),
  face('Gähnen', { shutR: 100, shutL: 100, mouthWide: 1.5, mouthTall: 2, mouthUp: 0.5 }),
  face('Augen zu', { shutR: 100, shutL: 100 }),
];
/** Prüft fremde Daten (Speicher, importierte Datei). Fehlendes wird neutral. */
export function readExpressions(data: unknown): Preset<Expression>[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((e) => {
    if (typeof e?.name !== 'string' || !e.name.trim() || typeof e.value !== 'object' || !e.value || !EXPRESSION.some((f) => f.key in e.value)) return [];
    const value = Object.fromEntries(EXPRESSION.map((f): [string, PropValue] => {
      const v = e.value[f.key];
      if (f.kind === 'number') return [f.key, Number.isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : f.default];
      if (f.kind === 'choice') return [f.key, f.options.some((o) => o.value === v) ? v : f.default];
      if (f.kind === 'text') return [f.key, f.key === 'faceDraw' ? readDrawing(v) : readInks(v)];
      return [f.key, typeof v === 'boolean' ? v : f.default];
    }));
    return [{ name: e.name.trim(), value }];
  });
}
export function mirrorExpression(p: Props): Expression {
  const e = expressionOf(p);
  const flip = (v: PropValue) => -(v as number) || 0;
  return { ...e, lookX: flip(e.lookX), mouthSide: flip(e.mouthSide), shutR: e.shutL, shutL: e.shutR, cornerR: e.cornerL, cornerL: e.cornerR, faceDraw: readDrawing(e.faceDraw).replace(/.{32}/g, (row) => [...row].reverse().join('')) };
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luma = (c: RGB) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const isWhite = (c: RGB) => luma(c) > 165 && Math.max(...c) - Math.min(...c) < 45;
const average = (list: RGB[]) => [0, 1, 2].map((i) => list.reduce((s, c) => s + c[i], 0) / list.length);
const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

/** Farbe an einer Stelle des Gesichts, so wie man sie sieht: deckende Pixel der zweiten Schicht zählen mit. */
const reader = (skin: SkinPixels, overlay: boolean) => {
  const k = skin.size / 64;
  const px = (u: number, x: number, y: number) => { const i = (Math.min(8 * k - 1, Math.max(0, Math.floor(y * k + 1e-6))) + 8 * k) * skin.size + u * k + Math.min(8 * k - 1, Math.max(0, Math.floor(x * k + 1e-6))); return skin.data.subarray(i * 4, i * 4 + 4); };
  const top = (x: number, y: number) => overlay && px(40, x, y)[3] > 250;
  return { top, at: (x: number, y: number): RGB => [...px(top(x, y) ? 40 : 8, x, y)].slice(0, 3), base: (x: number, y: number): RGB => [...px(8, x, y)].slice(0, 3) };
};
/** Gesicht in 8 × 8 Farben, zeilenweise von oben. HD-Skins werden gemittelt. */
export function frontColors(skin: SkinPixels, overlay: boolean): RGB[] {
  const k = skin.size / 64, { at } = reader(skin, overlay);
  return Array.from({ length: 64 }, (_, i) => average(Array.from({ length: k * k }, (_, n) => at((i % 8) + ((n % k) + 0.5) / k, Math.floor(i / 8) + (Math.floor(n / k) + 0.5) / k))));
}
/** Häufigste Farbe der unteren Gesichtshälfte; ähnliche Töne zählen zusammen. */
function skinTone(c: RGB[]): RGB {
  const area = c.map((_, i) => i).filter((i) => i >= 24);
  let best: RGB = c[36], most = -1;
  for (const i of area) {
    const near = area.filter((j) => dist(c[i], c[j]) < 32);
    // Die Mitte zählt mehr als der Rand mit Haaren und Kragen.
    const n = near.reduce((s, j) => s + (j % 8 > 1 && j % 8 < 6 ? 1.5 : 1), 0) - (isWhite(c[i]) ? 4 : 0);
    if (n > most) { most = n; best = average(near.map((j) => c[j])); }
  }
  return best;
}
const hairTone = (c: RGB[]) => average(c.slice(0, 8));

/** Sucht Augen und Mund. Ein Zeichen je Pixel: `w` Augenweiß, `p` Pupille, `m` Mund, `.` nichts davon. */
export function detectFace(c: RGB[]): string {
  const map = Array<string>(64).fill('.'), skin = skinTone(c), hair = hairTone(c), at = (x: number, y: number) => c[y * 8 + x];
  const odd = (a: RGB) => Math.min(1, Math.max(0, (dist(a, skin) - 18) / 90));
  let best: { x: number; y: number; w: number; score: number } | null = null;
  for (let y = 2; y < 7; y++) for (let w = 1; w <= 3; w++) for (let x = 0; x + w <= 4; x++) {
    const xs = Array.from({ length: w }, (_, i) => x + i), left = xs.map((i) => at(i, y)), mirrored = xs.map((i) => at(7 - i, y)), shifted = xs.map((i) => at(8 - 2 * x - w + i, y));
    const both = [...left, ...mirrored];
    if (Math.min(...both.map(odd)) < 0.08) continue;
    const contrast = both.reduce((s, a) => s + odd(a), 0) / both.length;
    const whites = both.filter(isWhite).length, pair = whites > 0 && whites < both.length;
    const uneven = Math.min(...[mirrored, shifted].map((o) => o.reduce((s, a, i) => s + dist(a, left[i]), 0) / w)) / 150;
    // Haare neben oder über dem Auge sind keine Augen.
    const hairy = both.filter((a) => dist(a, hair) < 28 && !isWhite(a)).length / both.length;
    const free = (x + w > 3 || odd(at(x + w, y)) < 0.25 ? 0.25 : 0) + (x === 0 || odd(at(x - 1, y)) < 0.25 ? 0.15 : 0);
    const score = contrast + (pair ? 0.9 : 0) + (w === 2 ? 0.2 : w === 3 ? -0.1 : 0) + free - Math.min(1, uneven) - hairy * (pair ? 0.3 : 0.9) - Math.abs(y - 4) * 0.12 - (x === 0 ? 0.15 : 0);
    if (score > (best?.score ?? 0.55)) best = { x, y, w, score };
  }
  let bottom = 4;
  if (best) {
    const { x, y, w } = best, cols = Array.from({ length: w }, (_, i) => [x + i, 7 - x - i]).flat();
    // Zwei Pixel hohe Augen: Die Nachbarzeile muss auf beiden Seiten zu denselben Augen gehören.
    const rows = [y];
    // Eine durchgehende Haarzeile gehört nicht dazu, auch wenn die Pupillen so dunkel sind wie die Haare.
    for (const n of [y + 1, y - 1]) if (rows.length < 2 && n > 1 && n < 7 && Math.min(dist(at(3, n), hair), dist(at(4, n), hair)) >= 28) {
      const same = cols.filter((i) => dist(at(i, n), at(i, y)) < 40 || (isWhite(at(i, n)) && isWhite(at(i, y)))).length;
      if (same >= cols.length * 0.5 && cols.every((i) => odd(at(i, n)) > 0.08)) rows.push(n);
    }
    const cells = rows.flatMap((r) => cols.map((i) => r * 8 + i));
    // Eine Strähne vor nur einem Auge bleibt, wo sie ist.
    const strand = (i: number) => { const m = (i >> 3) * 8 + 7 - (i % 8); return !isWhite(c[i]) && dist(c[i], hair) < 28 && dist(c[i], c[m]) > 40; };
    for (const i of cells) if (!strand(i)) map[i] = isWhite(c[i]) ? 'w' : 'p';
    if (cells.every((i) => map[i] === 'w')) for (const i of cells) if (luma(c[i]) < Math.max(...cells.map((j) => luma(c[j]))) - 20) map[i] = 'p';
    bottom = Math.max(...rows);
  }
  let mouth: { cells: number[]; score: number } | null = null;
  for (let y = bottom + 1; y < 8; y++) for (const xs of [[3, 4], [2, 3, 4, 5]]) {
    const list = xs.map((x) => at(x, y)), side = xs.length === 2 ? [at(2, y), at(5, y)] : [at(1, y), at(6, y)];
    // Gegen die Nachbarn verglichen, damit ein Bart nicht als Mund gilt.
    const stands = Math.min(...list.map((a) => Math.min(...side.map((s) => dist(a, s)))));
    if (stands < 14 || Math.max(...list.map((a) => dist(a, list[0]))) > 90) continue;
    const score = Math.min(1, stands / 80) + (xs.length === 4 ? 0.35 : 0) - (y === bottom + 1 ? 0.5 : 0) - (y === 7 ? 0.2 : 0);
    if (score > (mouth?.score ?? -1)) mouth = { cells: xs.map((x) => y * 8 + x), score };
  }
  mouth?.cells.forEach((i) => { map[i] = 'm'; });
  return map.join('');
}
export const isFaceMap = (s: unknown): s is string => typeof s === 'string' && /^[.wpmb]{64}$/.test(s);
export const faceMapOf = (p: Props, colors: RGB[]) => (isFaceMap(p.faceMap) ? p.faceMap.replace(/b/g, '.') : detectFace(colors));

/** Haut unter Augen und Mund, dazu alle Farben, mit denen gezeichnet wird. */
function palette(c: RGB[], map: string, below = c) {
  const tone = skinTone(below);
  const fill = below.map((v, i) => (map[i] === '.' ? v : null));
  // Hautton aus den Nachbarn, so läuft die Schattierung des Skins unter den Lidern weiter.
  for (let round = 0; round < 6 && fill.includes(null); round++) {
    const next = [...fill];
    fill.forEach((v, i) => {
      if (v) return;
      const x = i % 8, near = [x > 0 ? i - 1 : -1, x < 7 ? i + 1 : -1, i - 8, i + 8].map((j) => fill[j]).filter((n): n is RGB => !!n && dist(n, tone) < 45);
      if (near.length) next[i] = average(near);
    });
    next.forEach((v, i) => { fill[i] = v; });
  }
  const of = (ch: string) => { const l = c.filter((_, i) => map[i] === ch); return l.length ? average(l) : null; };
  return { fill: fill.map((v) => v ?? tone), tone, white: of('w') ?? [240, 238, 236], iris: of('p') ?? [40, 40, 45], hair: hairTone(c), mouth: of('m') ?? [tone[0] * 0.76, tone[1] * 0.61, tone[2] * 0.55] };
}
/** Die im Skin gefundenen Farben, auch als Startwerte für „Eigene Farben“. */
export function skinFaceColors(skin: SkinPixels, overlay: boolean, map: string): Record<string, string> {
  const p = palette(frontColors(skin, overlay), map, frontColors(skin, false));
  return { faceSkin: hex(p.tone), faceWhite: hex(p.white), faceIris: hex(p.iris), faceMouth: hex(p.mouth), faceHair: hex(p.hair) };
}

interface Spot { color: RGB; /** Stelle im Skin, von der die Farbe stammt; dort liest auch der Leucht-Skin. */ from?: [number, number] }
interface Rect { x0: number; x1: number; y0: number; y1: number }
interface Shape extends Rect { paint: (x: number, y: number) => Spot | null; /** Bleibt auch über Haaren und Bart der zweiten Schicht sichtbar. */ front?: boolean }
export interface FaceArt {
  /** Rasterlinien; zwischen je zweien liegt eine einfarbige Zelle. */
  xs: number[]; ys: number[];
  at: (x: number, y: number) => Spot;
  /** Pixel der zweiten Schicht, die durch das bewegliche Gesicht ersetzt sind. */
  hidden: boolean[];
  /** Gemaltes und Mund, wo sie sonst unter der zweiten Schicht lägen. */
  raised: (Rect & { color: RGB })[];
}

const half = (v: number) => Math.round(v * 2) / 2;
export function buildFace(skin: SkinPixels, overlay: OverlayMode, props: Props): FaceArt | null {
  if (!props.faceOn) return null;
  const e = expressionOf(props), n = (key: string) => e[key] as number, k = skin.size / 64, layered = overlay !== 'off';
  const src = reader(skin, layered), colors = frontColors(skin, layered), map = faceMapOf(props, colors), pal = palette(colors, map, frontColors(skin, false));
  const custom = (key: string) => (props.faceOwn ? rgb(props[key] as string) : null), iris = custom('faceIris'), white = custom('faceWhite');
  const cell = (x: number, y: number) => Math.min(7, Math.floor(y)) * 8 + Math.min(7, Math.floor(x));
  const skinAt = (x: number, y: number): Spot => ({ color: custom('faceSkin') ?? pal.fill[cell(x, y)] });
  const gone = (i: number) => map[i] === 'w' || map[i] === 'p' || (map[i] === 'm' && !!e.mouthOn);

  const shapes: Shape[] = [{ x0: 0, x1: 8, y0: 0, y1: 8, paint: (x, y) => (gone(cell(x, y)) ? skinAt(x, y) : { color: src.base(x, y), from: [x, y] }) }];
  const add = (x0: number, x1: number, y0: number, y1: number, paint: Shape['paint'], front = false) => {
    const [a, b, c, d] = [x0, x1, y0, y1].map((v) => Math.min(8, Math.max(0, v)));
    if (b - a > 1e-3 && d - c > 1e-3) shapes.push({ x0: a, x1: b, y0: c, y1: d, paint, front });
  };

  let eyeEnd = 0;
  for (const side of [0, 1]) {
    const cells = [...map].map((ch, i) => ({ ch, x: i % 8, y: i >> 3 })).filter((c) => (c.ch === 'w' || c.ch === 'p') && (side ? c.x > 3 : c.x < 4));
    if (!cells.length) continue;
    const bounds = (l: typeof cells): Rect => ({ x0: Math.min(...l.map((c) => c.x)), x1: Math.max(...l.map((c) => c.x)) + 1, y0: Math.min(...l.map((c) => c.y)), y1: Math.max(...l.map((c) => c.y)) + 1 });
    const box = bounds(cells), whites = cells.filter((c) => c.ch === 'w'), pupils = cells.filter((c) => c.ch === 'p');
    eyeEnd = Math.max(eyeEnd, box.y1);
    if (whites.length) add(box.x0, box.x1, box.y0, box.y1, (x, y) => {
      const kind = map[cell(x, y)];
      if (kind === '.' || kind === 'm') return null;
      // Hinter der Pupille geht das Weiß des nächsten Pixels weiter.
      const near = kind === 'w' ? null : whites.reduce((a, b) => (Math.abs(b.x + 0.5 - x) + Math.abs(b.y + 0.5 - y) * 1.5 < Math.abs(a.x + 0.5 - x) + Math.abs(a.y + 0.5 - y) * 1.5 ? b : a));
      const from: [number, number] = near ? [near.x + 0.5, near.y + 0.5] : [x, y];
      return { color: white ?? src.at(...from), from };
    });
    if (pupils.length) {
      const p = bounds(pupils), clip = whites.length > 0, sx = n('lookX') / 100, sy = -n('lookY') / 100, h = p.y1 - p.y0;
      // Seitlich bis an den Rand des Auges. Nach unten und oben verschwindet die halbe Pupille hinter dem Rand.
      const dx = clip ? half(sx * (sx > 0 ? box.x1 - p.x1 : p.x0 - box.x0)) : half(sx * 0.5);
      const dy = clip ? half(sy * h + Math.sign(sy) * (sy > 0 ? box.y1 - p.y1 : p.y0 - box.y0)) : half(sy);
      const lim = clip ? box : { x0: 0, x1: 8, y0: 0, y1: 8 };
      for (const c of pupils) add(Math.max(lim.x0, c.x + dx), Math.min(lim.x1, c.x + 1 + dx), Math.max(lim.y0, c.y + dy), Math.min(lim.y1, c.y + 1 + dy), (x, y) => ({ color: iris ?? src.at(x - dx, y - dy), from: [x - dx, y - dy] }));
    }
    const shut = half((box.y1 - box.y0) * (n(side ? 'shutL' : 'shutR') / 100)), pad = whites.length ? 0 : 0.5;
    add(box.x0 - pad, box.x1 + pad, box.y0 - (shut ? pad : 0), shut >= box.y1 - box.y0 ? box.y1 + pad : box.y0 + shut, (x, y) => (pad && !gone(cell(x, y)) ? shapes[0].paint(x, y) : skinAt(x, y)));
  }

  if (e.mouthOn) {
    const m = [...map].flatMap((ch, i) => (ch === 'm' ? [[i % 8, i >> 3]] : [])), below = eyeEnd || 5;
    const cx = m.length ? (Math.min(...m.map((c) => c[0])) + Math.max(...m.map((c) => c[0])) + 1) / 2 : 4, wide = n('mouthWide'), tall = n('mouthTall');
    // Sitzt der Mund im Skin tief, rückt ein großer Mund hoch, statt über das Kinn zu ragen.
    const want = (m.length ? Math.min(...m.map((c) => c[1])) : Math.min(7, below + 1)) - n('mouthUp');
    const top = want + tall > 7.5 ? Math.min(want, Math.max(7.5 - tall, below + 0.5)) : want, end = Math.min(8, top + tall), x0 = cx - wide / 2 + n('mouthSide'), x1 = x0 + wide;
    const paint = () => ({ color: custom('faceMouth') ?? pal.mouth });
    add(x0, x1, top, end, paint, true);
    for (const [key, x] of [['cornerR', x0 - 0.5], ['cornerL', x1]] as const) if (e[key] !== 'none') { const y = e[key] === 'up' ? top - 0.5 : end; add(x, x + 0.5, y, y + 0.5, paint, true); }
  }

  const drawing = readDrawing(e.faceDraw);
  if (drawing) {
    const inks: Record<string, Shape['paint']> = { s: skinAt, w: () => ({ color: white ?? pal.white }), p: () => ({ color: iris ?? pal.iris }), m: () => ({ color: custom('faceMouth') ?? pal.mouth }), h: () => ({ color: custom('faceHair') ?? pal.hair }), l: (x, y) => ({ color: lidTone(skinAt(x, y).color) }), _: (x, y) => ({ color: lidTone(skinAt(x, y).color, true) }) };
    const kind = (i: number) => (drawing[i] === 'l' && drawing[i + DRAW_SIZE] !== 'l' ? '_' : drawing[i]);
    inksOf(e).forEach((c, i) => { const own = rgb(c); inks[String.fromCharCode(65 + i)] = () => ({ color: own }); });
    // Gleiche Felder nebeneinander werden ein Rechteck.
    for (let i = 0; i < drawing.length; ) {
      const ch = kind(i), row = Math.floor(i / DRAW_SIZE), from = i;
      while (i < (row + 1) * DRAW_SIZE && kind(i) === ch) i++;
      if (ch !== '.' && inks[ch]) add((from % DRAW_SIZE) / 4, (i - row * DRAW_SIZE) / 4, row / 4, (row + 1) / 4, inks[ch], true);
    }
  }

  const grid = Array.from({ length: 8 * k + 1 }, (_, i) => i / k);
  const lines = (a: 'x0' | 'y0', b: 'x1' | 'y1') => [...grid, ...shapes.flatMap((s) => [s[a], s[b]])].sort((p, q) => p - q).filter((v, i, l) => i === 0 || v - l[i - 1] > 1e-4);
  const xs = lines('x0', 'x1'), ys = lines('y0', 'y1');
  const top = (x: number, y: number): [Shape, Spot] => {
    for (let i = shapes.length - 1; i > 0; i--) {
      const s = shapes[i];
      if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) continue;
      const spot = s.paint(x, y);
      if (spot) return [s, spot];
    }
    return [shapes[0], shapes[0].paint(x, y)!];
  };
  const raised: FaceArt['raised'] = [];
  if (layered) for (let j = 1; j < ys.length; j++) for (let i = 1; i < xs.length; i++) {
    const x = (xs[i - 1] + xs[i]) / 2, y = (ys[j - 1] + ys[j]) / 2;
    if (!src.top(x, y) || gone(cell(x, y))) continue;
    const [shape, spot] = top(x, y);
    if (shape.front) raised.push({ x0: xs[i - 1], x1: xs[i], y0: ys[j - 1], y1: ys[j], color: spot.color });
  }
  return { xs, ys, raised, hidden: [...map].map((_, i) => gone(i)), at: (x, y) => top(x, y)[1] };
}

/** Flaches Vorschaubild des Gesichts mit zweiter Schicht, `n` Bildpunkte breit und hoch. */
export function facePreview(skin: SkinPixels, overlay: OverlayMode, props: Props, n: number): Uint8ClampedArray<ArrayBuffer> {
  const art = buildFace(skin, overlay, props), src = reader(skin, overlay !== 'off'), out = new Uint8ClampedArray(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 8, y = ((j + 0.5) / n) * 8;
    const above = art?.raised.find((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
    const c = above?.color ?? (!art || (src.top(x, y) && !art.hidden[Math.floor(y) * 8 + Math.floor(x)]) ? src.at(x, y) : art.at(x, y).color);
    out.set([c[0], c[1], c[2], 255], (j * n + i) * 4);
  }
  return out;
}

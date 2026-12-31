import type { Field, PropValue } from './nodes';
import type { Preset } from './preset';
import { mix, rgb } from './pixels';
import type { OverlayMode, SkinPixels } from './skin';

/** Bewegliches Gesicht auf der Vorderseite des Kopfes. Alles bleibt flach und eckig, ist aber feiner als ein Skin-Pixel.
 *  Maße in Skin-Pixeln: x von links nach rechts, y von oben nach unten, je 0–8, so wie man die Figur von vorn sieht.
 *  Ihr rechtes Auge ist also links im Bild. */
type Props = Record<string, PropValue>;
type RGB = number[];

const on = (p: Props) => !!p.faceOn, brows = (p: Props) => on(p) && !!p.browOn, own = (p: Props) => on(p) && !!p.faceOwn;
const slide = (key: string, label: string, def: number, min: number, max: number, showIf: Field['showIf'] = on): Field => ({ key, label, kind: 'number', default: def, min, max, step: 1, unit: '%', showIf });
const color = (key: string, label: string, def: string): Field => ({ key, label, kind: 'color', default: def, showIf: own });

export const EYE_FIELDS: Field[] = [
  slide('gazeX', 'Blick seitlich', 0, -100, 100), slide('gazeY', 'Blick hoch/runter', 0, -100, 100),
  slide('lidR', 'Lid rechts zu', 0, 0, 100), slide('lidL', 'Lid links zu', 0, 0, 100), slide('lidLow', 'Unterlider', 0, 0, 100),
  slide('lidCurve', 'Bogen bei zu', 0, -100, 100, (p) => on(p) && Math.max(p.lidR as number, p.lidL as number) >= 90),
  slide('eyeSize', 'Augenhöhe', 100, 50, 200), slide('pupil', 'Pupillengröße', 100, 20, 150),
];
export const BROW_FIELDS: Field[] = [
  { key: 'browOn', label: 'Brauen zeichnen', kind: 'bool', default: false, showIf: on },
  slide('browR', 'Höhe rechts', 0, -100, 100, brows), slide('browL', 'Höhe links', 0, -100, 100, brows),
  slide('browTiltR', 'Neigung rechts', 0, -100, 100, brows), slide('browTiltL', 'Neigung links', 0, -100, 100, brows),
  slide('browThick', 'Dicke', 100, 20, 200, brows),
];
export const MOUTH_FIELDS: Field[] = [
  slide('mouthCurve', 'Lächeln', 0, -100, 100), slide('mouthOpen', 'Offen', 0, 0, 100), slide('mouthW', 'Breite', 100, 30, 200),
  slide('mouthTilt', 'Schief', 0, -100, 100), slide('mouthY', 'Höhe', 0, -100, 100),
  { key: 'mouthTeeth', label: 'Zähne', kind: 'bool', default: true, showIf: (p) => on(p) && (p.mouthOpen as number) > 0 },
  { key: 'mouthTongue', label: 'Zunge', kind: 'bool', default: false, showIf: (p) => on(p) && (p.mouthOpen as number) > 0 },
  slide('blush', 'Rote Wangen', 0, 0, 100),
];
export const COLOR_FIELDS: Field[] = [
  { key: 'faceOwn', label: 'Eigene Farben', kind: 'bool', default: false, showIf: on },
  color('faceSkin', 'Lider und Haut', '#d99a6c'), color('faceWhite', 'Augenweiß', '#ffffff'), color('faceIris', 'Augenfarbe', '#2c6fb5'), color('faceBrow', 'Brauen', '#4a2b1a'), color('faceMouth', 'Mund', '#b06a4a'),
];
const EXPRESSION = [...EYE_FIELDS, ...BROW_FIELDS, ...MOUTH_FIELDS];
export const FACE_FIELDS: Field[] = [
  { key: 'faceOn', label: 'Mimik', kind: 'bool', default: false },
  /** 64 Zeichen, siehe `detectFace`. Leer = selbst erkennen. */
  { key: 'faceMap', label: 'Gesichtspixel', kind: 'text', default: '', max: 64, showIf: () => false },
  ...EXPRESSION, ...COLOR_FIELDS,
];
export const FACE_KEYS = new Set(FACE_FIELDS.map((f) => f.key));

export type Expression = Record<string, number | boolean>;
const NEUTRAL = Object.fromEntries(EXPRESSION.map((f) => [f.key, f.default])) as Expression;
export const expressionOf = (p: Props): Expression => Object.fromEntries(EXPRESSION.map((f) => [f.key, p[f.key] ?? f.default])) as Expression;
const face = (name: string, over: Expression): Preset<Expression> => ({ name, value: { ...NEUTRAL, browOn: true, ...over } });
export const BUILTIN_EXPRESSIONS: Preset<Expression>[] = [
  { name: 'Neutral', value: NEUTRAL },
  face('Fröhlich', { browR: 25, browL: 25, mouthCurve: 75, mouthW: 125, lidLow: 20 }),
  face('Lachen', { browR: 45, browL: 45, lidR: 100, lidL: 100, lidCurve: 100, mouthCurve: 80, mouthOpen: 65, mouthW: 150, mouthTongue: true, blush: 35 }),
  face('Grinsen', { browR: 20, browL: 20, browTiltR: 25, browTiltL: 25, lidLow: 25, mouthCurve: 70, mouthOpen: 30, mouthW: 170 }),
  face('Traurig', { browR: 25, browL: 25, browTiltR: -80, browTiltL: -80, lidR: 25, lidL: 25, gazeY: -60, mouthCurve: -75 }),
  face('Wütend', { browR: -45, browL: -45, browTiltR: 90, browTiltL: 90, browThick: 125, lidLow: 15, mouthCurve: -60, mouthW: 125 }),
  face('Schreien', { browR: -35, browL: -35, browTiltR: 90, browTiltL: 90, browThick: 125, mouthCurve: -30, mouthOpen: 85, mouthW: 150, mouthTongue: true }),
  face('Überrascht', { browR: 80, browL: 80, eyeSize: 150, pupil: 80, mouthOpen: 55, mouthW: 75, mouthTeeth: false }),
  face('Ängstlich', { browR: 55, browL: 55, browTiltR: -65, browTiltL: -65, eyeSize: 135, pupil: 55, mouthCurve: -35, mouthOpen: 25, mouthW: 130 }),
  face('Müde', { browR: -5, browL: -5, browTiltR: -20, browTiltL: -20, lidR: 55, lidL: 55, gazeY: -40, mouthCurve: -15 }),
  face('Augen zu', { lidR: 100, lidL: 100, lidCurve: -40 }),
  face('Zwinkern', { browR: 45, browL: -10, lidL: 100, lidCurve: 60, mouthCurve: 65, mouthTilt: 45, mouthW: 120 }),
  face('Skeptisch', { browR: 65, browL: -30, browTiltR: -15, browTiltL: 45, lidL: 35, gazeX: 80, mouthTilt: 55, mouthCurve: -10 }),
  face('Genervt', { browR: -20, browL: -20, lidR: 45, lidL: 45, gazeX: -90, gazeY: 30, mouthCurve: -25, mouthTilt: -30 }),
  face('Verlegen', { browR: 30, browL: 30, browTiltR: -45, browTiltL: -45, gazeX: 80, gazeY: -60, mouthCurve: 30, mouthW: 75, blush: 85 }),
];
/** Prüft fremde Daten (Speicher, importierte Datei). Fehlendes wird neutral. */
export function readExpressions(data: unknown): Preset<Expression>[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((e) => {
    if (typeof e?.name !== 'string' || !e.name.trim() || typeof e.value !== 'object' || !e.value || !EXPRESSION.some((f) => f.key in e.value)) return [];
    const value = Object.fromEntries(EXPRESSION.map((f) => {
      const v = e.value[f.key];
      if (f.kind === 'number') return [f.key, Number.isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : f.default];
      return [f.key, typeof v === 'boolean' ? v : f.default];
    })) as Expression;
    return [{ name: e.name.trim(), value }];
  });
}
export function mirrorExpression(p: Props): Expression {
  const e = expressionOf(p);
  return { ...e, gazeX: -e.gazeX || 0, mouthTilt: -e.mouthTilt || 0, lidR: e.lidL, lidL: e.lidR, browR: e.browL, browL: e.browR, browTiltR: e.browTiltL, browTiltL: e.browTiltR };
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

/** Sucht Augen, Mund und Brauen. Ein Zeichen je Pixel: `w` Augenweiß, `p` Pupille, `m` Mund, `b` Braue, `.` nichts davon. */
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
    for (const n of [y + 1, y - 1]) if (rows.length < 2 && n > 1 && n < 7) {
      const same = cols.filter((i) => dist(at(i, n), at(i, y)) < 40 || (isWhite(at(i, n)) && isWhite(at(i, y)))).length;
      if (same >= cols.length * 0.5 && cols.every((i) => odd(at(i, n)) > 0.08)) rows.push(n);
    }
    const cells = rows.flatMap((r) => cols.map((i) => r * 8 + i));
    // Eine Strähne vor nur einem Auge bleibt, wo sie ist.
    const strand = (i: number) => { const m = (i >> 3) * 8 + 7 - (i % 8); return !isWhite(c[i]) && dist(c[i], hair) < 28 && dist(c[i], c[m]) > 40; };
    for (const i of cells) if (!strand(i)) map[i] = isWhite(c[i]) ? 'w' : 'p';
    if (cells.every((i) => map[i] === 'w')) for (const i of cells) if (luma(c[i]) < Math.max(...cells.map((j) => luma(c[j]))) - 20) map[i] = 'p';
    bottom = Math.max(...rows);
    const over = Math.min(...rows) - 1;
    // Eine Braue hat Haut über sich, eine Haarsträhne nicht.
    if (over > 0) { const brow = cols.filter((i) => odd(at(i, over)) > 0.2 && odd(at(i, over - 1)) < 0.12); if (brow.length >= w) for (const i of brow) map[over * 8 + i] = 'b'; }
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
export const faceMapOf = (p: Props, colors: RGB[]) => (isFaceMap(p.faceMap) ? p.faceMap : detectFace(colors));

/** Alles, was die Farben betrifft: Haut unter Augen und Mund, dazu Iris, Augenweiß, Brauen und Mund. */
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
  const hair = hairTone(c);
  // Etwas dunkler als die Haare, sonst verschwinden Brauen vor einem Pony. Ohne Haare dunkle Haut.
  const brow = of('b') ?? (dist(hair, tone) > 45 ? hair.map((v) => v * 0.72) : tone.map((v) => v * 0.45));
  return { fill: fill.map((v) => v ?? tone), tone, white: of('w') ?? [255, 255, 255], iris: of('p') ?? [40, 40, 45], brow, mouth: of('m') ?? [tone[0] * 0.68, tone[1] * 0.5, tone[2] * 0.46] };
}
/** Die im Skin gefundenen Farben als Startwerte für „Eigene Farben“. */
export function skinFaceColors(colors: RGB[], map: string): Record<string, string> {
  const p = palette(colors, map);
  return { faceSkin: hex(p.tone), faceWhite: hex(p.white), faceIris: hex(p.iris), faceBrow: hex(p.brow), faceMouth: hex(p.mouth) };
}

interface Spot { color: RGB; /** Stelle im Skin, von der die Farbe stammt; dort liest auch der Leucht-Skin. */ from?: [number, number] }
interface Shape { x: number[]; y: number[]; paint: (x: number, y: number) => Spot | null }
export interface Rect { x0: number; x1: number; y0: number; y1: number }
export interface FaceArt {
  /** Rasterlinien; zwischen je zweien liegt eine einfarbige Zelle. */
  xs: number[]; ys: number[];
  at: (x: number, y: number) => Spot;
  /** Pixel der zweiten Schicht, die durch das bewegliche Gesicht ersetzt sind. */
  hidden: boolean[];
  /** Brauen, die sonst unter Haaren der zweiten Schicht lägen. */
  raised: (Rect & { color: RGB })[];
}

export function buildFace(skin: SkinPixels, overlay: OverlayMode, props: Props): FaceArt | null {
  if (!props.faceOn) return null;
  const e = { ...NEUTRAL, ...expressionOf(props) } as Record<string, number>, k = skin.size / 64;
  const src = reader(skin, overlay !== 'off'), colors = frontColors(skin, overlay !== 'off'), map = faceMapOf(props, colors), pal = palette(colors, map, frontColors(skin, false));
  const ownColors = !!props.faceOwn, custom = (key: string) => (ownColors ? rgb(props[key] as string) : null);
  const lid = (x: number, y: number) => (custom('faceSkin') ?? pal.fill[Math.min(7, Math.floor(y)) * 8 + Math.min(7, Math.floor(x))]);
  const tone = custom('faceSkin') ?? pal.tone, browColor = custom('faceBrow') ?? pal.brow, mouthColor = custom('faceMouth') ?? pal.mouth;
  const cellAt = (x: number, y: number) => map[Math.floor(y) * 8 + Math.floor(x)];
  const newMouth = ['mouthCurve', 'mouthOpen', 'mouthTilt', 'mouthY'].some((n) => e[n]) || e.mouthW !== 100 || ownColors;
  const gone = (ch: string) => ch === 'w' || ch === 'p' || (ch === 'm' && newMouth) || (ch === 'b' && !!e.browOn);
  const grid = Array.from({ length: 8 * k + 1 }, (_, i) => i / k);

  const shapes: Shape[] = [{ x: grid, y: grid, paint: (x, y) => (gone(cellAt(x, y)) ? { color: lid(x, y) } : { color: src.base(x, y), from: [x, y] }) }];
  const rect = (x0: number, x1: number, y0: number, y1: number, paint: Shape['paint'] | RGB) => {
    const [a, b, c, d] = [x0, x1, y0, y1].map((v) => Math.min(8, Math.max(0, v)));
    if (b - a > 1e-3 && d - c > 1e-3) shapes.push({ x: [a, b], y: [c, d], paint: Array.isArray(paint) ? () => ({ color: paint }) : paint });
  };

  const eyes = [0, 1].map((side) => {
    const cells = [...map].map((ch, i) => ({ ch, x: i % 8, y: i >> 3 })).filter((c) => (c.ch === 'w' || c.ch === 'p') && (side ? c.x > 3 : c.x < 4));
    if (!cells.length) return null;
    const box = (l: typeof cells): Rect => ({ x0: Math.min(...l.map((c) => c.x)), x1: Math.max(...l.map((c) => c.x)) + 1, y0: Math.min(...l.map((c) => c.y)), y1: Math.max(...l.map((c) => c.y)) + 1 });
    return { box: box(cells), whites: cells.filter((c) => c.ch === 'w'), pupils: cells.filter((c) => c.ch === 'p'), pupil: cells.some((c) => c.ch === 'p') ? box(cells.filter((c) => c.ch === 'p')) : null };
  });

  if (e.blush > 0) eyes.forEach((eye, side) => {
    const x = eye ? (side ? eye.box.x1 - 0.9 : eye.box.x0 - 0.5) : side ? 5.6 : 1, y = (eye?.box.y1 ?? 5) + 0.35 + Math.max(0, e.eyeSize - 100) / 250;
    const under = shapes[0].paint;
    rect(x, x + 1.4, y, y + 0.7, (px, py) => { const s = under(px, py)!; return { ...s, color: mix(s.color, [232, 88, 92], (e.blush / 100) * 0.6) }; });
  });

  const tops: number[] = [];
  eyes.forEach((eye, side) => {
    if (!eye) return;
    const { box, whites, pupils, pupil } = eye, h = (box.y1 - box.y0) * (e.eyeSize / 100), mid = (box.y0 + box.y1) / 2, top = mid - h / 2, end = mid + h / 2;
    tops[side] = top;
    const unscale = (y: number) => box.y0 + ((y - top) / h) * (box.y1 - box.y0);
    if (whites.length) {
      const lines = grid.filter((v) => v >= box.y0 && v <= box.y1).map((v) => top + ((v - box.y0) / (box.y1 - box.y0)) * h);
      shapes.push({ x: grid.filter((v) => v >= box.x0 && v <= box.x1), y: lines.filter((v) => v >= 0 && v <= 8), paint: (x, y) => {
        if (x < box.x0 || x > box.x1 || y < top || y > end) return null;
        const cx = Math.floor(x), cy = Math.min(box.y1 - 1, Math.floor(unscale(y)));
        if (map[cy * 8 + cx] === 'w') return { color: custom('faceWhite') ?? src.at(x, unscale(y)), from: [x, unscale(y)] };
        // Hinter der Pupille geht das Weiß des nächsten Pixels weiter.
        const near = whites.reduce((a, b) => (Math.abs(b.x - cx) + Math.abs(b.y - cy) * 1.5 < Math.abs(a.x - cx) + Math.abs(a.y - cy) * 1.5 ? b : a));
        return map[cy * 8 + cx] === '.' ? null : { color: custom('faceWhite') ?? src.at(near.x + 0.5, near.y + 0.5), from: [near.x + 0.5, near.y + 0.5] };
      } });
    }
    if (pupil) {
      const s = e.pupil / 100, [pw, ph] = [pupil.x1 - pupil.x0, pupil.y1 - pupil.y0], gx = e.gazeX / 100, gy = -e.gazeY / 100, clip = whites.length > 0;
      // Innerhalb des Auges bis zum Rand; nach oben und unten verschwindet die Pupille zur Hälfte.
      const dx = clip ? gx * (gx > 0 ? box.x1 - pupil.x1 : pupil.x0 - box.x0) : gx * 0.5;
      const dy = clip ? gy * ((gy > 0 ? end - pupil.y1 : pupil.y0 - top) + ph / 2) : gy * 0.5;
      const w = pw * s, tall = ph * s * (clip ? Math.max(1, Math.min(e.eyeSize / 100, 1.2)) : e.eyeSize / 100), x0 = (pupil.x0 + pupil.x1) / 2 + dx - w / 2, y0 = (pupil.y0 + pupil.y1) / 2 + dy - tall / 2;
      const inside = (x: number, y: number) => !clip || (x > box.x0 && x < box.x1 && y > top && y < end);
      const steps = (from: number, size: number, n: number, lo: number, hi: number) => [...Array.from({ length: n * k + 1 }, (_, i) => from + (i / (n * k)) * size), ...(clip ? [lo, hi] : [])].filter((v) => v >= 0 && v <= 8);
      shapes.push({ x: steps(x0, w, pw, box.x0, box.x1), y: steps(y0, tall, ph, top, end), paint: (x, y) => {
        if (x < x0 || x > x0 + w || y < y0 || y > y0 + tall || !inside(x, y)) return null;
        const ox = Math.min(pupil.x1 - 1e-3, pupil.x0 + ((x - x0) / w) * pw), oy = Math.min(pupil.y1 - 1e-3, pupil.y0 + ((y - y0) / tall) * ph);
        if (!pupils.some((c) => c.x === Math.floor(ox) && c.y === Math.floor(oy))) return null;
        return { color: custom('faceIris') ?? src.at(ox, oy), from: [ox, oy] };
      } });
    }
    const low = end - (e.lidLow / 100) * h * 0.6, shut = (side ? e.lidL : e.lidR) / 100, edge = Math.min(low, top + shut * h), dark = tone.map((v) => v * 0.5), pad = pupil && !whites.length ? 0.5 : 0;
    const skinned: Shape['paint'] = (x, y) => ({ color: lid(x, y) });
    if (e.lidLow > 0) rect(box.x0, box.x1, low, end, skinned);
    if (shut > 0.02) {
      rect(box.x0 - pad, box.x1 + pad, top - pad, edge, skinned);
      const line = Math.min(0.26, h * 0.26), width = box.x1 - box.x0 + 2 * pad, from = box.x0 - pad, bow = shut >= 0.9 ? (e.lidCurve / 100) * 0.55 : 0, n = bow ? 6 : 1;
      if (shut >= 0.9) rect(box.x0 - pad, box.x1 + pad, edge - 0.01, end + pad, skinned);
      // Geschlossen sitzt die Wimpernlinie im unteren Teil des Auges und kann sich biegen.
      const base = shut >= 0.9 ? Math.min(edge, end - h * 0.2) : edge;
      for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * 2 - 1, y = base - line - bow * (0.55 - t * t); rect(from + (width * i) / n, from + (width * (i + 1)) / n, y, y + line, dark); }
    }
  });

  if (newMouth) {
    const m = [...map].flatMap((ch, i) => (ch === 'm' ? [[i % 8, i >> 3]] : [])), eyeEnd = Math.max(0, ...eyes.map((x) => x?.box.y1 ?? 0)) || 5;
    const [mx0, mx1] = m.length ? [Math.min(...m.map((c) => c[0])), Math.max(...m.map((c) => c[0])) + 1] : [3, 5];
    const cx = (mx0 + mx1) / 2, cy = (m.length ? (Math.min(...m.map((c) => c[1])) + Math.max(...m.map((c) => c[1])) + 1) / 2 : Math.min(7, eyeEnd + 1.4)) - e.mouthY / 100;
    const w = Math.min(7, Math.min(3, mx1 - mx0) * (e.mouthW / 100)), open = e.mouthOpen / 100, curve = e.mouthCurve / 100, n = curve || e.mouthTilt || open ? 8 : 1;
    // Weit offen reicht der Mund höchstens bis kurz unter die Augen.
    const roof = eyeEnd + 0.25 - Math.max(0, e.mouthY / 100);
    const deep = open * 2.3, dark = mouthColor.map((v) => v * 0.38), shift = Math.min(0, 7.85 - (cy + 0.25 + deep * 0.75 + Math.abs(curve) * 0.35));
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * 2 - 1, x0 = cx - w / 2 + (w * i) / n, x1 = x0 + w / n;
      const y = cy + shift + curve * 0.8 * (0.45 - t * t) * (open ? 0.6 : 1) - (e.mouthTilt / 100) * t * 0.55;
      if (!open) { rect(x0, x1, y - 0.25, y + 0.25, mouthColor); continue; }
      // Lachend bleibt die Oberkante gerade und die Unterkante wird rund, traurig umgekehrt.
      const round = 1 - t ** 4, up = Math.max(roof, y - 0.25 - deep * (curve < 0 ? 0.45 * round : 0.25)), lowY = Math.min(7.9, Math.max(y + 0.25 + deep * (curve < 0 ? 0.3 : 0.75 * round), up + 0.4 + deep * 0.7 * (curve < 0 ? 1 : round)));
      rect(x0, x1, up, lowY, dark);
      if (e.mouthTongue && Math.abs(t) < 0.65) rect(x0, x1, lowY - (lowY - up) * 0.3, lowY, [205, 92, 96]);
      if (e.mouthTeeth) rect(x0, x1, up, up + Math.min(0.42, (lowY - up) * 0.4), [244, 240, 232]);
    }
  }

  const raised: FaceArt['raised'] = [];
  if (e.browOn) eyes.forEach((eye, side) => {
    const x0 = (eye?.box.x0 ?? (side ? 5 : 1)) - 0.12, x1 = (eye?.box.x1 ?? (side ? 7 : 3)) + 0.12, th = 0.5 * (e.browThick / 100), n = 4;
    const tilt = (side ? e.browTiltL : e.browTiltR) / 100, y = (tops[side] ?? 3) - 0.2 - th - (side ? e.browL : e.browR) / 100;
    const list = Array.from({ length: n }, (_, i): Rect => {
      const t = ((i + 0.5) / n) * 2 - 1, top = Math.max(0, y + tilt * (side ? -t : t) * 0.6);
      return { x0: x0 + ((x1 - x0) * i) / n, x1: x0 + ((x1 - x0) * (i + 1)) / n, y0: top, y1: top + th };
    });
    for (const r of list) rect(r.x0, r.x1, r.y0, r.y1, browColor);
    // Liegt irgendwo Haar darüber, kommt die ganze Braue nach vorn, sonst wäre sie halb verdeckt.
    const covered = list.some((r) => [r.y0, r.y1 - 0.01].some((yy) => { const xx = (r.x0 + r.x1) / 2; return yy >= 0 && yy < 8 && src.top(xx, yy) && !gone(cellAt(xx, yy)); }));
    if (covered) raised.push(...list.map((r) => ({ ...r, color: browColor })));
  });

  const lines = (key: 'x' | 'y') => shapes.flatMap((s) => s[key]).sort((a, b) => a - b).filter((v, i, l) => i === 0 || v - l[i - 1] > 1e-4);
  return {
    xs: lines('x'), ys: lines('y'), raised, hidden: [...map].map(gone),
    at: (x, y) => {
      for (let i = shapes.length - 1; i > 0; i--) {
        const s = shapes[i];
        if (x < s.x[0] || x > s.x[s.x.length - 1] || y < s.y[0] || y > s.y[s.y.length - 1]) continue;
        const spot = s.paint(x, y);
        if (spot) return spot;
      }
      return shapes[0].paint(x, y)!;
    },
  };
}

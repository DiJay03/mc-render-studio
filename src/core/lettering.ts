import type { PropValue, Vec3 } from './nodes';
import { blankImage, buildPixels, mix, rgb, type PixelImage, type PixelLayer } from './pixels';

/** Eigene Pixelschriften. Zeile 0 ist die Oberkante der Großbuchstaben. */
interface Glyph { rows: string[]; top: number }
export type Font = 'block' | 'classic';

/** Schmal: je Zeile eine Ziffer im 32er-System, ihre fünf Bits sind die Pixel. Mehr als sieben Zeilen reichen unter die Grundlinie. */
const CLASSIC: Record<string, string> = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhe', H: 'hhhvhhh', I: 'e44444e', J: '11111he',
  K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444',
  U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hhha444', Z: 'v1248gv',
  a: '00e1fhf', b: 'ggmphhu', c: '00egghe', d: '11djhhf', e: '00ehvge', f: '698s888', g: '00fhhhf1e', h: 'ggmphhh', i: '40c444e', j: '2062222ic',
  k: 'ggikoki', l: 'c44444e', m: '00qllll', n: '00mphhh', o: '00ehhhe', p: '00uhhhugg', q: '00fhhhf11', r: '00mpggg', s: '00fge1u', t: '88s8896',
  u: '00hhhjd', v: '00hhha4', w: '00hhlla', x: '00ha4ah', y: '00hhhhf1e', z: '00v248v', ß: 'ciikihm',
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  '!': '4444404', '?': 'eh12404', '.': '00000cc', ',': '00000cc4', ':': '0cc0cc0', ';': '0cc0cc4', '-': '000v000', '+': '044v440', '/': '01248g0',
  "'": 'c480000', '"': 'aa00000', '(': '2488842', ')': '8422248', '=': '00v0v00', _: '000000v', '*': '04lel40', '#': 'aavavaa', '%': 'op248j3',
  '&': 'cik8lid', '@': 'eh1dlle', $: '4fke5u4', '<': '248g842', '>': '8421248', '[': 'e88888e', ']': 'e22222e', '|': '4444444', '~': '008l200',
  '^': '4ah0000', '€': '698u896', '•': '000ee00', '♥': '0avve40', '★': '044veah',
};
const F = '######', S = '##..##', L = '##....', R = '....##', P = '#####.', Q = '.#####', T = '..##..';
/** Wuchtig: nur Großbuchstaben, Striche zwei Pixel breit. */
const BLOCK: Record<string, string[]> = {
  A: [F, F, S, F, F, S, S, S], B: [P, F, S, P, P, S, F, P], C: [F, F, L, L, L, L, F, F], D: [P, F, S, S, S, S, F, P], E: [F, F, L, P, P, L, F, F],
  F: [F, F, L, P, P, L, L, L], G: [F, F, L, '##.###', '##.###', S, F, F], H: [S, S, S, F, F, S, S, S], I: Array(8).fill('##'), J: [R, R, R, R, S, S, F, F],
  K: [S, S, '##.##.', '####..', '####..', '##.##.', S, S], L: [L, L, L, L, L, L, F, F],
  M: ['##....##', '###..###', '########', '########', '##.##.##', '##....##', '##....##', '##....##'],
  N: ['##...##', '###..##', '####.##', '#######', '##.####', '##..###', '##...##', '##...##'], O: [F, F, S, S, S, S, F, F], P: [F, F, S, F, F, L, L, L],
  Q: [F, F, S, S, S, S, F, F, R], R: [P, F, S, P, P, S, S, S], S: [Q, F, L, P, Q, R, F, P], T: [F, F, T, T, T, T, T, T], U: [S, S, S, S, S, S, F, F],
  V: [S, S, S, S, S, F, '.####.', T], W: ['##....##', '##....##', '##....##', '##.##.##', '########', '########', '###..###', '##....##'],
  X: [S, S, '.####.', T, T, '.####.', S, S], Y: [S, S, S, F, F, T, T, T], Z: [F, F, '...###', '..###.', '.###..', '###...', F, F],
  0: [F, F, S, S, S, S, F, F], 1: ['.##.', '###.', '###.', '.##.', '.##.', '.##.', '####', '####'], 2: [F, F, R, F, F, L, F, F], 3: [F, F, R, Q, Q, R, F, F],
  4: [S, S, S, F, F, R, R, R], 5: [F, F, L, F, F, R, F, F], 6: [F, F, L, F, F, S, F, F], 7: [F, F, R, R, '...##.', T, T, T], 8: [F, F, S, F, F, S, F, F], 9: [F, F, S, F, F, R, F, F],
  '.': ['', '', '', '', '', '', '##', '##'], ',': ['', '', '', '', '', '', '##', '##', '.#'], '!': ['##', '##', '##', '##', '##', '', '##', '##'],
  '?': [F, F, R, '..####', T, '', T, T], ':': ['', '', '##', '##', '', '', '##', '##'], '-': ['', '', '', '####', '####'], '+': ['', T, T, F, F, T, T],
  '/': [R, R, '...##.', '...##.', '.##...', '.##...', L, L], "'": ['##', '##', '#.'], '"': ['##.##', '##.##', '#..#'], '&': ['.####.', S, S, '.###..', '######', '##.##.', F, '.###.#'],
  '♥': ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...'],
};

const CAP: Record<Font, number> = { block: 8, classic: 7 };
const width = (rows: string[]) => rows.reduce((w, r) => Math.max(w, r.length), 0);

function classicGlyph(ch: string): Glyph | null {
  const code = CLASSIC[ch];
  if (!code) return null;
  const rows = [...code].map((c) => parseInt(c, 32).toString(2).padStart(5, '0').replace(/0/g, '.').replace(/1/g, '#'));
  const used = [0, 1, 2, 3, 4].filter((i) => rows.some((r) => r[i] === '#'));
  return { rows: rows.map((r) => r.slice(used[0], used[used.length - 1] + 1)), top: 0 };
}

/** Umlaute entstehen aus Grundbuchstabe und Punkten, andere Akzente fallen weg. */
function glyph(ch: string, font: Font): Glyph {
  const base = ch.normalize('NFD');
  const simple = (c: string): Glyph | null => {
    if (font === 'classic') return classicGlyph(c);
    if (BLOCK[c]) return { rows: BLOCK[c], top: 0 };
    // Seltene Zeichen kommen aus der schmalen Schrift, einen Pixel dicker.
    const g = classicGlyph(c);
    return g && { rows: g.rows.map((r) => [...`${r}.`].map((p, i) => (p === '#' || r[i - 1] === '#' ? '#' : '.')).join('')), top: 1 };
  };
  const g = simple(ch) ?? simple(base[0]);
  if (!g) return { rows: font === 'block' ? [F, F, S, S, S, S, F, F] : ['####', '#..#', '#..#', '#..#', '#..#', '#..#', '####'], top: 0 };
  if (base[1] !== '\u0308') return g;
  const first = g.rows.findIndex((r) => r.includes('#')), w = width(g.rows), size = font === 'block' ? 2 : 1;
  const gap = Math.max(1, Math.min(w - 2 * size, font === 'block' ? 2 : 1)), pad = '.'.repeat(Math.max(0, Math.floor((w - 2 * size - gap) / 2)));
  const dots = `${pad}${'#'.repeat(size)}${'.'.repeat(gap)}${'#'.repeat(size)}`;
  return { rows: [...Array<string>(size).fill(dots), '', ...g.rows.slice(first)], top: g.top + first - size - 1 };
}

export interface TextStyle {
  text: string; font: Font; align: 'left' | 'center' | 'right'; spacing: number; lineGap: number;
  color: string; gradient: boolean; color2: string; sideColor: string; depth: number; outline: number; outlineColor: string;
}
export const textStyle = (p: Record<string, PropValue>) => p as unknown as TextStyle;

/** Ein Buchstabenpixel ist ein Achtel Block, große Buchstaben sind also etwa einen Block hoch. */
const PX = 1 / 8;

/** Ordnet die Zeichen an. `rows` je Zeile zählt von ihrer Oberkante und bestimmt den Farbverlauf. */
function layout({ text, font, align, spacing, lineGap }: TextStyle) {
  const lines = (font === 'block' ? text.toUpperCase() : text).split('\n').map((line) => {
    let x = 0;
    const cells: [number, number][] = [];
    let top = 0, bottom = CAP[font];
    for (const ch of line) {
      if (/\s/.test(ch)) { x += 3 + spacing; continue; }
      const g = glyph(ch, font);
      g.rows.forEach((r, y) => [...r].forEach((p, i) => { if (p === '#') cells.push([x + i, y + g.top]); }));
      top = Math.min(top, g.top);
      bottom = Math.max(bottom, g.top + g.rows.length);
      x += width(g.rows) + spacing;
    }
    return { cells, top, bottom, width: Math.max(0, x - spacing) };
  });
  const w = Math.max(0, ...lines.map((l) => l.width));
  const cells: { x: number; y: number; t: number }[] = [];
  let y = 0;
  lines.forEach((l, i) => {
    y += (i ? lineGap : 0) - l.top;
    const left = align === 'left' ? 0 : align === 'right' ? w - l.width : Math.floor((w - l.width) / 2);
    for (const [cx, cy] of l.cells) cells.push({ x: left + cx, y: y + cy, t: Math.min(1, Math.max(0, cy / (CAP[font] - 1))) });
    y += l.bottom;
  });
  return { width: w, height: y, cells };
}

/** Ecken in Blöcken. Der Drehpunkt liegt unten in der Mitte. */
export function textBox(s: TextStyle): { min: Vec3; max: Vec3 } {
  const { width: w, height: h } = layout(s), o = s.outline;
  return { min: [(-w / 2 - o) * PX, -o * PX, (-s.depth / 2) * PX], max: [(w / 2 + o) * PX, (h + o) * PX, (s.depth / 2) * PX] };
}

export function buildText(s: TextStyle) {
  const { width: w, height: h, cells } = layout(s);
  if (!cells.length) return null;
  const top = rgb(s.color), low = rgb(s.color2), front = blankImage(w, h);
  for (const { x, y, t } of cells) front.data.set([...(s.gradient ? mix(top, low, t) : top), 255], (y * w + x) * 4);
  const z = (s.depth / 2) * PX;
  const layers: PixelLayer[] = [{ image: front, px: PX, origin: [w / 2, 0], back: -z, front: z, side: rgb(s.sideColor) }];
  if (s.outline > 0) {
    const o = s.outline, around: PixelImage = blankImage(w + 2 * o, h + 2 * o), color = rgb(s.outlineColor);
    for (const { x, y } of cells) for (let j = 0; j <= 2 * o; j++) for (let i = 0; i <= 2 * o; i++) around.data.set([...color, 255], ((y + j) * around.width + x + i) * 4);
    // Vorn liegt die Umrandung etwas tiefer, hinten schließt sie die Schrift ein. So flimmert nichts.
    layers.push({ image: around, px: PX, origin: [w / 2 + o, o], back: -z - 0.25 * PX, front: z - Math.min(0.5, s.depth * 0.25) * PX });
  }
  return buildPixels(layers);
}

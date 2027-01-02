import { alphaAt, blankImage, buildPixels, mix, rgb, type PixelImage } from './pixels';
import type { PropValue } from './nodes';

export type Hold = 'tool' | 'straight' | 'bow' | 'crossbow';
/** Bogen und Armbrust fasst man in der Mitte an, das steht nicht im Bild. */
export const holdFor = (name: string, image: PixelImage): Hold => (/(^|[/_])crossbow$/.test(name) ? 'crossbow' : /(^|[/_])bow$/.test(name) ? 'bow' : guessHold(image));
export const MAX_ITEM = 128;

const WOOD = ['#8a5a2e', '#a87440', '#5f3c1d'];

interface Builtin {
  label: string; hold: Hold;
  /** Hat einen Teil in der einstellbaren Farbe. */
  tinted?: boolean;
  props?: Record<string, PropValue>;
  /** x, y von links unten; a läuft entlang der Diagonale (0–30), b quer dazu (negativ = links oben). `c` = helle, mittlere, dunkle Tönung. */
  paint: (p: { x: number; y: number; a: number; b: number; c: string[] }) => string | null;
}
const handle = (a: number, b: number, to: number) => (a <= to && Math.abs(b) <= 1 ? WOOD[a < 2 || b === 1 ? 2 : b === 0 ? 0 : 1] : null);
const rows = (map: string[], colors: Record<string, string>) => ({ x, y }: { x: number; y: number }) => colors[map[15 - y]?.[x]] ?? null;
const HEART = ['', '', '..###...###', '.#o###.#####', '#oo##########', '#o###########', '#############', '#############', '.###########', '..#########', '...#######', '....#####', '.....###', '......#'].map((r) => ` ${r}`);
const GEM = ['', '', '....oooooo', '...o##o###d', '..o##oo####d', '.oooooooooodd', '.o##o###d##d', '..o#o###d#d', '...o#o##dd', '....oo#dd', '.....o#d', '......d'].map((r) => ` ${r}`);
const SHOVEL = ['............ddd.', '...........doood', '..........dooood', '.........doo#ood', '...........#ood.', '............od..', '............d...'];
const APPLE = ['', '........s', '.......s.gg', '.......sggg', '...###.s###', '..#oo#####dd', '.#oo#######dd', '.#o########dd', '.##########dd', '.##########dd', '.#########ddd', '..########dd', '..#######ddd', '...###dddd', '....dd.dd'].map((r) => ` ${r}`);

/** Selbst gezeichnete Vorlagen, damit auch ohne eigene Bilder etwas in der Hand liegt. */
export const BUILTIN_ITEMS: Record<string, Builtin> = {
  sword: { label: 'Schwert', hold: 'tool', tinted: true, paint: ({ a, b, c }) => {
    if (a >= 11 && Math.abs(b) <= Math.min(2, 30 - a)) return b === 0 ? c[1] : b < 0 ? c[0] : c[2];
    if (a >= 8 && a <= 10 && Math.abs(b) <= 5) return Math.abs(b) > 3 || a === 8 ? c[3] : c[2];
    return a < 3 && Math.abs(b) <= 2 ? c[3] : handle(a, b, 9);
  } },
  pickaxe: { label: 'Spitzhacke', hold: 'tool', tinted: true, paint: ({ a, b, c }) => {
    const off = a - (25 - (b * b) / 13);
    if (Math.abs(off) <= 2 && Math.abs(b) <= 11) return Math.abs(b) > 9 ? c[3] : off > 0.6 ? c[0] : off > -0.8 ? c[1] : c[2];
    return handle(a, b, 25);
  } },
  axe: { label: 'Axt', hold: 'tool', tinted: true, paint: ({ a, b, c }) => {
    if (b <= 0 && b >= -9 && Math.abs(a - 19) <= 2.4 - b * 0.42) return b <= -8 ? c[0] : b <= -4 ? c[1] : c[2];
    if (b > 0 && b <= 4 && Math.abs(a - 19) <= 2) return c[3];
    return handle(a, b, 25);
  } },
  shovel: { label: 'Schaufel', hold: 'tool', tinted: true, paint: ({ x, y, a, b, c }) => {
    const blade = SHOVEL[15 - y]?.[x];
    return blade === 'o' ? c[0] : blade === '#' ? c[1] : blade === 'd' ? c[3] : handle(a, b, 20);
  } },
  arrow: { label: 'Pfeil', hold: 'tool', tinted: true, paint: ({ a, b, c }) => {
    if (a >= 24 && Math.abs(b) <= (31 - a) * 0.7) return b < 0 ? c[0] : b > 0 ? c[2] : c[1];
    if (a >= 1 && a <= 9 && Math.abs(b) >= 1 && Math.abs(b) <= 3) return b < 0 ? '#f4f4fa' : '#c4c6da';
    return b === 0 || b === 1 ? WOOD[b ? 2 : 1] : null;
  } },
  torch: { label: 'Fackel', hold: 'straight', props: { glow: 2.5, glowRange: 30, glowColor: '#ffd65a' }, paint: ({ x, y }) => {
    if (x < 7 || x > 8 || y > 11) return null;
    return y === 11 ? '#fff0a8' : y > 8 ? '#ffc93c' : x === 7 ? WOOD[1] : WOOD[0];
  } },
  apple: { label: 'Apfel', hold: 'straight', paint: rows(APPLE, { '#': '#d8322f', o: '#ff8a78', d: '#9c1d27', s: '#6b4226', g: '#5da83a' }) },
  gem: { label: 'Edelstein', hold: 'straight', tinted: true, paint: ({ x, y, c }) => rows(GEM, { '#': c[1], o: c[0], d: c[2] })({ x, y }) },
  heart: { label: 'Herz', hold: 'straight', paint: rows(HEART, { '#': '#e23b45', o: '#ffb3ae' }) },
};

const drawn = new Map<string, PixelImage>();
export function builtinItem(name: string, color: string): PixelImage {
  const key = `${name}${color}`;
  let image = drawn.get(key);
  if (image) return image;
  image = blankImage(16, 16);
  const base = rgb(color), hex = (v: number[]) => `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  const c = [mix(base, [255, 255, 255], 0.5), base, mix(base, [10, 12, 40], 0.35), mix(base, [10, 12, 40], 0.6)].map(hex);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const color = BUILTIN_ITEMS[name].paint({ x, y, a: x + y, b: x - y, c });
    if (color) image.data.set([...rgb(color), 255], ((15 - y) * 16 + x) * 4);
  }
  if (drawn.size > 200) drawn.clear();
  drawn.set(key, image);
  return image;
}

/** Bringt geladene Bilder auf ihre echten Pixel: Vergrößerte werden verkleinert, von animierten Streifen bleibt das erste Bild. */
export function normalizeItem(image: PixelImage): PixelImage {
  let { width, height } = image;
  const at = (x: number, y: number) => {
    const i = (y * width + x) * 4, d = image.data;
    // Farben unter ganz durchsichtigen Pixeln sind zufällig.
    return d[i + 3] === 0 ? 0 : d[i] * 0x1000000 + d[i + 1] * 0x10000 + d[i + 2] * 0x100 + d[i + 3];
  };
  // Der größte Faktor, bei dem jeder Farbwechsel auf seinem Raster liegt.
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  let k = gcd(width, height);
  for (let y = 0; y < height && k > 1; y++) for (let x = 0; x < width && k > 1; x++) {
    if (x % k && at(x, y) !== at(x - 1, y)) k = gcd(k, x);
    if (k > 1 && y % k && at(x, y) !== at(x, y - 1)) k = gcd(k, y);
  }
  // Ein Item hat mindestens 16 Pixel, auch wenn sein Muster gröber ist.
  let step = k;
  while (step > 1 && (k % step || Math.max(width, height) / step < 16)) step--;
  k = step;
  const out = blankImage(width / k, height / k);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const i = (y * k * width + x * k) * 4;
    out.data.set(image.data.subarray(i, i + 4), (y * out.width + x) * 4);
  }
  ({ width, height } = out);
  if (height >= width * 3 && height % width === 0) return { width, height: width, data: out.data.slice(0, width * width * 4) };
  return out;
}

const visible = (image: PixelImage) => {
  const out: [number, number][] = [];
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (alphaAt(image, x, y) > 12) out.push([x + 0.5, image.height - y - 0.5]);
  return out;
};

/** Werkzeuge sind von links unten nach rechts oben gezeichnet und in dieser Richtung länger als quer dazu.
 *  Bei allem, was gerade steht, sind beide Diagonalen ungefähr gleich lang. */
export function guessHold(image: PixelImage): Hold {
  const p = visible(image);
  const span = (f: (q: [number, number]) => number) => p.reduce((m, q) => Math.max(m, f(q)), -Infinity) - p.reduce((m, q) => Math.min(m, f(q)), Infinity);
  return span(([x, y]) => x + y) > 1.15 * span(([x, y]) => x - y) ? 'tool' : 'straight';
}

/** Wo die Hand zugreift, in Pixeln von links unten. */
export function gripOf(image: PixelImage, hold: Hold): [number, number] {
  // Fester Punkt, damit Bogen und Armbrust beim Spannen ruhig in der Hand bleiben.
  if (hold === 'bow') return [image.width * 0.235, image.height * 0.765];
  if (hold === 'crossbow') return [image.width * 0.66, image.height * 0.34];
  const p = visible(image);
  if (!p.length) return [image.width / 2, image.height / 2];
  const along = ([x, y]: [number, number]) => (hold === 'tool' ? x + y : y);
  const all = p.map(along), low = all.reduce((a, b) => Math.min(a, b)), high = all.reduce((a, b) => Math.max(a, b));
  const at = low + (high - low) * (hold === 'tool' ? 0.18 : 0.22);
  const near = p.filter((q) => Math.abs(along(q) - at) <= Math.max(1, image.width / 16));
  const across = (near.length ? near : p).reduce((s, [x, y]) => s + (hold === 'tool' ? x - y : x), 0) / (near.length || p.length);
  return hold === 'tool' ? [(at + across) / 2, (at - across) / 2] : [across, at];
}

/** 16 Pixel sind ein Block; feinere Bilder werden nicht größer, sondern feiner. */
export const buildItem = (image: PixelImage, hold: Hold, thickness: number, flat = false) => buildPixels([{
  image, px: 1 / Math.max(16, image.width, image.height), origin: gripOf(image, hold), back: flat ? 0 : -thickness / 32, front: flat ? 0 : thickness / 32, flat,
}]);

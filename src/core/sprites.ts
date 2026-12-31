import { hash } from './noise';
import { blankImage, mix, rgb, type PixelImage } from './pixels';

/** Selbst gezeichnete Pixelbilder für Partikel. Zeichen: 1 Farbe, 2 zweite Farbe, 3 Mischung, h heller, d dunkler, D zweite Farbe dunkler, w fast weiß. */
const map = (...rows: string[]) => rows;
const MAPS = {
  square: [map('1')],
  dust: [map('.11.', '1h11', '111d', '.dd.'), map('.1.', '1h1', '.d.'), map('11', '1d')],
  heart: [map('.11.11.', '1hh1111', '1h11111', '111111d', '.1111d.', '..11d..', '...d...')],
  broken: [map('.11.11.', '1h1.111', '1h1.111', '111.11d', '.1..1d.', '..1.d..', '...d...')],
  note: [map('..11111', '..12221', '..1...1', '..1...1', '111.111', '1h1.1h1', '111.111')],
  star: [map('...1...', '...h...', '..1h1..', '1hhwhh1', '..1h1..', '...h...', '...1...'), map('..1..', '..h..', '1hwh1', '..h..', '..1..'), map('.1.', '1w1', '.1.')],
  crit: [map('1.....1', '.1.h.1.', '..hwh..', '.hwwwh.', '..hwh..', '.1.h.1.', '1.....1'), map('1...1', '.hwh.', '.www.', '.hwh.', '1...1')],
  bubble: [map('..1111..', '.1....1.', '1.22...1', '1.2....1', '1......1', '1.....d1', '.1...d1.', '..1111..'), map('.111.', '12..1', '1...1', '1..d1', '.111.'), map('.1.', '1.1', '.1.')],
  spark: [map('.h.', 'hwh', '.h.'), map('h1', '1.'), map('w')],
  ember: [map('.1.', '1h1', '.1.'), map('11', '12'), map('2')],
  chunk: [map('11111', '1h111', '11111', '1111d', '111dd'), map('111.', '1h11', '111d', '11dd'), map('222', '2h2', '22D'), map('11', '1d')],
  leaf: [map('....11.', '..1111.', '.11h11.', '111h1d.', '11h1dd.', '.1ddd..', 'd......'), map('.111..', '11h11.', '1h111d', '.111dd', '..dd..'), map('..22.', '.2h22', '22h2D', '.2DD.', 'D....')],
  petal: [map('.111.', '11h11', '1h111', '.11d.'), map('.22.', '22h2', '.2D2', '..D.'), map('11.', 'h11', '.1d')],
  flake: [map('..1.1..', '1..h..1', '.1.h.1.', '..hwh..', '.1.h.1.', '1..h..1', '..1.1..'), map('.1.', '1w1', '.1.'), map('h1', '1h')],
  drop: [map('1', '1', '1', '1', 'h', 'h', 'h'), map('1', '1', 'h', 'h')],
  splash: [map('1.....1', '.1.h.1.', '.h.h.h.', '..hhh..'), map('.1.1.', '1.h.1', '.hhh.')],
  drip: [map('..1..', '..1..', '.111.', '1h111', '1h11d', '.11d.'), map('.1.', '1h1', '1hd', '.d.')],
  spiral: [map('.1111..', '1....1.', '1.11..1', '1.1.1.1', '1..11.1', '.1...1.', '..111..'), map('.111.', '1...1', '1.1.1', '..1.1', '111..')],
  portal: [map('.11.', '1221', '1h21', '.11.'), map('12', '21'), map('.1.', '121', '.1.')],
  glyph: [map('11111', '1...1', '1.1.1', '..1..', '111..'), map('1.1.1', '1.1.1', '111.1', '....1', '11111'), map('.111.', '1....', '111.1', '1...1', '1.111'), map('1...1', '.1.1.', '..1..', '.111.', '1.1.1'), map('111..', '..1..', '1.111', '1...1', '11..1'), map('1.111', '1...1', '11111', '1....', '111.1')],
  soul: [map('..111..', '.1hhh1.', '1h2h2h1', '1hhhhh1', '1hh2hh1', '.1hhh1.', '..1h1..', '...1...'), map('.111.', '12h21', '1hhh1', '.1h1.', '..1..')],
  skull: [map('.11111.', '1hhhhh1', '1h2h2h1', '1hhhhh1', '.1h2h1.', '.1hhh1.', '..1.1..')],
  slime: [map('.111.', '1hh11', '1h111', '1111d', '.1dd.'), map('111', '1h1', '1dd'), map('11', '1d')],
  firefly: [map('.....', '..1..', '.1w1.', '..1..', '.....'), map('.1.', '1w1', '.1.')],
  feather: [map('.....1', '...11h', '..1hh1', '.1hh1.', '1hh1..', '1d....', 'd.....')],
  confetti: [map('111', '111'), map('222', '222'), map('33', '33', '33'), map('hh', 'hh')],
  coin: [map('.1111.', '1hh111', '1h2211', '1h2211', '11111d', '.1ddd.')],
  gem: [map('..11..', '.1hh1.', '1hh111', '.111d.', '..1d..')],
  cobweb: [map('1..1..1', '.1.1.1.', '..111..', '1111111', '..111..', '.1.1.1.', '1..1..1')],
  sweep: [map('.......11111....', '....1hhhhhhh11..', '..1hhwwwwwwwhh1.', '.1hww11...11wwh1', '1hw1.........1wh', '1h1............1')],
  eye: [map('.111.', '1hh11', '1h2h1', '11h1d', '.1dd.')],
} satisfies Record<string, string[][]>;

type Drawn = keyof typeof MAPS | 'smoke' | 'flame' | 'cloud' | 'boom' | 'bolt' | 'ring' | 'flash';
export type Sprite = Drawn;

/** Runde, unregelmäßige Wölkchen: `n` Pixel breit, `hole` lässt die Mitte frei. */
function puff(n: number, seed: number, tone: (x: number, y: number, d: number) => number, hole = 0): string[] {
  const c = (n - 1) / 2;
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => {
    const d = Math.hypot(x - c, y - c) / (n / 2) + (hash(x >> 1, y >> 1, seed) - 0.5) * 0.36;
    return d > 1 || d < hole ? '.' : 'hh1133dd'[Math.min(7, Math.max(0, Math.floor(tone((x - c) / c, (y - c) / c, d) * 8)))];
  }).join(''));
}
function flame(seed: number): string[] {
  const n = 16;
  return Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, x) => {
    const u = (n - 1 - row) / (n - 1), lean = Math.sin(u * 4.5 + seed * 1.7) * 2 * u, tongue = Math.max(...[[7.5, 1, 5.6], [3.6 + (seed % 3), 0.55, 3.2], [11.6 - (seed % 2), 0.68, 3.4]].map(([c, tall, wide]) => {
      const v = u / tall;
      return v > 1 ? -1 : 1 - Math.abs(x - c - lean) / (wide * (v < 0.2 ? 0.8 + v : Math.pow(1 - (v - 0.2) / 0.8, 0.7) + 0.02));
    }));
    if (tongue <= 0) return '.';
    const heat = tongue * 0.9 + (1 - u) * 0.45 + (hash(x >> 1, row >> 1, seed + 3) - 0.5) * 0.22;
    return heat > 1.05 ? 'w' : heat > 0.8 ? 'h' : heat > 0.5 ? '1' : heat > 0.28 ? '3' : '2';
  }).join(''));
}
function bolt(seed: number): string[] {
  const h = 64, w = 32, grid = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  const run = (x: number, y: number, to: number, thick: number, salt: number) => {
    let dir = hash(salt, 1, seed) < 0.5 ? -1 : 1;
    for (let left = 0; y < to; y++, left--) {
      if (left <= 0) { left = 3 + Math.floor(hash(y, salt, seed) * 6); dir = -dir; if (thick > 1 && y > 8 && y < 48 && hash(y, salt + 9, seed) < 0.45) run(x, y, y + 8 + Math.floor(hash(y, 2, seed) * 12), 1, salt + y); }
      x += dir * (hash(y, salt + 1, seed) < 0.62 ? 1 : 0);
      x = Math.min(w - 4, Math.max(3, x));
      for (let i = -thick; i <= thick; i++) if (grid[y]?.[x + i] !== undefined && grid[y][x + i] !== 'w') grid[y][x + i] = Math.abs(i) === thick ? '1' : 'w';
    }
  };
  run(16, 0, h, 2, 5);
  return grid.map((r) => r.join(''));
}
const rings = (n: number, w: number) => Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => { const d = Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2); return d > n / 2 || d < n / 2 - w ? '.' : d > n / 2 - 1 ? '1' : 'h'; }).join(''));

const DRAWN: Record<string, () => string[][]> = {
  smoke: () => [12, 12, 10, 8, 8, 6].map((n, i) => puff(n, i * 7 + 2, (x, y, d) => 0.42 + y * 0.34 + x * 0.12 + d * 0.12)),
  cloud: () => [10, 9, 8, 6].map((n, i) => puff(n, i * 5 + 40, (_, y) => 0.2 + y * 0.25)),
  boom: () => [[16, 0], [16, 0.25], [14, 0.45], [12, 0.62]].map(([n, hole], i) => puff(n, i * 3 + 70, (_, y, d) => 0.12 + d * 0.62 + y * 0.12, hole)),
  flame: () => [0, 1, 2, 3].map(flame),
  bolt: () => [3, 4, 8, 11].map(bolt),
  ring: () => [rings(16, 2), rings(12, 2), rings(8, 1.6)],
  flash: () => [Array.from({ length: 15 }, (_, y) => Array.from({ length: 15 }, (_, x) => { const a = Math.abs(x - 7), b = Math.abs(y - 7), d = a * b * 1.1 + (a + b) * 0.55; return d < 2.2 ? 'w' : d < 4 ? 'h' : d < 5.2 ? '1' : '.'; }).join(''))],
};

const kept = new Map<string, PixelImage[]>();
/** Alle Bilder einer Sorte in den gewählten Farben. */
export function spriteFrames(sprite: Sprite, color: string, color2: string): PixelImage[] {
  const key = `${sprite}${color}${color2}`;
  let out = kept.get(key);
  if (out) return out;
  const a = rgb(color), b = rgb(color2), white = [255, 255, 255], black = [0, 0, 0];
  const tones: Record<string, number[]> = { 1: a, 2: b, 3: mix(a, b, 0.5), h: mix(a, white, 0.38), d: mix(a, black, 0.24), D: mix(b, black, 0.24), w: mix(a, white, 0.85) };
  const rows = sprite in MAPS ? MAPS[sprite as keyof typeof MAPS] as string[][] : DRAWN[sprite]();
  out = rows.map((m) => {
    const image = blankImage(Math.max(...m.map((r) => r.length)), m.length);
    m.forEach((r, y) => [...r].forEach((c, x) => { if (tones[c]) image.data.set([...tones[c], 255], (y * image.width + x) * 4); }));
    return image;
  });
  if (kept.size > 300) kept.clear();
  kept.set(key, out);
  return out;
}

/** Zerlegt einen Streifen aus gleich großen Bildern nebeneinander. */
export function splitStrip(image: PixelImage): PixelImage[] {
  const n = image.width % image.height === 0 ? Math.min(32, image.width / image.height) : 1, w = image.width / n;
  return Array.from({ length: n }, (_, f) => {
    const out = blankImage(w, image.height);
    for (let y = 0; y < image.height; y++) out.data.set(image.data.subarray((y * image.width + f * w) * 4, (y * image.width + (f + 1) * w) * 4), y * w * 4);
    return out;
  });
}

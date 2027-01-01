import { blankImage, mix, rgb, type PixelImage } from './pixels';
import { FACES, faceCells, PART_DEFS, pixelAt, type Part } from './skin';

/** Besatz (Armor Trims): ein Muster in acht Helligkeitsstufen, das die Farben eines Materials bekommt. */
export const PATTERNS = {
  sentry: 'Wache (Sentry)', dune: 'Düne (Dune)', coast: 'Küste (Coast)', wild: 'Wildnis (Wild)', ward: 'Hüter (Ward)', eye: 'Auge (Eye)', vex: 'Plagegeist (Vex)', tide: 'Gezeiten (Tide)', snout: 'Schnauze (Snout)',
  rib: 'Rippe (Rib)', spire: 'Turmspitze (Spire)', wayfinder: 'Wegfinder (Wayfinder)', shaper: 'Former (Shaper)', silence: 'Stille (Silence)', raiser: 'Aufzieher (Raiser)', host: 'Gastgeber (Host)', flow: 'Strömung (Flow)', bolt: 'Bolzen (Bolt)',
} as const;
export type Pattern = keyof typeof PATTERNS;
/** Hell, mittel, dunkel: Dazwischen entstehen die acht Stufen. */
const TRIM_TONES = {
  iron: ['#eef2f4', '#a9b3b7', '#434b50'], copper: ['#f4a27c', '#b9623f', '#4a2112'], gold: ['#fff2a0', '#e9b62f', '#7a4108'], lapis: ['#6f9df0', '#2a52b8', '#0d1c55'],
  emerald: ['#9af5b4', '#18b04e', '#06431c'], diamond: ['#d6fffa', '#45cfc6', '#0c5560'], netherite: ['#6b6369', '#3c363b', '#121012'], redstone: ['#ff6a50', '#c01a0c', '#420603'],
  amethyst: ['#e0b5ff', '#9059cc', '#341a63'], quartz: ['#fffdf8', '#dfd5c6', '#75695c'], resin: ['#ffb45e', '#f07a1c', '#7c2f0c'],
} as const;
export type TrimMaterial = keyof typeof TRIM_TONES;
export const TRIM_MATERIALS: Record<TrimMaterial, string> = { iron: 'Eisen', copper: 'Kupfer', gold: 'Gold', lapis: 'Lapislazuli', emerald: 'Smaragd', diamond: 'Diamant', netherite: 'Netherit', redstone: 'Redstone', amethyst: 'Amethyst', quartz: 'Quarz', resin: 'Harz' };
export interface Trim { pattern: Pattern; material: TrimMaterial }
export type Palette = number[][];

/** Acht Stufen von hell nach dunkel. Auf gleichem Material nimmt das Spiel dunklere, sonst sähe man das Muster nicht. */
export function paletteOf(material: TrimMaterial, darker = false): Palette {
  const [light, mid, dark] = TRIM_TONES[material].map(rgb);
  return Array.from({ length: 8 }, (_, i) => { const c = i < 3 ? mix(light, mid, i / 3) : mix(mid, dark, (i - 3) / 4); return darker ? mix(c, dark, 0.5) : c; });
}
export const trimColor = (material: TrimMaterial) => TRIM_TONES[material][1];
/** Graustufen, in denen Besatz-Bilder gezeichnet sind, falls ein Pack keine eigene Liste mitbringt. */
export const KEY_PALETTE: Palette = Array.from({ length: 8 }, (_, i) => [224 - i * 32, 224 - i * 32, 224 - i * 32]);
export const readPalette = (image: PixelImage): Palette => Array.from({ length: image.width }, (_, x) => [...image.data.subarray(x * 4, x * 4 + 3)]);

/** Tauscht die Stufen gegen die Farben des Materials. Farben, die keine Stufe sind, bleiben wie im Spiel stehen. */
export function paintTrim(image: PixelImage, keys: Palette, colors: Palette): PixelImage {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    let best = -1, near = 13;
    keys.forEach((k, n) => { const d = Math.abs(k[0] - data[i]) + Math.abs(k[1] - data[i + 1]) + Math.abs(k[2] - data[i + 2]); if (d < near) { near = d; best = n; } });
    if (best >= 0) data.set(colors[Math.min(colors.length - 1, Math.floor((best * colors.length) / keys.length))], i);
  }
  return { ...image, data };
}

/** Namen in Texturepacks: erst der Aufbau ab 1.21.2, dann der ältere. */
export const trimTextures = (pattern: Pattern, legs: boolean) => [`trims/entity/humanoid${legs ? '_leggings' : ''}/${pattern}`, `trims/models/armor/${pattern}${legs ? '_leggings' : ''}`];
export const paletteTextures = (name: string) => [`trims/color_palettes/${name}`, `palettes/trim/${name}`];
export const KEY_TEXTURES = ['trims/color_palettes/trim_palette', 'palettes/trim_base'];

/** Eigene Muster. Jede Zeile ist eine Pixelreihe von oben nach unten, von außen zur Mitte, der Rest ist gespiegelt.
 *  Reihenfolge: Helm (6 Reihen), Brust (11), Ärmel (6), Stiefel (6), Gürtel (5), Hosenbein (8). */
const DRAWN: Record<Pattern, string> = {
  sentry: '####/..../#..#/#.../#.../#### ##../#.../#.../#.../#.##/#..#/#.../#.../#.../#.../#### ##/../../../#./## ##/../../../#./## ####/..../#..#/..../#... ##/../../../#./../../..',
  dune: '...#/..##/.##./##../#.../#### #.../##../.##./..##/...#/..../...#/..##/.##./##../#... ../../.#/##/../## ../.#/##/../../## ####/.##./..##/...#/.... .#/##/../../../../../..',
  coast: '##../..##/..../####/..../#.#. ##../..##/..../..../####/..../..../####/..../.#.#/#.#. ##/../../##/../#. ##/../../../##/.. ####/..../.#.#/#.#./.... ../##/../../##/../../..',
  wild: '#..#/.#.#/..#./#.../.#../##.. ..#./.#../#..#/.#.#/..#./#..#/.#../..#./#..#/.#.#/#.#. #./.#/../../.#/#. #./.#/../../.#/#. #.#./.#.#/..#./.#../#... ../#./.#/../../#./../..',
  ward: '####/#..#/#.##/#.../##../#### ####/###./#..#/#.##/#.##/#..#/##../.##./..##/...#/#### ##/##/../../../## ##/#./../../../## ####/#.##/#..#/##../#... ##/#./../../../../../..',
  eye: '...#/.##./#..#/#.../.#../..## #.../..../..##/.#../#..#/#.##/#..#/.#../..##/..../#..# ../../##/#./##/.. ../##/#./##/../.. ##.#/..#./.#.#/..#./...# ../.#/#./.#/../../../..',
  vex: '#..#/##../.##./#.../##../.#.. #.../##../.##./..##/#..#/##../.##./..##/...#/#.../##.. #./##/.#/../../.. #./##/.#/../../.. #.../##../.##./..##/...# #./##/.#/../../../../..',
  tide: '.#../#..#/.#.#/..#./.#../#..# #.../.#../..#./.#../#..#/..#./.#../..#./...#/.##./#..# .#/#./../../.#/#. .#/#./../../.#/#. .#.#/#.#./..../##../..## .#/#./../../.#/#./../..',
  snout: '##../#.../..##/#.../#.../##.. ##../#.../..##/.#.#/.###/..##/..../..../..../##../#### ##/#./../../../## ../../.#/##/../.. ####/#.##/..##/..../.... ##/../../../.#/##/../..',
  rib: '...#/####/...#/####/..../#### #..#/...#/####/...#/####/...#/####/...#/.###/...#/...# ##/../##/../##/.. ##/../##/../../.. ####/...#/.###/...#/...# ##/../##/../##/../../..',
  spire: '#..#/#.##/#.#./#.#./##.#/.#.# #..#/#..#/#.##/#.#./#.#./##.#/.#.#/.#.#/##.#/#..#/#.## #./#./#./../.#/## #./#./#./../../## #.#./#.##/##.#/.#.#/...# #./#./#./#./../../../..',
  wayfinder: '...#/#.##/...#/#.../.#../#... #.../#.../...#/..##/.#.#/###./.#.#/..##/...#/#.../##.. ../../.#/##/.#/.. ../.#/##/.#/../.. ##../...#/..##/...#/.... .#/##/.#/../../../../..',
  shaper: '####/#.../#.##/#.../##../#### ####/#.../#.##/#.#./#.#./#.##/#.../####/..../.#.#/#### ##/#./#./#./##/.. ##/#./#./##/../.. ####/#..#/#.../####/.... ##/#./#./##/../../../..',
  silence: '####/#.##/##.#/#.../##../#.## ####/#.##/##.#/.#.#/##.#/#.##/#..#/####/.#.#/##.#/#.## ##/#./##/../.#/## ##/#./##/../../## ####/#.#./##.#/.#.#/#.## ##/#./##/../.#/##/../..',
  raiser: '...#/..##/.#.#/#.../#.../#.## ##../.##./...#/..##/.#.#/#..#/...#/...#/..../####/#..# .#/##/.#/.#/../.. .#/##/.#/../../## ####/#..#/...#/..##/.#.. .#/##/.#/.#/../../../..',
  host: '####/.###/...#/#.../..../##.. ####/.###/..##/..##/...#/...#/..../#.../##../.##./..## ##/.#/../../../## ##/.#/.#/../../.. ####/.###/..##/...#/.... ##/.#/.#/../../../../..',
  flow: '.##./#..#/#.#./.#../#.../.##. ##../..#./.##./#..#/#.#./.#../..##/.#../#..#/#.#./.#.. ##/#./.#/../../.. .#/#./##/../../.. .##./#..#/#.#./.#../..## .#/#./##/../../../../..',
  bolt: '#.#./##../.#../##../.#../#### #.../##../.#../.##./..#./.##./.#../.##./..##/...#/#..# #./##/.#/##/#./.. #./##/.#/.#/../.. #.#./###./..#./.##./.#.. #./##/.#/##/#./../../..',
};
const CUTS: [Part, number, number][] = [['head', 0, 7], ['body', 1, 11], ['armR', 2, 11], ['legR', 3, 5]], LEG_CUTS: [Part, number, number][] = [['body', 4, 4], ['legR', 5, 11]];

/** Zeichnet ein eigenes Muster in den Graustufen der Packs, aber nur dort, wo `armor` etwas hat. */
export function drawTrim(pattern: Pattern, legs: boolean, armor: PixelImage): PixelImage {
  const out = blankImage(64, 32), grids = DRAWN[pattern].split(' ').map((g) => g.split('/'));
  for (const [part, n, top] of legs ? LEG_CUTS : CUTS) {
    const { size, uv } = PART_DEFS[part], grid = grids[n];
    const on = (row: number, col: number) => grid[row]?.[col] === '#';
    for (const f of FACES) for (const c of faceCells(f, size)) {
      const across = f.axis === 2 ? c[0] : c[2], wide = f.axis === 2 ? size[0] : size[2];
      let row = top - c[1], col = Math.min(across, wide - 1 - across);
      // Der Scheitel des Helms trägt die oberste Reihe als Kamm von vorn nach hinten.
      if (f.axis === 1) { if (part !== 'head' || f.dir < 0) continue; row = c[2] === 0 || c[2] === 7 ? 0 : 1; col = Math.min(c[0], 7 - c[0]); }
      // Die Flanken liegen hinter den Armen: Dort laufen nur durchgehende Streifen herum.
      if (part === 'body' && f.axis === 0 && grid[row] !== '####') continue;
      if (!on(row, col)) continue;
      const [x, y] = pixelAt(f, c, size, uv), i = (y * 64 + x) * 4;
      if (armor.data[i + 3] < 128) continue;
      // Oberkanten glänzen, Unterkanten liegen im Schatten.
      const tone = f.axis === 1 ? 1 : !on(row - 1, col) ? 1 : !on(row + 1, col) ? 4 : 2;
      out.data.set([...KEY_PALETTE[tone], 255], i);
    }
  }
  return out;
}

import type { Field, PropValue } from './nodes';
import { blankImage, overlayImage, rgb, tintImage, type PixelImage } from './pixels';
import { FACES, faceCells, normalizeSkin, PART_DEFS, pixelAt, type Face, type Part, type SkinPixels } from './skin';
import type { Vec3 } from './nodes';
import { drawTrim, KEY_PALETTE, paintTrim, paletteOf, PATTERNS, TRIM_MATERIALS, type Pattern, type Trim, type TrimMaterial } from './trims';

/** Rüstung liegt wie im Spiel als aufgeblasene Hülle um die Körperteile. Bilder haben das alte Skin-Format (64 × 32). */
type Props = Record<string, PropValue>;
export const MATERIALS = { leather: 'Leder', chainmail: 'Kette', copper: 'Kupfer', iron: 'Eisen', gold: 'Gold', diamond: 'Diamant', netherite: 'Netherit' } as const;
export type Material = keyof typeof MATERIALS | 'turtle';
export const SLOTS = { armorHead: 'Helm', armorBody: 'Brustpanzer', armorLegs: 'Hose', armorFeet: 'Stiefel' } as const;
export type Slot = keyof typeof SLOTS;
export const wearsArmor = (p: Props) => Object.keys(SLOTS).some((s) => p[s] !== 'none');

export const LEATHER = '#a06540';
export const trimKey = (slot: string) => `${slot}Trim`;
export const trimMaterialKey = (slot: string) => `${slot}TrimMaterial`;
export const colorKey = (slot: string) => `${slot}Color`;
/** Die 16 Farbstoffe des Spiels. */
export const DYES: [string, string][] = [['#f9fffe', 'Weiß'], ['#9d9d97', 'Hellgrau'], ['#474f52', 'Grau'], ['#1d1d21', 'Schwarz'], ['#835432', 'Braun'], ['#b02e26', 'Rot'], ['#f9801d', 'Orange'], ['#fed83d', 'Gelb'], ['#80c71f', 'Hellgrün'], ['#5e7c16', 'Grün'], ['#169c9c', 'Türkis'], ['#3ab3da', 'Hellblau'], ['#3c44aa', 'Blau'], ['#8932b8', 'Violett'], ['#c74ebd', 'Magenta'], ['#f38baa', 'Rosa']];

/** Wie ein angezogenes Teil aussieht. */
export interface Piece { material: Material; legs: boolean; tint: string; trim: Trim | null }
export const pieceOf = (p: Props, slot: Slot): Piece => ({
  material: p[slot] as Material, legs: slot === 'armorLegs', tint: p[slot] === 'leather' ? (p[colorKey(slot)] as string) : '',
  trim: p[trimKey(slot)] === 'none' ? null : { pattern: p[trimKey(slot)] as Pattern, material: p[trimMaterialKey(slot)] as TrimMaterial },
});
export const pieceKey = ({ material, legs, tint, trim }: Piece) => [material, legs, tint, trim?.pattern, trim && trim.material].join();
/** Bis 2.4 hatte Leder eine gemeinsame Farbe für alle Teile. */
export const splitLeather = (p: Record<string, unknown>) => (typeof p.armorColor === 'string' ? { ...Object.fromEntries(Object.keys(SLOTS).map((s) => [colorKey(s), p.armorColor])), ...p } : p);

export const ARMOR_FIELDS: Field[] = [
  ...Object.entries(SLOTS).map(([key, label]): Field => ({
    key, label, kind: 'choice', default: 'none',
    options: [{ value: 'none', label: 'Keine' }, ...Object.entries(MATERIALS).map(([value, name]) => ({ value, label: name })), ...(key === 'armorHead' ? [{ value: 'turtle', label: 'Schildkrötenpanzer' }] : [])],
  })),
  ...Object.entries(SLOTS).flatMap(([key, label]): Field[] => [
    { key: trimKey(key), label: `${label}: Besatz`, kind: 'choice', default: 'none', options: [{ value: 'none', label: 'Keiner' }, ...Object.entries(PATTERNS).map(([value, name]) => ({ value, label: name }))] },
    { key: trimMaterialKey(key), label: `${label}: Besatz aus`, kind: 'choice', default: 'gold', options: Object.entries(TRIM_MATERIALS).map(([value, name]) => ({ value, label: name })) },
    { key: colorKey(key), label: `${label}: Lederfarbe`, kind: 'color', default: LEATHER },
  ]),
  { key: 'armorPack', label: 'Texturen', kind: 'pack', default: '', showIf: wearsArmor },
];
export const ARMOR_KEYS = new Set(ARMOR_FIELDS.map((f) => f.key));

/** Welche Rüstungsteile an einem Körperteil sitzen und wie weit sie abstehen, in Pixeln.
 *  Leicht verschieden, damit sich benachbarte Hüllen nicht flimmernd überlagern. */
export const ARMOR_ON: Record<Part, { slot: Slot; grow: number }[]> = {
  head: [{ slot: 'armorHead', grow: 1 }],
  body: [{ slot: 'armorBody', grow: 1.02 }, { slot: 'armorLegs', grow: 0.54 }],
  armR: [{ slot: 'armorBody', grow: 0.98 }], armL: [{ slot: 'armorBody', grow: 0.96 }],
  legR: [{ slot: 'armorLegs', grow: 0.5 }, { slot: 'armorFeet', grow: 1 }], legL: [{ slot: 'armorLegs', grow: 0.47 }, { slot: 'armorFeet', grow: 0.97 }],
};

/** Namen der Bilder in Texturepacks: erst der Aufbau ab 1.21.2, dann der ältere. */
export function armorTextures(material: Material, legs: boolean): { base: string; over?: string }[] {
  const now = `entity/equipment/humanoid${legs ? '_leggings' : ''}/${material === 'turtle' ? 'turtle_scute' : material}`, old = `models/armor/${material}_layer_${legs ? 2 : 1}`;
  return [now, old].map((base) => ({ base, ...(material === 'leather' && { over: `${base}_overlay` }) }));
}
/** Alle Maße der Hülle sind Vielfache von 4, deshalb gehen auch Zwischengrößen wie 96 × 48. */
export const fitsArmor = ({ width, height }: PixelImage) => width % 16 === 0 && width >= 64 && (height === width / 2 || height === width);
/** Oben liegt alles, was Rüstung braucht. So passen auch quadratische Bilder zu halbhohen. */
const upperHalf = (i: PixelImage): PixelImage => (i.height === i.width ? { width: i.width, height: i.width / 2, data: i.data.slice(0, i.data.length / 2) } : i);
/** Macht aus dem Bild eine Hülle im Skin-Format. Leder ist grau und bekommt erst hier seine Farbe, zuletzt kommt der fertig gefärbte Besatz darauf. */
export function armorSkin(image: PixelImage, over: PixelImage | null, tint: string | null, trim: PixelImage | null = null): SkinPixels | null {
  if (!fitsArmor(image)) return null;
  let all = tint ? tintImage(image, tint) : image;
  if (over) all = overlayImage(all, over);
  if (trim) all = overlayImage(upperHalf(all), upperHalf(trim));
  // Sehr feine Packs werden vergröbert, sonst hätte eine Figur Hunderttausende Flächen.
  if (all.width > 256) {
    const f = all.width / 256, small = { width: 256, height: all.height / f, data: new Uint8ClampedArray(256 * (all.height / f) * 4) };
    for (let y = 0; y < small.height; y++) for (let x = 0; x < 256; x++) small.data.set(all.data.subarray((Math.floor((y + 0.5) * f) * all.width + Math.floor((x + 0.5) * f)) * 4).subarray(0, 4), (y * 256 + x) * 4);
    all = small;
  }
  return normalizeSkin(all.width, all.height, all.data);
}

/** Dunkel, mittel, hell, Glanz, Verzierung. */
const TONES: Record<Material, string[]> = {
  leather: ['#8c8c8c', '#b4b4b4', '#d0d0d0', '#ececec', '#6e6e6e'], chainmail: ['#55585c', '#7c8086', '#a0a4aa', '#c9cdd2', '#6a6d72'], copper: ['#8f4a2e', '#c06a45', '#e08a5f', '#ffb48c', '#5fa58c'],
  iron: ['#8a8d92', '#bcbfc4', '#dcdee1', '#ffffff', '#a2a5ab'], gold: ['#b5771c', '#e3ac2f', '#fbd64d', '#fff3a0', '#c98c1f'], diamond: ['#1f8d8a', '#38c2ba', '#6be6dc', '#d2fffa', '#2aa6a2'],
  netherite: ['#2a272a', '#413c40', '#575156', '#7d757b', '#6b4a3a'], turtle: ['#2f6b2f', '#478f3f', '#62ad50', '#8fd070', '#c9b98a'],
};
const drawn = new Map<string, SkinPixels>();
const plain = new Map<string, PixelImage>();
/** Eigener Besatz über der eigenen Zeichnung. Ketten haben Löcher, dort zählt die Form des Eisenteils. */
export const drawnTrim = ({ material, legs, trim }: Piece): PixelImage | null =>
  trim && paintTrim(drawTrim(trim.pattern, legs, armorImage(material === 'chainmail' ? 'iron' : material, legs)), KEY_PALETTE, paletteOf(trim.material, trim.material === material));
/** Eigene Zeichnung, wenn kein Texturepack gewählt ist oder darin das Teil fehlt. */
export function drawnArmor(piece: Piece): SkinPixels {
  const key = pieceKey(piece), known = drawn.get(key);
  if (known) return known;
  const skin = armorSkin(armorImage(piece.material, piece.legs), null, piece.tint || null, drawnTrim(piece))!;
  drawn.set(key, skin);
  // Beim Ziehen an der Farbe entstehen viele Zwischenstände.
  if (drawn.size > 120) drawn.delete(drawn.keys().next().value!);
  return skin;
}
export function armorImage(material: Material, legs: boolean): PixelImage {
  const key = [material, legs].join(), known = plain.get(key);
  if (known) return known;
  const image = blankImage(64, 32), tones = TONES[material].map(rgb), [LOW, MID, HIGH, SHINE, TRIM] = [0, 1, 2, 3, 4];
  const paint = (part: Part, fn: (side: 'front' | 'back' | 'side' | 'top' | 'bottom', c: Vec3, f: Face) => number | null) => {
    const { size, uv } = PART_DEFS[part];
    for (const f of FACES) for (const c of faceCells(f, size)) {
      const side = f.axis === 2 ? (f.dir > 0 ? 'front' : 'back') : f.axis === 1 ? (f.dir > 0 ? 'top' : 'bottom') : 'side', tone = fn(side, c, f);
      if (tone === null) continue;
      const [x, y] = pixelAt(f, c, size, uv);
      // Kettenhemd: Jede zweite Masche ist offen, Ränder bleiben geschlossen.
      if (material === 'chainmail' && tone !== TRIM && tone !== SHINE && (x + y) % 2) continue;
      image.data.set([...tones[tone], 255], (y * 64 + x) * 4);
    }
  };
  /** Licht von oben links, dazu ein paar unregelmäßige Pixel. */
  const shade = (x: number, y: number, low: number, high: number) => (y >= high ? SHINE : y <= low ? LOW : (x * 5 + y * 3) % 7 === 0 ? HIGH : x <= 1 ? HIGH : MID);
  if (legs) {
    paint('body', (side, [x, y]) => (side === 'top' || side === 'bottom' || y > 4 ? null : y === 4 ? TRIM : y === 3 && side === 'front' && (x === 3 || x === 4) ? SHINE : shade(x, y, 0, 9)));
    paint('legR', (side, [x, y]) => (side === 'bottom' ? null : side === 'top' ? MID : y < 3 ? null : y === 3 ? TRIM : side === 'front' && y > 4 && y < 8 && x > 0 && x < 3 ? (y === 7 ? SHINE : HIGH) : shade(x, y, 4, 11)));
  } else {
    paint('head', (side, [x, y, z]) => {
      if (side === 'bottom') return null;
      if (side === 'top') return x === 0 || x === 7 || z === 0 || z === 7 ? HIGH : (x + z) % 5 === 0 ? SHINE : MID;
      if (side === 'front') return y > 5 ? (y === 7 ? SHINE : HIGH) : y === 5 ? TRIM : (x === 0 || x === 7) && y > 1 ? (y === 2 ? LOW : MID) : null;
      if (side === 'side') return y < 2 || (y < 4 && z < 7 && z > 4) ? null : y === 2 ? TRIM : shade(7 - z, y, 2, 7);
      return y < 2 ? null : y === 2 ? TRIM : shade(x, y, 2, 7);
    });
    paint('body', (side, [x, y]) => {
      if (side === 'top') return x < 2 || x > 5 ? HIGH : null;
      if (side === 'bottom') return null;
      if (side === 'side') return y > 9 || y < 1 ? null : y === 1 ? TRIM : shade(x, y, 2, 9);
      if (side === 'front' && ((y === 11 && x > 1 && x < 6) || (y === 10 && x > 2 && x < 5))) return null;
      if (y < 1) return x > 1 && x < 6 ? TRIM : null;
      if (side === 'front' && y > 5 && y < 10 && x > 0 && x < 7) return y === 9 ? SHINE : y === 6 ? LOW : x === 3 || x === 4 ? MID : HIGH;
      return y === 1 ? TRIM : shade(x, y, 2, 11);
    });
    paint('armR', (side, [x, y]) => (side === 'bottom' ? null : side === 'top' ? HIGH : y < 6 ? null : y === 6 ? TRIM : y === 11 ? SHINE : shade(x, y, 7, 12)));
    paint('legR', (side, [x, y]) => (side === 'top' ? null : side === 'bottom' ? LOW : y > 5 ? null : y === 5 ? TRIM : y === 0 ? LOW : side === 'front' && y < 3 ? (y === 2 ? SHINE : HIGH) : shade(x, y, 0, 9)));
  }
  plain.set(key, image);
  return image;
}

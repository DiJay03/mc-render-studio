import { BufferAttribute, BufferGeometry, Color } from 'three';

/** RGBA-Bild, oberste Zeile zuerst. */
export interface PixelImage { width: number; height: number; data: Uint8ClampedArray }

export const LINEAR = Float32Array.from({ length: 256 }, (_, i) => new Color().setRGB(i / 255, 0, 0, 'srgb').r);

export const blankImage = (width: number, height: number): PixelImage => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
export const alphaAt = ({ width, height, data }: PixelImage, x: number, y: number) =>
  (x < 0 || y < 0 || x >= width || y >= height ? 0 : data[(y * width + x) * 4 + 3]);

export const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** Multipliziert ein graues Bild mit einer Farbe, wie das Spiel es bei Gras und Laub macht. */
export function tintImage(image: PixelImage, hex: string): PixelImage {
  const c = rgb(hex), data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) data[i + k] = (data[i + k] * c[k]) / 255;
  return { ...image, data };
}
/** Legt `top` über `base`. Größen dürfen verschieden sein, das feinere Bild bestimmt die Auflösung. */
export function overlayImage(base: PixelImage, top: PixelImage): PixelImage {
  const width = Math.max(base.width, top.width), height = Math.max(base.height, top.height), out = blankImage(width, height);
  const from = (i: PixelImage, x: number, y: number) => (Math.floor((y * i.height) / height) * i.width + Math.floor((x * i.width) / width)) * 4;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const a = from(base, x, y), b = from(top, x, y), t = top.data[b + 3] / 255, o = (y * width + x) * 4;
    for (let k = 0; k < 3; k++) out.data[o + k] = base.data[a + k] * (1 - t) + top.data[b + k] * t;
    out.data[o + 3] = Math.max(base.data[a + 3], top.data[b + 3]);
  }
  return out;
}

export interface PixelLayer {
  image: PixelImage;
  /** Kantenlänge eines Pixels in Blöcken. */
  px: number;
  /** Bildpunkt (von links unten, in Pixeln), der im Ursprung liegt. */
  origin: [number, number];
  back: number; front: number;
  /** Eigene Farbe für die Seitenwände, sonst gilt die des Pixels. */
  side?: [number, number, number];
  /** Nur Vorder- und Rückseite, ohne Dicke. */
  flat?: boolean;
}

/** Gibt jedem sichtbaren Pixel Dicke. Materialgruppe 0 = deckend, 1 = halbtransparent, wie bei Figuren. */
export function buildPixels(layers: PixelLayer[]): BufferGeometry {
  const parts = [0, 1].map(() => ({ pos: [] as number[], nor: [] as number[], col: [] as number[] }));
  for (const { image, px, origin, back, front, side, flat } of layers) {
    // 0 = leer, 1 = halbtransparent, 2 = deckend
    const solidity = (x: number, y: number) => { const a = alphaAt(image, x, y); return a > 250 ? 2 : a > 12 ? 1 : 0; };
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const own = solidity(x, y);
      if (!own) continue;
      const i = (y * image.width + x) * 4, alpha = own === 2 ? 1 : image.data[i + 3] / 255;
      const face = [LINEAR[image.data[i]], LINEAR[image.data[i + 1]], LINEAR[image.data[i + 2]], alpha];
      const wall = side ? [...side.map((c) => LINEAR[c]), alpha] : face;
      const l = (x - origin[0]) * px, r = (x + 1 - origin[0]) * px, t = (image.height - y - origin[1]) * px, b = (image.height - y - 1 - origin[1]) * px;
      const part = parts[own === 2 ? 0 : 1];
      /** Ecken gegen den Uhrzeigersinn, von außen gesehen. */
      const quad = (c: number[][], n: number[], color: number[]) => {
        for (const k of [0, 1, 2, 0, 2, 3]) { part.pos.push(...c[k]); part.nor.push(...n); part.col.push(...color); }
      };
      quad([[l, b, front], [r, b, front], [r, t, front], [l, t, front]], [0, 0, 1], face);
      quad([[r, b, back], [l, b, back], [l, t, back], [r, t, back]], [0, 0, -1], face);
      if (flat) continue;
      const open = (dx: number, dy: number) => { const o = solidity(x + dx, y + dy); return !(o === 2 || (o === 1 && own === 1)); };
      if (open(-1, 0)) quad([[l, b, back], [l, b, front], [l, t, front], [l, t, back]], [-1, 0, 0], wall);
      if (open(1, 0)) quad([[r, b, front], [r, b, back], [r, t, back], [r, t, front]], [1, 0, 0], wall);
      if (open(0, -1)) quad([[l, t, front], [r, t, front], [r, t, back], [l, t, back]], [0, 1, 0], wall);
      if (open(0, 1)) quad([[l, b, back], [r, b, back], [r, b, front], [l, b, front]], [0, -1, 0], wall);
    }
  }
  const g = new BufferGeometry();
  const join = (key: 'pos' | 'nor' | 'col', size: number) => {
    const out = new Float32Array(parts[0][key].length + parts[1][key].length);
    out.set(parts[0][key]);
    out.set(parts[1][key], parts[0][key].length);
    return new BufferAttribute(out, size);
  };
  g.setAttribute('position', join('pos', 3));
  g.setAttribute('normal', join('nor', 3));
  g.setAttribute('color', join('col', 4));
  const solid = parts[0].pos.length / 3, glass = parts[1].pos.length / 3;
  g.addGroup(0, solid, 0);
  if (glass) g.addGroup(solid, glass, 1);
  return g;
}

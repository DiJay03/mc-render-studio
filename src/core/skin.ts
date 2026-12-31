import type { Vec3 } from './nodes';

/** Skin als rohe RGBA-Pixel, immer im quadratischen 64er-Layout (oder ein Vielfaches davon). */
export interface SkinPixels { size: number; data: Uint8ClampedArray }

export const PARTS = ['head', 'body', 'armR', 'armL', 'legR', 'legL'] as const;
export type Part = (typeof PARTS)[number];
export type OverlayMode = '3d' | 'flat' | 'off';

interface PartDef {
  label: string;
  parent: 'character' | 'body';
  /** Drehpunkt relativ zum Drehpunkt des Elternteils, in Pixeln. Die Figur blickt nach +Z, ihre rechte Seite ist −X. */
  pivot: Vec3;
  /** Ecke des Quaders relativ zum Drehpunkt. */
  min: Vec3;
  size: Vec3;
  uv: [number, number];
  overlayUv: [number, number];
  /** Leicht verschieden, damit sich benachbarte Overlays nicht flimmernd überlagern. */
  inflate: number;
}

export const PART_DEFS: Record<Part, PartDef> = {
  head: { label: 'Kopf', parent: 'body', pivot: [0, 12, 0], min: [-4, 0, -4], size: [8, 8, 8], uv: [0, 0], overlayUv: [32, 0], inflate: 0.5 },
  body: { label: 'Torso', parent: 'character', pivot: [0, 12, 0], min: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], overlayUv: [16, 32], inflate: 0.31 },
  armR: { label: 'Rechter Arm', parent: 'body', pivot: [-5, 10, 0], min: [-3, -10, -2], size: [4, 12, 4], uv: [40, 16], overlayUv: [40, 32], inflate: 0.25 },
  armL: { label: 'Linker Arm', parent: 'body', pivot: [5, 10, 0], min: [-1, -10, -2], size: [4, 12, 4], uv: [32, 48], overlayUv: [48, 48], inflate: 0.25 },
  legR: { label: 'Rechtes Bein', parent: 'character', pivot: [-2, 12, 0], min: [-2, -12, -2], size: [4, 12, 4], uv: [0, 16], overlayUv: [0, 32], inflate: 0.28 },
  legL: { label: 'Linkes Bein', parent: 'character', pivot: [2, 12, 0], min: [-2, -12, -2], size: [4, 12, 4], uv: [16, 48], overlayUv: [0, 48], inflate: 0.22 },
};

/** Quader eines Körperteils; Slim-Arme sind 3 statt 4 Pixel breit und liegen weiter am Torso an. */
export function partBox(part: Part, slim: boolean): { min: Vec3; size: Vec3 } {
  const { min, size } = PART_DEFS[part];
  if (!slim || (part !== 'armR' && part !== 'armL')) return { min, size };
  return { min: part === 'armR' ? [-2, min[1], min[2]] : min, size: [3, size[1], size[2]] };
}

/** Seite eines Quaders: Achse (0 = x, 1 = y, 2 = z) und Richtung. */
export interface Face { axis: 0 | 1 | 2; dir: 1 | -1 }
export const FACES: Face[] = ([0, 1, 2] as const).flatMap((axis) => [{ axis, dir: 1 as const }, { axis, dir: -1 as const }]);

/** Minecraft-Box-UV: Welcher Skin-Pixel liegt auf Zelle `c` der Seite `f`? */
export function pixelAt(f: Face, c: Vec3, [w, h, d]: Vec3, [u, v]: readonly [number, number]): [number, number] {
  const [x, y, z] = c;
  if (f.axis === 1) return [u + d + (f.dir > 0 ? 0 : w) + x, v + z];
  const row = v + d + h - 1 - y;
  if (f.axis === 2) return f.dir > 0 ? [u + d + x, row] : [u + 2 * d + w + (w - 1 - x), row];
  return f.dir > 0 ? [u + d + w + (d - 1 - z), row] : [u + z, row];
}

/** Alle Zellen einer Seite. */
export function* faceCells(f: Face, size: Vec3): Generator<Vec3> {
  const range = (i: number) => (i === f.axis ? [f.dir > 0 ? size[i] - 1 : 0] : Array.from({ length: size[i] }, (_, n) => n));
  for (const x of range(0)) for (const y of range(1)) for (const z of range(2)) yield [x, y, z];
}

/** Slim-Skins lassen die letzten zwei Spalten des rechten Arms leer. */
export function isSlimSkin({ size, data }: SkinPixels): boolean {
  const k = size / 64;
  for (let y = 20 * k; y < 32 * k; y++) for (let x = 54 * k; x < 56 * k; x++) if (data[(y * size + x) * 4 + 3] > 0) return false;
  return true;
}

export const isValidSkinSize = (w: number, h: number) => w >= 64 && w <= 512 && w % 64 === 0 && (h === w || h === w / 2);

/** Bringt Skins im alten 64×32-Format ins heutige Layout: linke Gliedmaßen sind gespiegelte rechte. */
export function normalizeSkin(width: number, height: number, src: Uint8ClampedArray): SkinPixels {
  const data = new Uint8ClampedArray(width * width * 4);
  data.set(src);
  if (height === width) return { size: width, data };
  const k = width / 64;
  const at = ([x, y]: [number, number]) => (y * width + x) * 4;
  for (const [from, to] of [[[0, 16], [16, 48]], [[40, 16], [32, 48]]] as const) {
    const size: Vec3 = [4 * k, 12 * k, 4 * k];
    for (const f of FACES) for (const c of faceCells(f, size)) {
      const target: Face = f.axis === 0 ? { axis: 0, dir: f.dir > 0 ? -1 : 1 } : f;
      const s = at(pixelAt(f, c, size, [from[0] * k, from[1] * k]));
      const t = at(pixelAt(target, [size[0] - 1 - c[0], c[1], c[2]], size, [to[0] * k, to[1] * k]));
      for (let i = 0; i < 4; i++) data[t + i] = data[s + i];
    }
  }
  // Viele alte Skins haben eine komplett gefüllte Hut-Fläche; Minecraft blendet sie dann aus.
  let holes = false;
  for (let y = 0; y < 16 * k && !holes; y++) for (let x = 32 * k; x < width; x++) if (data[at([x, y]) + 3] < 128) { holes = true; break; }
  if (!holes) for (let y = 0; y < 16 * k; y++) for (let x = 32 * k; x < width; x++) data[at([x, y]) + 3] = 0;
  return { size: width, data };
}

/** Eigener Start-Skin mit zweiter Schicht (Haare, Kapuzenpulli, Schuhe). Passt auf Classic und Slim. */
export function defaultSkin(): SkinPixels {
  const data = new Uint8ClampedArray(64 * 64 * 4);
  type Paint = (f: Face, c: Vec3, s: Vec3) => string | null;
  const paint = (part: Part, layer: 'uv' | 'overlayUv', fn: Paint) => {
    const { size, [layer]: uv } = PART_DEFS[part];
    for (const f of FACES) for (const c of faceCells(f, size)) {
      const hex = fn(f, c, size);
      if (!hex) continue;
      const [x, y] = pixelAt(f, c, size, uv);
      const n = parseInt(hex.slice(1), 16);
      data.set([n >> 16, (n >> 8) & 255, n & 255, 255], (y * 64 + x) * 4);
    }
  };
  const SKIN = '#d99a6c', HAIR = '#4a2b1a', HAIR_L = '#5f3a22', HOOD = '#2f9c8f', HOOD_D = '#24786f', PANTS = '#3a4668', SHOE = '#e9e6df';
  const front = (f: Face) => f.axis === 2 && f.dir > 0;
  paint('head', 'uv', (f, [x, y, z]) => {
    if (front(f)) {
      if (y === 3 && (x === 1 || x === 6)) return '#ffffff';
      if (y === 3 && (x === 2 || x === 5)) return '#2c6fb5';
      if (y === 2 && (x === 3 || x === 4)) return '#c07f55';
      if (y === 1 && x > 1 && x < 6) return '#b06a4a';
      return y > 6 ? HAIR : SKIN;
    }
    if (f.axis === 1) return f.dir > 0 ? HAIR : '#c98a5e';
    if (f.axis === 0) return y > 4 || z < 3 ? HAIR : SKIN;
    return y > 1 ? HAIR : SKIN;
  });
  paint('head', 'overlayUv', (f, [x, y, z]) => {
    const tone = (x + z * 3 + y) % 4 === 0 ? HAIR_L : HAIR;
    if (f.axis === 1) return f.dir > 0 ? tone : null;
    if (front(f)) return y > 6 || (y > 5 && x !== 3 && x !== 4) || (y > 4 && x === 0) ? tone : null;
    if (f.axis === 0) return y > 5 || (y > 2 && z < 3) ? tone : null;
    return y > 2 ? tone : null;
  });
  paint('body', 'uv', (f, [x, y]) => (y < 1 ? '#6b4a2c' : front(f) && (x === 3 || x === 4) && y > 9 ? SKIN : HOOD));
  paint('body', 'overlayUv', (f, [x, y]) => {
    if (f.axis === 1) return null;
    if (front(f)) return (y > 1 && y < 5 && x > 0 && x < 7) || ((x === 2 || x === 5) && y > 7 && y < 11) ? (y > 7 ? '#f2f2ee' : HOOD_D) : null;
    return y > 9 ? HOOD_D : null;
  });
  for (const p of ['armR', 'armL'] as const) {
    paint(p, 'uv', (f, [, y]) => ((f.axis === 1 && f.dir < 0) || y < 3 ? SKIN : HOOD));
    paint(p, 'overlayUv', (f, [, y]) => (f.axis !== 1 && y > 2 && y < 5 ? HOOD_D : null));
  }
  for (const p of ['legR', 'legL'] as const) {
    paint(p, 'uv', (f, [, y]) => ((f.axis === 1 && f.dir < 0) || y < 2 ? SHOE : PANTS));
    paint(p, 'overlayUv', (_, [, y]) => (y < 2 ? (y === 0 ? '#c9c5bc' : SHOE) : null));
  }
  return { size: 64, data };
}

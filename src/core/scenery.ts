import { Quads } from './quads';
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import { hash, smooth } from './noise';
import { blankImage, buildPixels, LINEAR, mix, rgb, tintImage, type PixelImage } from './pixels';
import type { PropValue, Vec3 } from './nodes';

type Props = Record<string, PropValue>;
type Rgba = [number, number, number, number];
const linear = (hex: string, a = 1): Rgba => [...rgb(hex).map((v) => LINEAR[v]), a] as Rgba;
const blend = (a: string, b: string, t: number) => mix(rgb(a), rgb(b), t).map((v) => LINEAR[v]);

/** Eckige Wolkenplatten in einem Feld der Größe `area` um den Ursprung. */
export function buildClouds(p: Props, area: Vec3): BufferGeometry {
  const cell = p.size as number, seed = p.seed as number, layers = p.style === 'puffy' ? 3 : 1;
  const nx = Math.min(200, Math.max(1, Math.round(area[0] / cell))), nz = Math.min(200, Math.max(1, Math.round(area[2] / cell)));
  // Gezählt wird ab der Mitte: So bleiben die Wolken beim Vergrößern des Feldes, wo sie sind.
  const ox = Math.floor(nx / 2), oz = Math.floor(nz / 2), values = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const a = x - ox, b = z - oz;
    const edge = Math.max(Math.abs((x + 0.5) / nx - 0.5), Math.abs((z + 0.5) / nz - 0.5)) * 2;
    values[z * nx + x] = smooth(a / 4.5, b / 3, seed) * 0.62 + smooth(a / 1.7, b / 1.5, seed + 1) * 0.38 - Math.max(0, edge - 0.75) * 1.6;
  }
  const sorted = [...values].sort((a, b) => b - a), amount = (p.amount as number) / 100;
  const limits = Array.from({ length: layers }, (_, l) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * amount * [1, 0.62, 0.3][l]))]);
  const filled = (x: number, y: number, z: number) => x >= 0 && z >= 0 && x < nx && z < nz && y >= 0 && y < layers && values[z * nx + x] > limits[y];
  const q = new Quads(), color = linear(p.color as string, (p.opacity as number) / 100);
  const [sx, sy, sz] = [area[0] / nx, area[1] / layers, area[2] / nz];
  for (let y = 0; y < layers; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    if (!filled(x, y, z)) continue;
    const min: Vec3 = [x * sx - area[0] / 2, y * sy - area[1] / 2, z * sz - area[2] / 2], max: Vec3 = [min[0] + sx, min[1] + sy, min[2] + sz];
    for (let axis = 0; axis < 3; axis++) for (const dir of [1, -1] as const) {
      const n = [x, y, z];
      n[axis] += dir;
      if (!filled(n[0], n[1], n[2])) q.face(min, max, axis, dir, color);
    }
  }
  return q.build();
}

/** Wasser in kleinen Stufen mit hellen Streifen. Die Oberfläche liegt bei y = 0, `area[1]` ist die Tiefe. */
export function buildWater(p: Props, area: Vec3): BufferGeometry {
  const count = (a: number) => Math.min(160, Math.max(2, Math.round(a * 4)));
  const nx = count(area[0]), nz = count(area[2]), seed = p.seed as number, alpha = (p.opacity as number) / 100;
  const ox = Math.floor(nx / 2), oz = Math.floor(nz / 2), [sx, sz] = [area[0] / nx, area[2] / nz], step = (p.waves as number) / 16, foam = (p.foam as number) / 100;
  const deep = p.color as string, light = p.foamColor as string;
  const tones = [0, 0.09, 0.2].map((t) => [...blend(deep, light, t), alpha]), crest = [...blend(deep, light, 0.85), Math.min(1, alpha + 0.1)];
  const level = (x: number, z: number) => {
    const a = (x - ox) * sx, b = (z - oz) * sz, bend = smooth(a / 3, b / 3, seed + 2) * 2.4;
    return smooth(a / 3.2 + bend, b / 0.9 + bend, seed);
  };
  const height = new Int8Array(nx * nz), bright = new Uint8Array(nx * nz);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const v = level(x, z), i = z * nx + x;
    height[i] = v < 0.38 ? 0 : v < 0.66 ? 1 : 2;
    bright[i] = v > 1 - foam * 0.6 && hash((x - ox) >> 1, z - oz, seed + 3) > 0.25 ? 1 : 0;
  }
  const q = new Quads(), bottom = -area[1];
  const top = (x: number, z: number) => (x < 0 || z < 0 || x >= nx || z >= nz ? bottom : Math.max(bottom, (height[z * nx + x] - 2) * step));
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const i = z * nx + x, color = bright[i] ? crest : tones[height[i]], y = top(x, z);
    const x0 = x * sx - area[0] / 2, z0 = z * sz - area[2] / 2;
    const box = (low: number): [Vec3, Vec3] => [[x0, low, z0], [x0 + sx, y, z0 + sz]];
    q.face(...box(bottom), 1, 1, color);
    for (const [axis, dir, nxt] of [[0, 1, top(x + 1, z)], [0, -1, top(x - 1, z)], [2, 1, top(x, z + 1)], [2, -1, top(x, z - 1)]] as const) if (nxt < y) q.face(...box(nxt), axis, dir, color);
  }
  return q.build();
}

export const PHASES = { full: 'Vollmond', most: 'Dreiviertelmond', half: 'Halbmond', crescent: 'Sichel', sun: 'Sonne' } as const;
export function buildMoon(p: Props): BufferGeometry {
  if (p.phase === 'sun') return buildSun(p);
  const phase = p.phase as keyof typeof PHASES, n = 16, image = blankImage(n, n), base = rgb(p.color as string);
  const craters = [[4, 4, 2], [10, 3, 1], [11, 9, 3], [5, 11, 2], [8, 7, 1], [2, 8, 1]];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // Die Schattengrenze verläuft in groben Stufen wie im Spiel.
    const bulge = Math.floor((1 - ((y - 7.5) / 8) ** 2) * 2) * 2;
    if ((phase === 'most' && x < 6 - bulge) || (phase === 'half' && x < 8) || (phase === 'crescent' && x < 8 + bulge)) continue;
    const dark = craters.some(([cx, cy, r]) => Math.abs(x - cx) < r && Math.abs(y - cy) < r) ? 0.38 : hash(x >> 1, y >> 1, 9) < 0.2 ? 0.16 : 0;
    image.data.set([...mix(base, [60, 80, 130], dark), 255], (y * n + x) * 4);
  }
  const depth = (p.thickness as number) / 32;
  return buildPixels([{ image, px: 1 / 16, origin: [8, 8], back: -depth, front: depth }]);
}

/** Quadratische Sonne mit bis zu drei Ringen, jeder mit eigener Farbe, Breite und Deckkraft. */
function buildSun(p: Props): BufferGeometry {
  const core = 10, rings = [1, 2, 3].map((n) => ({ width: p[`ring${n}Width`] as number, color: rgb(p[`ring${n}Color`] as string), alpha: Math.round((p[`ring${n}Alpha`] as number) * 2.55) }));
  const n = core + 2 * rings.reduce((s, r) => s + r.width, 0), image = blankImage(n, n), base = rgb(p.color as string);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let out = Math.max(Math.abs(x - (n - 1) / 2), Math.abs(y - (n - 1) / 2)) - core / 2, color = [...base, 255];
    for (const r of rings) { if (out < 0) break; color = [...r.color, r.alpha]; out -= r.width; }
    image.data.set(color, (y * n + x) * 4);
  }
  const depth = (p.thickness as number) / 32;
  return buildPixels([{ image, px: 1 / 16, origin: [n / 2, n / 2], back: -depth, front: depth }]);
}

/** Schwebende Teilchen des Objekts „Partikel“. */
export const DRIFTS = {
  square: 'Quadrate', dust: 'Staub', firefly: 'Glühwürmchen', ember: 'Glut', star: 'Sterne', flake: 'Schneeflocken', petal: 'Blütenblätter', leaf: 'Blätter', bubble: 'Blasen', portal: 'Portal', glyph: 'Zeichen', soul: 'Seelen', heart: 'Herzen', confetti: 'Konfetti', cube: '3D-Würfel',
} as const;

type PaintPlant = (put: (x: number, y: number, color: string) => void, c: { tint: string; h: number }) => void;
interface Plant {
  label: string;
  /** Voreinstellung für `color`; fehlt sie, hat die Pflanze feste Farben. */
  tint?: string;
  /** Wächst (oder hängt) so viele Blöcke weit, wie eingestellt. */
  tall?: boolean;
  /** Hängt nach unten statt zu stehen. */
  hangs?: boolean;
  /** Bild von links unten. Fehlt es, ist die Pflanze ein Körper (Kaktus). */
  paint?: PaintPlant;
}
const tone = (hex: string, t: number) => '#' + mix(rgb(hex), t > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(t)).map((v) => v.toString(16).padStart(2, '0')).join('');
const blades = (list: [number, number, number][]): PaintPlant => (put, { tint }) => {
  for (const [x, h, lean] of list) for (let y = 0; y < h; y++) put(Math.round(x + lean * (y / h) ** 2), y, tone(tint, -0.35 + (y / h) * 0.55));
};
const GREEN = '#4f9a3a';
export const PLANTS: Record<string, Plant> = {
  grass: { label: 'Gras', tint: '#6fae3c', paint: blades([[1, 5, -1], [3, 9, -2], [5, 7, 1], [7, 12, -1], [8, 8, 2], [10, 11, 2], [12, 7, 1], [14, 9, 1]]) },
  fern: { label: 'Farn', tint: '#4d9142', paint: (put, { tint }) => {
    for (let y = 0; y < 15; y++) {
      put(7, y, tone(tint, -0.3));
      const w = Math.round((1 - Math.abs(y - 5) / 11) * 6.5);
      if (y % 3 !== 0) for (let i = 1; i <= w; i++) { const d = y - (y % 3 === 2 ? 0 : 1) + Math.floor(i / 3); put(7 - i, d, tone(tint, i / 14 - 0.12)); put(7 + i, d, tone(tint, i / 14 - 0.12)); }
    }
  } },
  flower: { label: 'Blume', tint: '#e2473c', paint: (put, { tint }) => {
    for (let y = 0; y < 8; y++) put(7, y, tone(GREEN, y / 30 - 0.15));
    for (const [x, y] of [[5, 2], [6, 2], [5, 3], [8, 3], [9, 4], [9, 3]]) put(x, y, GREEN);
    for (let y = 8; y < 13; y++) for (let x = 5; x < 10; x++) if (Math.abs(x - 7) + Math.abs(y - 10) < 4) put(x, y, x === 7 && y === 10 ? '#ffd54a' : tone(tint, (y - 10) / 12 - (x > 7 ? 0.1 : 0)));
  } },
  mushroom: { label: 'Pilz', tint: '#cf3a32', paint: (put, { tint }) => {
    for (let y = 0; y < 5; y++) { put(7, y, '#e9dfcb'); put(8, y, '#c9bda4'); }
    for (let y = 4; y < 9; y++) { const w = [5, 5, 5, 4, 2][y - 4]; for (let x = 8 - w; x < 8 + w; x++) put(x, y, hash(x >> 1, y >> 1, 12) < 0.22 ? '#fff3ea' : tone(tint, (y - 7) / 14 - (x > 9 ? 0.1 : 0))); }
  } },
  deadbush: { label: 'Dürrer Busch', tint: '#a97a3f', paint: (put, { tint }) => {
    const arm = (x: number, y: number, dx: number, n: number) => { for (let i = 0; i < n; i++) { put(Math.round(x), y + i, tone(tint, i / n / 3 - 0.2)); x += dx; } };
    arm(7, 0, 0, 5); arm(7, 3, -0.8, 8); arm(8, 3, 0.8, 8); arm(7, 4, -0.2, 9); arm(5, 5, -0.9, 4); arm(10, 5, 0.9, 5); arm(8, 6, 0.4, 7); arm(4, 7, 0.1, 6); arm(11, 7, -0.1, 5);
  } },
  reed: { label: 'Schilf', tint: '#7fb950', tall: true, paint: (put, { tint, h }) => {
    for (const [x, cut] of [[3, 0.12], [7, 0], [11, 0.2]]) for (let y = 0; y < h * (1 - cut); y++) for (const i of [0, 1]) put(x + i, y, y % 8 === 7 ? tone(tint, -0.35) : tone(tint, (i ? -0.12 : 0.1) + hash(x, y >> 2, 3) * 0.1));
    for (let y = 9; y < h * 0.8 - 4; y += 11) for (let i = 0; i < 3; i++) { put(5 + i - 4 * (y % 2), y + i, tone(tint, 0.1)); put(13 - (y % 2) * 4, y + i, tone(tint, -0.05)); }
  } },
  cactus: { label: 'Kaktus', tint: '#e86fa3', tall: true },
  kelp: { label: 'Seetang', tint: '#4d8f4a', tall: true, paint: (put, { tint, h }) => {
    for (let y = 0; y < h; y++) {
      const mid = 7 + Math.round(Math.sin(y / 5) * 1.6), t = (y / h) * 0.3 - 0.2;
      put(mid, y, tone(tint, t)); put(mid + 1, y, tone(tint, t - 0.1));
      const side = Math.floor(y / 4) % 2 ? 1 : -1, w = [1, 3, 4, 2][y % 4];
      for (let i = 1; i <= w; i++) put(mid + (side > 0 ? 1 + i : -i), y, tone(tint, t + 0.08 + i / 30));
    }
  } },
  vine: { label: 'Ranke', tint: '#5a9a34', tall: true, hangs: true, paint: (put, { tint, h }) => {
    for (let s = 0; s < 6; s++) {
      const long = h * (0.35 + 0.65 * hash(s, 1, 6)), x0 = 1 + s * 2.6;
      for (let d = 0; d < long; d++) {
        const x = Math.round(x0 + Math.sin(d / 6 + s) * 0.8), y = h - 1 - d, r = hash(s, d, 7), dim = hash(s, d >> 1, 8) * 0.4 - 0.25;
        put(x, y, tone(tint, dim - 0.1));
        if (r < 0.55) put(x - 1, y, tone(tint, dim));
        if (r > 0.4) put(x + 1, y, tone(tint, dim + 0.08));
        if (r > 0.86) put(x + 2, y, tone(tint, dim + 0.16));
      }
    }
  } },
};

function cactusBody(h: number, tint: string): BufferGeometry {
  const q = new Quads(), s = 1 / 16, green = ['#4d9440', '#5fa84f', '#2f6b2b', '#dbe6b0'].map((c) => linear(c));
  const r = 7 * s, top = h * s;
  for (let i = 0; i < 14; i++) {
    const c = i % 4 === 3 ? green[2] : i % 4 === 0 ? green[1] : green[0], a = (i - 7) * s;
    for (const dir of [1, -1] as const) { q.face([a, 0, -r], [a + s, top, r], 2, dir, c); q.face([-r, 0, a], [r, top, a + s], 0, dir, c); }
    // Stacheln ragen ein Stück heraus.
    if (i % 4 === 1) for (let y = 0; y < h; y++) if ((y + (i >> 2) * 3) % 6 === 2) {
      const k = r + 0.4 * s;
      q.box([a, y * s, -k], [a + s, (y + 1) * s, k], green[3]); q.box([-k, y * s, a], [k, (y + 1) * s, a + s], green[3]);
    }
  }
  q.face([-r, 0, -r], [r, top, r], 1, 1, green[2]);
  q.box([-r + s, top, -r + s], [r - s, top + 0.4 * s, r - s], green[1]);
  const flower = [linear(tint), linear(tone(tint, 0.35)), linear('#ffe07a')];
  for (const [x, y, z, w, c] of [[-2, 0, -2, 4, 0], [-4, 1, -1, 2, 1], [2, 1, -1, 2, 1], [-1, 1, -4, 2, 1], [-1, 1, 2, 2, 1], [-1, 2, -1, 2, 2]] as const) {
    const min: Vec3 = [x * s, (h + y) * s, z * s], max: Vec3 = [(x + w) * s, (h + y + 2) * s, (z + w) * s];
    q.box(min, max, flower[c]);
  }
  return q.build();
}

function plantImage(kind: Plant, tint: string, h: number): PixelImage {
  const image = blankImage(16, h);
  kind.paint!((x, y, color) => { if (x >= 0 && x < 16 && y >= 0 && y < h) image.data.set([...rgb(color), 255], ((h - 1 - y) * 16 + x) * 4); }, { tint, h });
  return image;
}

/** Verlängert ein Bild um seinen unteren (bei Hängendem oberen) Teil, die Spitze bleibt. */
function stretched(image: PixelImage, p: Props, blocks: number): PixelImage {
  const w = image.width, rows = Math.round(blocks * w);
  if (!p.stretch || rows === image.height) return image;
  const out = blankImage(w, rows), H = image.height;
  for (let y = 0; y < rows; y++) {
    // Abstand von der Spitze; dahinter wiederholt sich der Körper.
    const d = p.hangs ? rows - 1 - y : y, from = d < H ? d : H - w + ((d - H) % w), s = p.hangs ? H - 1 - from : from;
    out.data.set(image.data.subarray(s * w * 4, (s + 1) * w * 4), y * w * 4);
  }
  return out;
}

/** Stellt eine Geometrie an mehreren Stellen auf. */
function repeat(source: BufferGeometry, at: Matrix4[]): BufferGeometry {
  const pos = source.getAttribute('position').array, nor = source.getAttribute('normal').array, col = source.getAttribute('color').array, n = pos.length / 3;
  const out = { position: new Float32Array(pos.length * at.length), normal: new Float32Array(pos.length * at.length), color: new Float32Array(col.length * at.length) }, v = new Vector3();
  at.forEach((m, c) => {
    for (let i = 0; i < n; i++) {
      v.fromArray(pos, i * 3).applyMatrix4(m).toArray(out.position, (c * n + i) * 3);
      v.fromArray(nor, i * 3).transformDirection(m).toArray(out.normal, (c * n + i) * 3);
    }
    out.color.set(col, c * col.length);
  });
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(out)) g.setAttribute(name, new BufferAttribute(a, name === 'color' ? 4 : 3));
  g.addGroup(0, n * at.length, 0);
  return g;
}

const lengthOf = (p: Props) => (p.image ? (p.stretch ? Math.round((p.length as number) * 16) : 16) : PLANTS[p.plant as string].tall ? Math.round((p.length as number) * 16) : 16);

/** Eine Pflanze oder eine zufällig verstreute Gruppe. Steht auf y = 0, Ranken hängen von dort herab. */
export function buildPlants(p: Props, own: PixelImage | null = null): BufferGeometry {
  const kind: Pick<Plant, 'hangs' | 'paint'> = own ? { hangs: p.hangs as boolean, paint: () => {} } : PLANTS[p.plant as string], h = lengthOf(p), tint = p.color as string, seed = p.seed as number, spread = p.spread as number;
  const turn = (deg: number) => new Matrix4().makeRotationY((deg * Math.PI) / 180);
  let single: BufferGeometry;
  if (!kind.paint) single = cactusBody(h, tint);
  else {
    let image = own ? stretched(own, p, h / 16) : plantImage(PLANTS[p.plant as string], tint, h);
    if (own && p.tint) image = tintImage(image, tint);
    const thin = p.shape === 'flat', depth = thin ? 0 : 1 / 32;
    const flat = buildPixels([{ image, px: 1 / image.width, origin: [image.width / 2, kind.hangs ? image.height : 0], back: -depth, front: depth, flat: thin }]);
    // Zwei gekreuzte Bilder wie im Spiel; Ranken liegen flach an der Wand.
    single = kind.hangs ? flat : repeat(flat, [turn(45), turn(-45)]);
    if (single !== flat) flat.dispose();
  }
  const count = p.count as number;
  if (count === 1) return single;
  const at = Array.from({ length: count }, (_, i) => {
    const r = (k: number) => hash(i, k, seed + 40), size = 0.75 + r(1) * 0.45, a = r(2) * Math.PI * 2, d = Math.sqrt(r(3)) * spread;
    const place = kind.hangs ? new Matrix4().makeTranslation((r(2) * 2 - 1) * spread, 0, (r(3) - 0.5) * 0.4) : new Matrix4().makeTranslation(Math.cos(a) * d, 0, Math.sin(a) * d);
    return place.multiply(turn(kind.hangs ? (r(4) - 0.5) * 24 : r(4) * 360)).scale(new Vector3(size, size, size));
  });
  const all = repeat(single, at);
  single.dispose();
  return all;
}

/** Ungefähre Hülle in Blöcken, ohne die Geometrie zu bauen. */
export function plantBox(p: Props): { min: Vec3; max: Vec3 } {
  const hangs = p.image ? p.hangs : PLANTS[p.plant as string].hangs, many = (p.count as number) > 1, h = (lengthOf(p) / 16) * (many ? 1.2 : 1), r = 0.5 + (many ? (p.spread as number) : 0);
  return { min: [-r, hangs ? -h : 0, hangs ? -0.3 : -r], max: [r, hangs ? 0 : h, hangs ? 0.3 : r] };
}

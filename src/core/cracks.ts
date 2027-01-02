import type { BufferGeometry } from 'three';
import { cellAt, type Cells } from './blocks';
import { blankImage, type PixelImage } from './pixels';
import type { Panel } from './shapes';

/** Risse beim Abbauen: Stelle im Bau → Stufe 0–9. */
export type Cracks = Record<string, number>;
export const CRACK_STEPS = 10;
export const readCracks = (v: unknown, cells: Cells): Cracks | undefined => {
  const list = typeof v === 'object' && v !== null ? Object.entries(v).filter(([k, n]) => Object.hasOwn(cells, k) && Number.isInteger(n) && n >= 0 && n < CRACK_STEPS) : [];
  return list.length ? (Object.fromEntries(list) as Cracks) : undefined;
};
/** Setzt oder entfernt Risse. Ohne Risse bleibt kein leerer Eintrag zurück. */
export function setCrack(cracks: Cracks | undefined, key: string, stage: number | null): Cracks | undefined {
  const next = { ...cracks };
  if (stage === null) delete next[key]; else next[key] = stage;
  return Object.keys(next).length ? next : undefined;
}

const drawn: PixelImage[] = [];
/** Eigene Zeichnung, damit es auch ohne Texturepack geht: Von der Mitte aus wachsen verzweigte Linien. */
function ownCracks(stage: number): PixelImage {
  if (!drawn.length) {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, order: [number, number][] = [], seen = new Set<number>();
    const tips = Array.from({ length: 7 }, (_, i) => ({ x: 7.5, y: 7.5, a: (i / 7) * Math.PI * 2 + random() }));
    for (let step = 0; step < 15; step++) for (const t of [...tips]) {
      t.a += (random() - 0.5) * 1.3;
      t.x += Math.cos(t.a); t.y += Math.sin(t.a);
      const x = Math.round(t.x), y = Math.round(t.y);
      if (x < 0 || y < 0 || x > 15 || y > 15) { t.a += Math.PI * 0.7; continue; }
      if (!seen.has(y * 16 + x)) { seen.add(y * 16 + x); order.push([x, y]); }
      if (random() < 0.07) tips.push({ x: t.x, y: t.y, a: t.a + (random() < 0.5 ? 1.2 : -1.2) });
    }
    for (let s = 0; s < CRACK_STEPS; s++) {
      const image = blankImage(16, 16), dark = new Set(order.slice(0, Math.ceil((order.length * (s + 0.6)) / CRACK_STEPS)).map(([x, y]) => y * 16 + x));
      for (const i of dark) { image.data.set([70, 70, 70, 255], i * 4); if (i < 240 && !dark.has(i + 16)) image.data.set([165, 165, 165, 255], (i + 16) * 4); }
      drawn.push(image);
    }
  }
  return drawn[stage];
}

const made = new WeakMap<PixelImage, PixelImage>();
/** Das Spiel verrechnet die Risse mit dem Block darunter: Grau lässt ihn, wie er ist, Dunkles dunkelt ab, Helles hellt auf.
 *  Als Schwarz und Weiß mit passender Deckkraft sieht das gleich aus und geht durch dieselbe Beleuchtung wie alles andere. */
export function crackImage(source: PixelImage | null | undefined, stage: number): PixelImage {
  const from = source ?? ownCracks(stage);
  let out = made.get(from);
  if (!out) {
    out = blankImage(from.width, from.height);
    for (let i = 0; i < from.data.length; i += 4) {
      const f = ((from.data[i] + from.data[i + 1] + from.data[i + 2]) / 3 / 255) * 2, a = f < 1 ? 1 - f ** 2.2 : Math.min(1, (f - 1) * 0.5), v = f < 1 ? 0 : 255;
      out.data.set([v, v, v, Math.min(235, Math.round(a * from.data[i + 3]))], i);
    }
    made.set(from, out);
  }
  return out;
}

const LIFT = 0.003;
function crackPanel(p: number[], at: number[], image: PixelImage): Panel | null {
  const a = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], b = [p[9] - p[3], p[10] - p[4], p[11] - p[5]], c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...c);
  if (l < 1e-6) return null;
  const n = c.map((v) => v / l), [nx, ny, nz] = n.map(Math.abs), clamp = (v: number) => Math.min(1, Math.max(0, v)), uv: number[] = [];
  // Das Bild liegt am Raster des Blocks, nicht an der einzelnen Fläche. So laufen die Risse über Stufen und Kanten hinweg.
  for (let i = 0; i < 12; i += 3) {
    const x = p[i] - at[0], y = p[i + 1] - at[1], z = p[i + 2] - at[2];
    uv.push(...(ny > nx && ny > nz ? [x, z] : nx >= nz ? [n[0] > 0 ? 1 - z : z, 1 - y] : [n[2] > 0 ? x : 1 - x, 1 - y]).map(clamp));
  }
  return { p: p.map((v, i) => v + n[i % 3] * LIFT), uv, image };
}
/** Risse über allen Flächen eines Blocks. `shape` ist sein Netz ohne Nachbarn, `extras` sind Flächen, die das Spiel selbst zeichnet. */
export function crackPanels(key: string, shape: BufferGeometry, extras: Panel[], image: PixelImage): Panel[] {
  const at = cellAt(key), pos = shape.getAttribute('position').array, out: (Panel | null)[] = [];
  for (let i = 0; i + 12 <= pos.length; i += 12) out.push(crackPanel([...pos.slice(i, i + 12)], at, image));
  for (const e of extras) out.push(crackPanel(e.p, at, image));
  return out.filter((p) => p !== null);
}

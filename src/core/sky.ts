import { Color, Vector3 } from 'three';
import { domeDirection, type World } from './world';

/** Verkleinertes Panorama: lineares RGB, erste Zeile = oben. */
export interface SkyPixels { width: number; height: number; data: Float32Array }
export interface SkyLight { skyColor: string; groundColor: string; sunColor: string; /** Richtung zur hellsten Stelle. */ toSun: Vector3 }

/** Muss zur Abbildung in PRESENT (shaders.ts) passen. */
export function skyDirection(u: number, v: number, rotation: number): Vector3 {
  const phi = (u - rotation / 360 - 0.5) * 2 * Math.PI, theta = (0.5 - v) * Math.PI;
  return new Vector3(Math.cos(phi) * Math.cos(theta), Math.sin(theta), Math.sin(phi) * Math.cos(theta));
}

/** Lichtfarben zum gezeichneten Himmel. Nachts leuchtet der Mond, ohne beides kommt das Licht von schräg oben. */
export function domeLight(w: World): SkyLight {
  const linear = (hex: string) => new Color(hex).toArray(), body = w.sunSize > 0 && w.sunHeight > -5 ? 'sun' : w.moonSize > 0 ? 'moon' : null;
  const toSun = new Vector3(...(body ? domeDirection(w[`${body}Turn`], Math.max(8, w[`${body}Height`])) : [0.4, 0.8, 0.45] as [number, number, number])).normalize();
  const up = new Color(w.domeTop).lerp(new Color(w.domeHorizon), 0.5).toArray();
  return { skyColor: tint(up, 0.35), groundColor: tint(linear(w.domeGround), 0.35), sunColor: tint(linear(body === 'sun' ? w.sunColor : body ? w.moonColor : w.domeHorizon), 0.4), toSun };
}

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Nur der Farbton zählt; die Stärke stellt man selbst ein. */
function tint(sum: number[], toWhite: number): string {
  const max = Math.max(...sum, 1e-6);
  return `#${new Color(sum[0] / max, sum[1] / max, sum[2] / max).lerp(new Color(1, 1, 1), toWhite).getHexString()}`;
}

export function analyzeSky({ width, height, data }: SkyPixels, rotation: number): SkyLight {
  const up = [0, 0, 0], down = [0, 0, 0], sun = [0, 0, 0], toSun = new Vector3();
  const each = (fn: (dir: Vector3, area: number, r: number, g: number, b: number) => void) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3, dir = skyDirection((x + 0.5) / width, (y + 0.5) / height, rotation);
      fn(dir, Math.sqrt(1 - dir.y * dir.y), data[i], data[i + 1], data[i + 2]);
    }
  };
  let peak = 0;
  each((d, area, r, g, b) => {
    const half = d.y > 0 ? up : down, w = area * Math.abs(d.y);
    // Die Sonne selbst zählt zum Sonnenlicht und soll das Umgebungslicht nicht einfärben.
    const k = w / Math.max(1, lum(r, g, b));
    half[0] += r * k; half[1] += g * k; half[2] += b * k;
    if (d.y > 0) peak = Math.max(peak, lum(r, g, b));
  });
  each((d, area, r, g, b) => {
    if (d.y <= 0 || lum(r, g, b) < peak * 0.95) return;
    toSun.addScaledVector(d, area);
    sun[0] += r * area; sun[1] += g * area; sun[2] += b * area;
  });
  if (toSun.lengthSq() < 1e-8) toSun.set(0, 1, 0);
  return { skyColor: tint(up, 0.35), groundColor: tint(down, 0.35), sunColor: tint(sun, 0.4), toSun: toSun.normalize() };
}

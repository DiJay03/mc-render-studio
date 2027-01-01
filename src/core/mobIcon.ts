import { blankImage, type PixelImage } from './pixels';
import { place, Pose, type Panel } from './shapes';

/** Kleines Bild eines Wesens für die Auswahl: schräg von vorn, ohne Grafikkarte gerechnet. */
export function drawIcon(list: Panel[], size = 72): PixelImage {
  const out = blankImage(size, size), depth = new Float32Array(size * size).fill(-Infinity), seen = place(list, new Pose().x(18).y(-32));
  if (!seen.length) return out;
  const span = [0, 1].map((a) => { let lo = Infinity, hi = -Infinity; for (const q of seen) for (let i = a; i < 12; i += 3) { lo = Math.min(lo, q.p[i]); hi = Math.max(hi, q.p[i]); } return [lo, hi]; });
  const k = (size - 4) / Math.max(span[0][1] - span[0][0], span[1][1] - span[1][0], 0.01), mid = span.map(([lo, hi]) => (lo + hi) / 2), X = (v: number) => size / 2 + (v - mid[0]) * k, Y = (v: number) => size / 2 - (v - mid[1]) * k;
  for (const { p, uv, image, color, lit } of [...seen].sort((a, b) => Number(!!a.sheer) - Number(!!b.sheer))) {
    const [ax, ay, az] = [X(p[0]), Y(p[1]), p[2]], ux = X(p[3]) - ax, uy = Y(p[4]) - ay, uz = p[5] - az, wx = X(p[9]) - ax, wy = Y(p[10]) - ay, wz = p[11] - az, det = ux * wy - uy * wx;
    if (Math.abs(det) < 1e-4) continue;
    const e = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], f = [p[9] - p[0], p[10] - p[1], p[11] - p[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, light = lit ? 1 : 0.72 + 0.28 * Math.abs((n[0] * -0.3 + n[1] * 0.85 + n[2] * 0.42) / l);
    const xs = [ax, ax + ux, ax + wx, ax + ux + wx], ys = [ay, ay + uy, ay + wy, ay + uy + wy];
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(size, Math.ceil(Math.max(...ys))); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(size, Math.ceil(Math.max(...xs))); x++) {
      const dx = x + 0.5 - ax, dy = y + 0.5 - ay, s = (dx * wy - dy * wx) / det, t = (ux * dy - uy * dx) / det;
      if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
      const z = az + s * uz + t * wz, at = y * size + x;
      if (z <= depth[at]) continue;
      const at2 = (c: 0 | 1, n: number) => { const v = Math.floor((uv[c] + s * (uv[2 + c] - uv[c]) + t * (uv[6 + c] - uv[c])) * n); return ((v % n) + n) % n; }, i = (at2(1, image.height) * image.width + at2(0, image.width)) * 4, a = image.data[i + 3] / 255;
      if (a < 0.1) continue;
      for (let c = 0; c < 3; c++) out.data[at * 4 + c] = image.data[i + c] * (color?.[c] ?? 1) * light * a + out.data[at * 4 + c] * (1 - a);
      out.data[at * 4 + 3] = Math.max(out.data[at * 4 + 3], a * 255);
      if (a > 0.9) depth[at] = z;
    }
  }
  return out;
}

import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec3 } from './nodes';

export const EULER_ORDER = 'ZYX' as const;
export const MIN_SCALE = 0.001;

export interface Transform { position: Vec3; rotation: Vec3; scale: Vec3 }

export const toRad = (v: Vec3): Vec3 => v.map(MathUtils.degToRad) as Vec3;
export const quatFromDeg = (r: Vec3) => new Quaternion().setFromEuler(new Euler(...toRad(r), EULER_ORDER));

/** Rundet Rechenrauschen weg, damit im Inspector keine 0,30000000004 steht. */
const tidy = (n: number) => { const r = Math.round(n * 1e5) / 1e5; return r === 0 ? 0 : r; };
export const tidyVec = (v: Vec3): Vec3 => v.map(tidy) as Vec3;

/** Skalierung 0 wäre nicht umkehrbar und würde Kinder-Transforms zerstören. */
export const safeScale = (v: Vec3): Vec3 =>
  v.map((n) => (Math.abs(n) < MIN_SCALE ? (n < 0 ? -MIN_SCALE : MIN_SCALE) : n)) as Vec3;

export const composeMatrix = (t: Transform) =>
  new Matrix4().compose(new Vector3(...t.position), quatFromDeg(t.rotation), new Vector3(...t.scale));

/** Euler-Winkel sind mehrdeutig. Nimmt die Schreibweise, die am nächsten an `near` liegt,
 *  damit Werte beim Drehen nicht springen (z. B. 95° -> 180/85/180). */
export function degFromQuat(q: Quaternion, near: Vec3 = [0, 0, 0]): Vec3 {
  const e = new Euler().setFromQuaternion(q, EULER_ORDER);
  const base = [e.x, e.y, e.z].map(MathUtils.radToDeg) as Vec3;
  const alt: Vec3 = [base[0] + 180, 180 - base[1], base[2] + 180];
  const wrap = (v: Vec3) => v.map((a, i) => a + 360 * Math.round((near[i] - a) / 360)) as Vec3;
  const dist = (v: Vec3) => v.reduce((s, a, i) => s + Math.abs(a - near[i]), 0);
  const [a, b] = [wrap(base), wrap(alt)];
  return tidyVec(dist(b) + 1e-6 < dist(a) ? b : a);
}

export function decomposeMatrix(m: Matrix4, nearRotation?: Vec3): Transform {
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  m.decompose(p, q, s);
  return {
    position: tidyVec(p.toArray()),
    rotation: degFromQuat(q, nearRotation),
    scale: safeScale(tidyVec(s.toArray())),
  };
}

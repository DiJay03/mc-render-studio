import { Box3, BufferAttribute, BufferGeometry, DataTexture, NearestFilter, Ray, Sphere, SRGBColorSpace, Vector3, type Intersection, type Mesh, type Raycaster } from 'three';
import type { Vec3 } from './nodes';
import type { PixelImage } from './pixels';

/** Ein flaches Bild, das immer zur Kamera zeigt. Maße in Blöcken, Farbe multipliziert das Bild. */
export interface Dot { at: Vec3; width: number; height: number; roll: number; frame: number; color: [number, number, number, number]; flip?: boolean }

/** Lage der Bilder nebeneinander in einer Textur, mit einem leeren Pixel Abstand. */
const layout = (frames: PixelImage[]) => {
  let x = 0;
  const at = frames.map((f) => { const from = x; x += f.width + 1; return from; });
  return { at, width: Math.max(1, x), height: Math.max(1, ...frames.map((f) => f.height)) };
};
export function spriteTexture(frames: PixelImage[]) {
  const { at, width, height } = layout(frames), data = new Uint8Array(width * height * 4);
  frames.forEach((f, n) => { for (let y = 0; y < f.height; y++) data.set(f.data.subarray(y * f.width * 4, (y + 1) * f.width * 4), (y * width + at[n]) * 4); });
  const texture = new DataTexture(data, width, height);
  Object.assign(texture, { magFilter: NearestFilter, minFilter: NearestFilter, colorSpace: SRGBColorSpace, needsUpdate: true });
  return { texture, translucent: frames.some((f) => f.data.some((v, i) => i % 4 === 3 && v > 12 && v < 250)) };
}

/** Alle vier Ecken liegen in der Mitte; `corner` sagt dem Shader, wohin sie im Bild rücken. */
export function spriteGeometry(dots: Dot[], frames: PixelImage[]): BufferGeometry {
  const { at, width, height } = layout(frames), n = dots.length;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), cor = new Float32Array(n * 8), uv = new Float32Array(n * 8), col = new Float32Array(n * 16), index = new Uint32Array(n * 6);
  const box = new Box3(), p = new Vector3();
  dots.forEach((d, i) => {
    const f = frames[d.frame], c = Math.cos(d.roll), s = Math.sin(d.roll);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], k) => {
      const x = (u * d.width) / 2, y = (v * d.height) / 2, j = i * 4 + k, left = (d.flip ? -u : u) < 0;
      pos.set(d.at, j * 3); nor.set([0, 1, 0], j * 3); cor.set([x * c - y * s, x * s + y * c], j * 2); col.set(d.color, j * 4);
      uv.set([(at[d.frame] + (left ? 0.001 : f.width - 0.001)) / width, (v < 0 ? f.height - 0.001 : 0.001) / height], j * 2);
    });
    index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
    const r = Math.hypot(d.width, d.height) / 2;
    box.expandByPoint(p.set(d.at[0] - r, d.at[1] - r, d.at[2] - r)).expandByPoint(p.set(d.at[0] + r, d.at[1] + r, d.at[2] + r));
  });
  const g = new BufferGeometry();
  for (const [name, a, size] of [['position', pos, 3], ['normal', nor, 3], ['corner', cor, 2], ['uv', uv, 2], ['color', col, 4]] as const) g.setAttribute(name, new BufferAttribute(a, size));
  g.setIndex(new BufferAttribute(index, 1));
  if (box.isEmpty()) box.set(new Vector3(-0.1, -0.1, -0.1), new Vector3(0.1, 0.1, 0.1));
  g.boundingBox = box;
  g.boundingSphere = box.getBoundingSphere(new Sphere());
  return g;
}

/** Klicks treffen die Bilder als kleine Kugeln, denn ihre wahre Lage kennt nur der Shader. */
export const spriteRaycast = (dots: Dot[]) => function raycast(this: Mesh, ray: Raycaster, hits: Intersection[]) {
  const local = new Ray().copy(ray.ray).applyMatrix4(this.matrixWorld.clone().invert()), sphere = new Sphere(), at = new Vector3();
  let best: Intersection | null = null;
  for (const d of dots) {
    sphere.set(sphere.center.fromArray(d.at), Math.min(d.width, d.height) * 0.5);
    if (!local.intersectSphere(sphere, at)) continue;
    const point = at.clone().applyMatrix4(this.matrixWorld), distance = point.distanceTo(ray.ray.origin);
    if (distance >= ray.near && distance <= ray.far && (!best || distance < best.distance)) best = { distance, point, object: this };
  }
  if (best) hits.push(best);
};

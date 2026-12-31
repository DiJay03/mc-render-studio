import {
  ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, RepeatWrapping,
  SRGBColorSpace, Texture, Vector2, Vector3, Vector4, type IUniform,
} from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { Doc } from '../core/doc';
import type { SkyPixels } from '../core/sky';
import { domeDirection, SHAPES, type World } from '../core/world';
import { contentChanged } from './stage';

export interface Backdrop { texture: Texture; width: number; height: number; hdr: boolean; /** Klein gerechnet, für die Lichtanalyse. */ pixels: () => SkyPixels }

const cache = new Map<string, Promise<Backdrop>>();
const ready = new Map<string, Backdrop>();

const PROBE = { width: 256, height: 128 };

async function loadHdr(data: string): Promise<Backdrop> {
  const buffer = await (await fetch(data)).arrayBuffer();
  let hdr: { data: Uint16Array; width: number; height: number };
  try { hdr = new HDRLoader().parse(buffer) as unknown as typeof hdr; } catch { throw new Error('Die HDR-Datei ist beschädigt oder hat ein unbekanntes Format.'); }
  const { width, height } = hdr;
  const texture = new DataTexture(hdr.data, width, height);
  Object.assign(texture, { type: HalfFloatType, flipY: true });
  return {
    texture, width, height, hdr: true,
    pixels: () => {
      const w = Math.min(width, PROBE.width), h = Math.min(height, PROBE.height);
      const out = new Float32Array(w * h * 3), n = new Float32Array(w * h);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const o = Math.floor((y * h) / height) * w + Math.floor((x * w) / width), i = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) out[o * 3 + c] += DataUtils.fromHalfFloat(hdr.data[i + c]);
        n[o]++;
      }
      return { width: w, height: h, data: out.map((v, i) => v / n[Math.floor(i / 3)]) };
    },
  };
}

async function loadImage(data: string): Promise<Backdrop> {
  const img = new Image();
  img.src = data;
  await img.decode().catch(() => { throw new Error('Das Bild ist nicht lesbar.'); });
  const texture = new Texture(img);
  texture.colorSpace = SRGBColorSpace;
  return {
    texture, width: img.naturalWidth, height: img.naturalHeight, hdr: false,
    pixels: () => {
      const { width, height } = PROBE;
      const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
      ctx.drawImage(img, 0, 0, width, height);
      const px = ctx.getImageData(0, 0, width, height).data, c = new Color(), out = new Float32Array(width * height * 3);
      for (let i = 0; i < width * height; i++) c.setRGB(px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255, SRGBColorSpace).toArray(out, i * 3);
      return { width, height, data: out };
    },
  };
}

export function loadBackdrop(data: string): Promise<Backdrop> {
  let p = cache.get(data);
  if (!p) {
    p = data.startsWith('data:image/vnd.radiance') ? loadHdr(data) : loadImage(data);
    cache.set(data, p);
    p.then((b) => {
      Object.assign(b.texture, { wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
      ready.set(data, b);
      contentChanged();
    }, () => cache.delete(data));
  }
  return p;
}

const assetOf = (doc: Doc) => {
  const { backdrop, image, sky } = doc.world;
  return backdrop === 'image' ? doc.assets[image]?.data : backdrop === 'sky' ? doc.assets[sky]?.data : undefined;
};

export interface BackdropView {
  world: World;
  loaded: Backdrop | null;
  /** Bildrahmen in Koordinaten der gerenderten Fläche: Rahmen = xy + uv · zw. */
  frame: [number, number, number, number];
  /** Seitenverhältnis des Bildrahmens. */
  aspect: number;
}

export function backdropView(doc: Doc, aspect: number, frame: BackdropView['frame'] = [0, 0, 1, 1]): BackdropView {
  const data = assetOf(doc);
  // Ein defektes Bild meldet schon der Import; hier bleibt dann die Farbe stehen.
  if (data && !ready.has(data)) loadBackdrop(data).catch(() => {});
  return { world: doc.world, loaded: (data && ready.get(data)) || null, frame, aspect };
}

/** Vor dem Export: Der Hintergrund muss vollständig geladen sein. */
export async function backdropReady(doc: Doc) {
  const data = assetOf(doc);
  if (data) await loadBackdrop(data);
}

export interface BackdropCamera { inverseProjection: Matrix4; rotation: Matrix3; /** Tangens des halben Blickwinkels über die Rahmenhöhe. */ tan: number; frameHeight: number; /** Unschärfe des Unendlichen durch die Linse, Anteil der Rahmenhöhe. */ lensBlur: number }

export const backdropUniforms = (): Record<string, IUniform> => Object.fromEntries(Object.entries({
  uMode: 0, uBackground: new Color(), uBackground2: new Color(), uBackground3: new Color(), uMiddle: -1, uSteps: 0, uGradient: 0, uCenter: new Vector3(0, 0, 1), uAngle: 0, tBackdrop: null, uTexSize: new Vector2(1, 1), uContain: false,
  uHdr: false, uSkyRotation: 0, uSkyBrightness: 1, uBlur: 0, uFrame: new Vector4(0, 0, 1, 1), uAspect: 1, uFrameHeight: 1, uTan: 1,
  uInvProj: new Matrix4(), uCamRotation: new Matrix3(),
  uDomeTop: new Color(), uDomeHorizon: new Color(), uDomeGround: new Color(), uDomeCurve: 0.45,
  uSunDir: new Vector3(), uSunColor: new Color(), uSun: new Vector4(), uSunRound: false,
  uMoonDir: new Vector3(), uMoonColor: new Color(), uMoon: new Vector4(), uMoonGlow: 0,
  uStars: new Vector3(), uStarColor: new Color(), uClouds: new Vector4(), uCloudColor: new Color(),
  uGlowA: new Vector4(), uGlowAColor: new Color(), uGlowB: new Vector4(), uGlowBColor: new Color(),
  uShape: 0, uShapeColor: new Color(), uShapeAt: new Vector4(), uShapeLook: new Vector4(), uShapeSeed: 1, uGrain: 0,
}).map(([k, value]) => [k, { value }]));

export function setBackdrop(u: Record<string, IUniform>, { world: w, loaded, frame, aspect }: BackdropView, cam: BackdropCamera) {
  u.uMode.value = w.backdrop === 'gradient' ? 1 : w.backdrop === 'dome' ? 4 : !loaded ? 0 : w.backdrop === 'image' ? 2 : w.backdrop === 'sky' ? 3 : 0;
  u.uBackground.value.set(w.background);
  u.uBackground2.value.set(w.background2);
  u.uBackground3.value.set(w.background3);
  u.uMiddle.value = w.gradient3 ? w.gradientMiddle / 100 : -1;
  u.uSteps.value = w.gradientSteps;
  u.uGradient.value = { linear: 0, radial: 1, diamond: 2, mirror: 3 }[w.gradientShape];
  u.uCenter.value.set((w.gradientX / 100) * aspect, w.gradientY / 100, w.gradientSize / 100);
  u.uAngle.value = (w.gradientAngle * Math.PI) / 180;
  u.tBackdrop.value = loaded?.texture ?? null;
  if (loaded) u.uTexSize.value.set(loaded.width, loaded.height);
  u.uContain.value = w.imageFit === 'contain';
  u.uHdr.value = !!loaded?.hdr;
  u.uSkyRotation.value = w.skyRotation / 360;
  u.uSkyBrightness.value = w.skyBrightness;
  u.uBlur.value = w.blur / 1000 + cam.lensBlur;
  u.uFrame.value.set(...frame);
  u.uAspect.value = aspect;
  u.uFrameHeight.value = cam.frameHeight;
  u.uTan.value = cam.tan;
  u.uInvProj.value.copy(cam.inverseProjection);
  u.uCamRotation.value.copy(cam.rotation);
  const half = Math.PI / 360, at = (x: number, y: number, size: number, strength: number) => [(x / 100) * aspect, y / 100, size / 100, strength] as const;
  if (w.backdrop === 'dome') {
    u.uDomeTop.value.set(w.domeTop); u.uDomeHorizon.value.set(w.domeHorizon); u.uDomeGround.value.set(w.domeGround);
    u.uDomeCurve.value = w.domeCurve / 100;
    u.uSunDir.value.set(...domeDirection(w.sunTurn, w.sunHeight)); u.uSunColor.value.set(w.sunColor);
    u.uSun.value.set(Math.tan(w.sunSize * half), w.sunGlow, w.sunRays, w.sunRayCount);
    u.uSunRound.value = w.sunShape === 'round';
    u.uMoonDir.value.set(...domeDirection(w.moonTurn, w.moonHeight)); u.uMoonColor.value.set(w.moonColor);
    // Der dunkle Teil beginnt ab dieser Spalte und Zeile von 8 × 8 Mondpixeln.
    const [column, row] = { full: [8, 0], most: [5, 0], half: [4, 0], crescent: [2, 2] }[w.moonPhase];
    u.uMoon.value.set(Math.tan(w.moonSize * half), w.moonGlow, column, row);
    u.uStars.value.set(w.stars / 100, w.starSize, w.starSeed); u.uStarColor.value.set(w.starColor);
    u.uClouds.value.set(w.clouds / 100, w.cloudSize, w.cloudOpacity, w.cloudSeed); u.uCloudColor.value.set(w.cloudColor);
  }
  u.uGlowA.value.set(...at(w.glowAX, w.glowAY, w.glowASize, w.glowA)); u.uGlowAColor.value.set(w.glowAColor);
  u.uGlowB.value.set(...at(w.glowBX, w.glowBY, w.glowBSize, w.glowB)); u.uGlowBColor.value.set(w.glowBColor);
  u.uShape.value = Object.keys(SHAPES).indexOf(w.shape); u.uShapeColor.value.set(w.shapeColor);
  u.uShapeAt.value.set(...at(w.shapeX, w.shapeY, w.shapeSize, (w.shapeAngle * Math.PI) / 180));
  u.uShapeLook.value.set(w.shapeOpacity, w.shapeSoft / 100, w.shapeWidth / 100, w.shapeFade);
  u.uShapeSeed.value = w.shapeSeed;
  u.uGrain.value = w.grain;
}

/** Liefert `vec3 backdrop()` in linearem RGB. */
export const BACKDROP = /* glsl */ `
  uniform int uMode;
  uniform vec3 uBackground, uBackground2;
  uniform int uGradient, uShape;
  uniform vec3 uBackground3, uCenter;
  uniform float uMiddle, uSteps;
  uniform vec3 uDomeTop, uDomeHorizon, uDomeGround, uSunDir, uSunColor, uMoonDir, uMoonColor, uStars, uStarColor, uCloudColor;
  uniform vec3 uGlowAColor, uGlowBColor, uShapeColor;
  uniform vec4 uSun, uMoon, uClouds, uGlowA, uGlowB, uShapeAt, uShapeLook;
  uniform float uDomeCurve, uShapeSeed, uGrain;
  uniform bool uSunRound;
  uniform bool uContain, uHdr;
  uniform float uAngle, uSkyRotation, uSkyBrightness, uBlur, uAspect, uFrameHeight, uTan;
  uniform sampler2D tBackdrop;
  uniform vec2 uTexSize;
  uniform vec4 uFrame;
  uniform mat4 uInvProj;
  uniform mat3 uCamRotation;
  const float TAU = 6.283185307179586;

  /** p: Lage im Bildrahmen in Einheiten der Rahmenhöhe, Mitte = 0. */
  vec3 imageAt(vec2 p, float lod) {
    float ratio = uTexSize.x / uTexSize.y;
    float size = uContain ? min(1.0, uAspect / ratio) : max(1.0, uAspect / ratio);
    vec2 t = p / (vec2(ratio, 1.0) * size) + 0.5;
    if (uContain && t != clamp(t, 0.0, 1.0)) return uBackground;
    vec4 c = textureLod(tBackdrop, clamp(t, 0.0, 1.0), lod);
    return mix(uBackground, c.rgb, c.a);
  }
  /** Blickrichtung in der Welt; offset in Einheiten der Rahmenhöhe. */
  vec3 lookAlong(vec2 offset) {
    vec4 v = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 d = v.xyz / v.w;
    return normalize(uCamRotation * vec3(d.xy / -d.z + offset * 2.0 * uTan, -1.0));
  }
  vec3 skyAt(vec2 offset, float lod) {
    vec3 d = lookAlong(offset);
    vec2 t = vec2(atan(d.z, d.x) / TAU + 0.5 + uSkyRotation, asin(clamp(d.y, -1.0, 1.0)) * 2.0 / TAU + 0.5);
    return textureLod(tBackdrop, t, lod).rgb;
  }

  float chance(vec3 cell) {
    uvec3 v = uvec3(ivec3(cell) + 32768) * uvec3(1664525u, 1013904223u, 2654435761u);
    uint h = v.x ^ (v.y >> 3) ^ (v.z << 5) ^ v.y ^ v.z;
    h = (h ^ (h >> 16)) * 73244475u; h = (h ^ (h >> 15)) * 73244475u;
    return float((h ^ (h >> 16)) & 16777215u) / 16777216.0;
  }
  float hills(vec2 at, float seed) {
    vec2 i = floor(at), f = fract(at); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(chance(vec3(i, seed)), chance(vec3(i + vec2(1, 0), seed)), f.x), mix(chance(vec3(i + vec2(0, 1), seed)), chance(vec3(i + 1.0, seed)), f.x), f.y);
  }
  /** Lage neben einem Himmelskörper, z = Abstand zur Mitte. Hinter der Kamera weit weg. */
  vec3 beside(vec3 d, vec3 to) {
    vec3 right = normalize(cross(to, abs(to.y) > 0.999 ? vec3(0, 0, 1) : vec3(0, 1, 0)));
    float front = dot(d, to);
    if (front <= 0.02) return vec3(1e3);
    vec2 q = vec2(dot(d, right), dot(d, cross(right, to))) / front;
    return vec3(q, length(q));
  }
  /** Eckige Wolken mit Dicke: läuft den Sehstrahl Zelle für Zelle durch die Schicht. x = Deckung, y = Helligkeit (0 = Unterseite, 1 = Seite) */
  vec2 cloudsAt(vec3 d) {
    if (d.y < 0.015) return vec2(0.0);
    vec2 dir = d.xz / d.y / uClouds.y, at = dir * 7.0, cell = floor(at), way = sign(dir), each = 1.0 / max(abs(dir), 1e-5);
    // Höhe über der Unterseite, in der die nächste Zellgrenze kommt
    vec2 next = (way * (cell - at) + max(way, 0.0)) * each;
    float height = 0.0;
    for (int i = 0; i < 24; i++) {
      float n = hills(cell * 0.23, uClouds.w) * 0.65 + hills(cell * 0.61, uClouds.w + 7.0) * 0.35;
      if (n < mix(0.02, 0.78, uClouds.x)) return vec2(smoothstep(0.015, 0.12, d.y), i == 0 ? 0.0 : 1.0);
      if (next.x < next.y) { height = next.x; next.x += each.x; cell.x += way.x; } else { height = next.y; next.y += each.y; cell.y += way.y; }
      if (height > 1.4) break;
    }
    return vec2(0.0);
  }
  vec3 domeAt() {
    vec3 d = lookAlong(vec2(0.0));
    // Breite eines Bildpunkts oder der Unschärfe am Himmel
    float aa = (1.0 / uFrameHeight + uBlur) * 2.0 * uTan;
    vec3 c = mix(encode(uDomeHorizon), encode(uDomeTop), 1.0 - exp(-max(d.y, 0.0) / (uDomeCurve * uDomeCurve + 0.01) * 0.9));
    c = mix(c, encode(uDomeGround), smoothstep(0.0, 0.3 * uDomeCurve + 0.02, -d.y));

    if (uStars.x > 0.0) {
      vec3 a = abs(d);
      float face = a.x > a.y && a.x > a.z ? (d.x > 0.0 ? 0.0 : 1.0) : a.y > a.z ? (d.y > 0.0 ? 2.0 : 3.0) : (d.z > 0.0 ? 4.0 : 5.0);
      vec2 on = face < 2.0 ? d.zy / a.x : face < 4.0 ? d.xz / a.y : d.xy / a.z;
      vec2 at = (on + 1.0) * 45.0, cell = floor(at);
      float id = uStars.z * 8.0 + face;
      if (chance(vec3(cell, id)) < uStars.x * 0.35) {
        float size = (0.035 + 0.14 * pow(chance(vec3(cell, id + 2000.0)), 4.0)) * uStars.y, w = aa * 45.0, seen = max(size, w * 0.6);
        vec2 mid = 0.5 + (vec2(chance(vec3(cell, id + 4000.0)), chance(vec3(cell, id + 6000.0))) - 0.5) * max(0.0, 1.0 - 2.0 * min(seen, 0.5));
        vec2 off = abs(at - cell - mid);
        float k = (1.0 - smoothstep(-w, w, max(off.x, off.y) - seen)) * min(1.0, (size * size) / (seen * seen)) * (0.45 + 0.55 * chance(vec3(cell, id + 8000.0)));
        c = mix(c, encode(uStarColor), k * smoothstep(-0.02, 0.25, d.y));
      }
    }
    if (uMoon.x > 0.0) {
      vec3 q = beside(d, uMoonDir);
      vec3 col = encode(uMoonColor);
      c = mix(c, col, uMoon.y * 0.5 * exp(-q.z / uMoon.x * 0.55));
      float k = 1.0 - smoothstep(-aa, aa, max(abs(q.x), abs(q.y)) - uMoon.x);
      if (k > 0.0) {
        vec2 cell = clamp(floor((q.xy / uMoon.x + 1.0) * 4.0), 0.0, 7.0);
        float crater = chance(vec3(cell, 95.0)) < 0.2 ? 0.17 : chance(vec3(floor(cell / 2.0), 92.0)) * 0.08;
        // Weich über die Schattengrenze, damit sie nicht flimmert
        vec2 edge = (q.xy / uMoon.x + 1.0) * 4.0 - vec2(uMoon.z, uMoon.w);
        float lit = 1.0 - smoothstep(-0.5, 0.5, min(edge.x, edge.y) / max(aa / uMoon.x * 4.0, 1e-4));
        if (uMoon.z > 7.0) lit = 1.0;
        c = mix(c, col * (1.0 - crater), k * mix(0.1, 1.0, lit));
      }
    }
    if (uSun.x > 0.0) {
      vec3 q = beside(d, uSunDir);
      vec3 col = encode(uSunColor);
      float r = q.z / uSun.x;
      c = mix(c, col, uSun.y * (0.75 * exp(-max(r - 1.0, 0.0) * 0.5) + 0.25 * exp(-r * 0.12)));
      if (uSun.z > 0.0) {
        float turn = atan(q.y, q.x) / TAU * uSun.w, wedge = abs(fract(turn) - 0.5) * 2.0, soft = 0.12 + aa * uSun.w / max(q.z, 1e-3);
        c = mix(c, col, uSun.z * smoothstep(0.5 - soft, 0.5 + soft, wedge) * exp(-max(r - 1.0, 0.0) * 0.09));
      }
      float edge = (uSunRound ? q.z : max(abs(q.x), abs(q.y))) - uSun.x;
      c = mix(c, col, 1.0 - smoothstep(-aa, aa, edge));
      // Hellerer Kern wie bei der Sonne im Spiel
      c = mix(c, vec3(1.0), 0.6 * (1.0 - smoothstep(-aa, aa, edge + uSun.x * 0.28)));
    }
    if (uClouds.x > 0.0) {
      vec2 sum = vec2(0.0);
      for (int i = 0; i < 9; i++) {
        vec2 o = uBlur > 0.0 ? vec2(cos(float(i) * 2.399963), sin(float(i) * 2.399963)) * sqrt((float(i) + 0.5) / 9.0) * uBlur : (vec2(mod(float(i), 3.0), floor(float(i) / 3.0)) - 1.0) / 3.0 / uFrameHeight;
        vec2 k = cloudsAt(lookAlong(o));
        sum += vec2(k.x, k.x * k.y);
      }
      sum /= 9.0;
      vec3 col = encode(uCloudColor);
      if (sum.x > 0.0) c = mix(c, col * mix(0.86, 1.0, sum.y / sum.x), sum.x * uClouds.z);
    }
    return c;
  }

  float band(float x, float width) { return width * 0.5 - abs(fract(x) - 0.5); }
  /** Deckung des Musters, Kanten so weich wie ein Bildpunkt oder wie eingestellt. */
  float shapeAt(vec2 p) {
    vec2 q = p - uShapeAt.xy;
    float s = uShapeAt.z, w = uShapeLook.z, r = length(q), ca = cos(uShapeAt.w), sa = sin(uShapeAt.w), f = 0.0, k = 1.0;
    q = vec2(ca * q.x + sa * q.y, ca * q.y - sa * q.x);
    if (uShape == 1) { float n = clamp(round(2.0 / s), 2.0, 90.0); f = band(atan(q.x, q.y) / TAU * n + 0.5, w) * TAU / n * r; }
    else if (uShape == 2) f = band(q.x / s, w) * s;
    else if (uShape == 3) f = band(r / s, w) * s;
    else if (uShape == 4) f = band(q.y / s + abs(fract(q.x / s) - 0.5), w) * s * 0.7;
    else if (uShape == 5) { vec2 t = (abs(fract(q / s * 0.5) - 0.5) - 0.25) * 2.0 * s; f = min(abs(t.x), abs(t.y)) * sign(t.x * t.y); }
    else if (uShape == 6) f = (w * 0.5 - length(fract(q / s) - 0.5)) * s;
    else if (uShape == 7) { vec2 t = abs(fract(q / s) - 0.5); f = (w * 0.5 - max(t.x, t.y)) * s; }
    else if (uShape == 8) {
      float y = q.y / s / 0.866, row = floor(y); y -= row;
      vec2 t = vec2(abs(fract(q.x / s + row * 0.5) - 0.5), y);
      // Abstand zu den drei Seiten; Füllung schrumpft das Dreieck zur Mitte hin.
      f = (min(t.y * 0.866, ((1.0 - t.y) * 0.5 - t.x) * 0.866) - (1.0 - w) * 0.2887) * s;
    }
    else if (uShape <= 12) {
      float R = s * 0.5, e;
      if (uShape == 9) e = R - r;
      else if (uShape == 10) e = R - max(abs(q.x), abs(q.y));
      else if (uShape == 11) e = min(q.y + R * 0.5, R * 0.5 - q.y * 0.5 - abs(q.x) * 0.866);
      else { vec2 t = abs(q); e = R * 0.866 - max(t.y, t.x * 0.866 + t.y * 0.5); }
      float thick = (uShape == 11 ? 0.5 : uShape == 12 ? 0.866 : 1.0) * R * w;
      f = w >= 1.0 ? e : min(e, thick - e);
    }
    else if (uShape == 13) { vec2 cell = floor(q / s); float n = chance(vec3(cell, uShapeSeed)); vec2 t = 0.5 - abs(fract(q / s) - 0.5); return n < w ? n / w : 0.0; }
    else if (uShape == 14) {
      // Jede Zelle hält einen gedrehten Block, der nie über ihren Rand ragt.
      vec2 cell = floor(q / s), t = fract(q / s) - 0.5;
      float n = chance(vec3(cell, uShapeSeed)), a = (chance(vec3(cell, uShapeSeed + 1000.0)) - 0.5) * 1.6, size = 0.05 + 0.2 * chance(vec3(cell, uShapeSeed + 2000.0));
      t -= (vec2(chance(vec3(cell, uShapeSeed + 3000.0)), chance(vec3(cell, uShapeSeed + 4000.0))) - 0.5) * (1.0 - size * 2.83);
      t = vec2(cos(a) * t.x + sin(a) * t.y, cos(a) * t.y - sin(a) * t.x);
      if (n > w) return 0.0;
      f = (size - max(abs(t.x), abs(t.y))) * s; k = 0.35 + 0.65 * n / w;
    }
    else {
      // Zwei Reihen Hügel aus Blöcken, die hintere heller
      float column = floor(q.x / s), step_ = q.y / s;
      float near = floor((hills(vec2(column * 0.17, 0.0), uShapeSeed) + 0.5 * hills(vec2(column * 0.43, 3.0), uShapeSeed)) * 5.0), far = floor(hills(vec2(column * 0.11, 9.0), uShapeSeed + 5.0) * 7.0) + 3.0;
      f = near - step_; k = 1.0;
      if (f < 0.0) { f = far - step_; k = 0.45; }
      f *= s;
    }
    float soft = 0.6 / uFrameHeight + uShapeLook.y * s * 0.35;
    return k * smoothstep(-soft, soft, f);
  }
  bool backdropDone = false;
  vec3 backdropKept;
  vec3 backdropBase(vec2 p);
  /** Hintergrund samt Farbschein, Formen und Körnung. Wird je Bildpunkt nur einmal berechnet. */
  vec3 backdrop() {
    if (backdropDone) return backdropKept;
    vec2 p = (uFrame.xy + vUv * uFrame.zw - 0.5) * vec2(uAspect, 1.0);
    vec3 c = backdropBase(p);
    if (uGlowA.w > 0.0 || uGlowB.w > 0.0 || uShape > 0 || uGrain > 0.0) {
      c = encode(c);
      vec2 a = (p - uGlowA.xy) / uGlowA.z, b = (p - uGlowB.xy) / uGlowB.z;
      c = mix(c, encode(uGlowAColor), uGlowA.w * exp(-dot(a, a) * 4.0));
      c = mix(c, encode(uGlowBColor), uGlowB.w * exp(-dot(b, b) * 4.0));
      if (uShape > 0) {
        float r = length(p - uShapeAt.xy) / (0.5 * length(vec2(uAspect, 1.0))), fade = uShapeLook.w;
        float k = fade >= 0.0 ? 1.0 - fade * smoothstep(0.0, 1.0, r) : 1.0 + fade * (1.0 - smoothstep(0.1, 0.9, r));
        c = mix(c, encode(uShapeColor), shapeAt(p) * uShapeLook.x * k);
      }
      // Der kleine Versatz hält die Bildpunktmitten von den Korngrenzen weg, sonst passen Kacheln beim Export nicht zusammen.
      vec2 dots = floor(p * 1080.0 + 0.1);
      c += (chance(vec3(dots, 5.0)) + chance(vec3(dots, 6.0)) - 1.0) * uGrain * 0.22;
      c = decode(clamp(c + (chance(vec3(floor(p * uFrameHeight + 0.25), 8.0)) - 0.5) / 255.0, 0.0, 1.0));
    }
    backdropDone = true;
    return backdropKept = c;
  }
  vec3 backdropBase(vec2 p) {
    // Zufälliges Rauschen unterhalb einer Farbstufe verhindert sichtbare Streifen in Verläufen.
    float noise = (fract(sin(dot(floor(p * uFrameHeight), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    if (uMode == 1) {
      vec2 dir = vec2(sin(uAngle), -cos(uAngle));
      vec2 q = (p - uCenter.xy) / uCenter.z;
      float along = dot(q, dir) / (abs(dir.x) * uAspect + abs(dir.y));
      float k = uGradient == 1 ? length(q) / length(vec2(uAspect, 1.0) * 0.5) : uGradient == 2 ? (abs(dot(q, dir)) + abs(dot(q, vec2(-dir.y, dir.x)))) / (0.5 * uAspect + 0.5) : uGradient == 3 ? abs(along) * 2.0 : along + 0.5;
      k = clamp(k, 0.0, 1.0);
      if (uSteps > 1.0) {
        // Harte Stufen, an den Grenzen einen Bildpunkt weich
        float at = k * uSteps, w = clamp(fwidth(at), 1e-4, 1.0), e = floor(at + 0.5);
        k = clamp((at < e ? e - 1.0 : e) + (abs(at - e) < w * 0.5 ? smoothstep(-0.5, 0.5, (at - e) / w) - (at < e ? 0.0 : 1.0) : 0.0), 0.0, uSteps - 1.0) / (uSteps - 1.0);
      }
      vec3 from = encode(uBackground), to = encode(uBackground2), middle = encode(uBackground3);
      vec3 c = uMiddle < 0.0 ? mix(from, to, k) : k < uMiddle ? mix(from, middle, k / uMiddle) : mix(middle, to, (k - uMiddle) / (1.0 - uMiddle));
      return decode(c + noise);
    }
    if (uMode == 4) return decode(clamp(domeAt() + noise, 0.0, 1.0));
    if (uMode < 2) return uBackground;
    // Texturpixel je Rahmenhöhe
    float texels = uMode == 2 ? uTexSize.y / (uContain ? min(1.0, uAspect * uTexSize.y / uTexSize.x) : max(1.0, uAspect * uTexSize.y / uTexSize.x)) : uTexSize.y * uTan * 4.0 / TAU;
    float lod = max(0.0, log2(texels / uFrameHeight));
    vec3 c = vec3(0.0);
    if (uBlur <= 0.0) c = uMode == 2 ? imageAt(p, lod) : skyAt(vec2(0.0), lod);
    else {
      lod = max(lod, log2(max(1.0, uBlur * texels * 0.25)));
      for (int i = 0; i < 64; i++) {
        float r = sqrt((float(i) + 0.5) / 64.0) * uBlur, a = float(i) * 2.399963;
        vec2 o = vec2(cos(a), sin(a)) * r;
        c += uMode == 2 ? imageAt(p + o, lod) : skyAt(o, lod);
      }
      c /= 64.0;
    }
    if (uMode == 3) {
      c *= uSkyBrightness;
      // HDR reicht weit über Weiß hinaus; helle Stellen laufen weich aus statt hart abzureißen.
      if (uHdr) c = mix(c, 0.7 + 0.3 * (1.0 - exp((0.7 - c) / 0.3)), step(0.7, c));
    }
    return uBlur > 0.0 ? decode(encode(clamp(c, 0.0, 1.0)) + noise) : c;
  }`;

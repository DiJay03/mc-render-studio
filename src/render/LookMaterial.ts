import type { Lines } from '../core/lines';
import { extend, type ThreeElement } from '@react-three/fiber';
import { Color, Matrix4, MeshLambertMaterial, Sphere, Vector3, Vector4, type Box3, type BufferGeometry, type Material, type MeshLambertMaterialParameters } from 'three';

import { MAX_LIGHTS } from '../core/lights';

export const MAX_SHAFTS = 4;
/** Für alle Materialien gemeinsam; die Pipeline setzt sie vor jedem Bild. */
export const lookUniforms = {
  uShadowSaturation: { value: 0 },
  uGradient: { value: 0 },
  uSunDir: { value: new Vector3(0, 1, 0) },
  uFaceGradient: { value: 0 },
  /** Farbe mal Stärke */
  uFill: { value: new Vector3() },
  uFillHeight: { value: 1 }, uHighlightReach: { value: 1 },
  /** Lichtsäulen: Welt → Säule, Farbe mal Stärke, (Weitung, Reichweite nach oben, zur Seite, –), Größe in Blöcken */
  uShafts: { value: 0 },
  uShaftInverse: { value: Array.from({ length: MAX_SHAFTS }, () => new Matrix4()) },
  uShaftColor: { value: Array.from({ length: MAX_SHAFTS }, () => new Vector3()) },
  uShaftShape: { value: Array.from({ length: MAX_SHAFTS }, () => new Vector4()) },
  uShaftSize: { value: Array.from({ length: MAX_SHAFTS }, () => new Vector3()) },
  /** Laternen, Kerzen und andere leuchtende Objekte: Ort und Reichweite, Farbe mal Stärke */
  uGlows: { value: 0 },
  uGlowsAt: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) },
  uGlowsColor: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector3()) },
};

/** Lambert-Licht mit dem Key-Art-Farbmodell: Direktes Licht zeigt die Grundfarbe, Umgebungslicht zeigt
 *  ungefähr Grundfarbe^(1+s). Schatten werden dadurch satter und wärmer statt grau.
 *  Zweite Ausgabe für die Kantenerkennung: Normale (xyz → oktaedrisch xy) und Anteil direkten Lichts. */
export class LookMaterial extends MeshLambertMaterial {
  private readonly own = { uCenter: { value: new Vector3() }, uRadius: { value: 1 }, uHalf: { value: new Vector3(1, 1, 1) }, uGlow: { value: 0 }, uGlowColor: { value: new Color(1, 1, 1) }, uGlowRange: { value: 1 },
    uHalo: { value: 0 }, uHaloColor: { value: new Color(1, 1, 1) }, uFleck: { value: new Vector3(0, 0.12, 1) }, uFleckA: { value: new Color(1, 1, 1) }, uFleckB: { value: new Color(0, 0, 0) }, uStyle: { value: 0 }, uOwnReach: { value: 0 }, uGlint: { value: new Vector3(0, 0, 1) }, uGlintColor: { value: new Color(1, 1, 1) } };
  private ownLines: Lines | null = null;

  /** Eigene Linien statt der des Looks. Die Pipeline gibt ihnen mit `setStyle` eine Nummer. */
  get lines() { return this.ownLines; }
  set lines(v: Lines | null) { this.ownLines = v; if (!v) this.setStyle(0, 0); }
  setStyle(index: number, reach: number) { this.own.uStyle.value = index; this.own.uOwnReach.value = reach; }

  /** Leuchtstärke. Welche Pixel leuchten, sagt `defines={{ LOOK_GLOWMAP: '' }}` (Farbe je Ecke) oder die Ähnlichkeit zu `glowColor`. */
  get glow() { return this.own.uGlow.value; }
  set glow(v: number) { this.own.uGlow.value = v; }
  get glowRange() { return this.own.uGlowRange.value; }
  set glowRange(v: number) { this.own.uGlowRange.value = v; }
  get glowColor() { return this.own.uGlowColor.value; }
  /** Leuchtrand: Schein um den Umriss, den die Pipeline aus der dritten Ausgabe rechnet. */
  get halo() { return this.own.uHalo.value; }
  set halo(v: number) { this.own.uHalo.value = v; }
  get haloColor() { return this.own.uHaloColor.value; }
  /** Schimmer verzauberter Dinge: Stärke, Ablauf 0–1, Streifengröße. */
  get glint() { return this.own.uGlint.value; }
  get glintColor() { return this.own.uGlintColor.value; }
  /** Flecken auf dem Boden, nur mit `defines={{ LOOK_FLECKS: '' }}`: Menge 0–1, Länge in Blöcken, Verteilung. */
  get fleck() { return this.own.uFleck.value; }
  get fleckColor() { return this.own.uFleckA.value; }
  get fleckColor2() { return this.own.uFleckB.value; }

  /** Mit `defines={{ LOOK_CATCHER: '' }}` ein Schattenfänger: `color` ist dann die Schattenfarbe, `opacity` die Deckkraft. */
  constructor(params?: MeshLambertMaterialParameters) {
    super(params);
    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, lookUniforms, this.own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 rim; varying vec3 vRim;
          uniform vec3 uCenter; uniform float uRadius; uniform vec3 uSunDir, uHalf; varying float vToSun, vFace, vHeight; varying vec3 vLookWorld;
          #ifdef LOOK_SPRITE
            attribute vec2 corner;
          #endif
          #ifdef LOOK_BOARD
            attribute vec3 offset; attribute vec2 facing;
          #endif
          #ifdef LOOK_GLOWMAP
            attribute vec3 glow; varying vec3 vGlow;
          #endif
          #ifdef LOOK_FLECKS
            varying vec2 vFleck, vFleckEdge;
          #endif`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          #ifdef LOOK_SPRITE
            // Zeigt immer zur Kamera. Beleuchtet wird es, als läge es halb auf dem Boden, dann sieht es aus jeder Richtung gleich aus.
            mvPosition.xy += corner * length(modelMatrix[1].xyz);
            gl_Position = projectionMatrix * mvPosition;
            vNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + vec3(0.0, 0.0, 0.6));
          #endif
          #ifdef LOOK_BOARD
            // Displays aus dem Spiel: drehen sich ganz (1), nur um die Hochachse (2) oder nur nach oben und unten (3) zur Kamera.
            vec3 toEye = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), alongX = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 boardX = facing.x < 2.5 ? alongX : normalize((modelMatrix * vec4(cos(facing.y), 0.0, sin(facing.y), 0.0)).xyz);
            vec3 boardZ = facing.x < 1.5 ? toEye : facing.x < 2.5 ? normalize(vec3(alongX.z * -1.0, 0.0, alongX.x)) : normalize(cross(boardX, vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1])));
            vec3 boardY = cross(boardZ, boardX);
            mvPosition.xyz += mat3(viewMatrix) * (boardX * offset.x + boardY * offset.y + boardZ * offset.z) * length(modelMatrix[1].xyz);
            gl_Position = projectionMatrix * mvPosition;
            vNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + vec3(0.0, 0.0, 0.6));
          #endif`)
        .replace('#include <fog_vertex>', `#include <fog_vertex>
          #ifdef LOOK_GLOWMAP
            vGlow = glow;
          #endif
          #ifdef LOOK_FLECKS
            vFleck = transformed.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
            vFleckEdge = transformed.xy * 2.0;
          #endif
          vRim = rim; // fehlt bei den meisten Formen und ist dann 0
          vec3 lookOffset = mat3(modelMatrix) * (transformed - uCenter);
          vToSun = dot(lookOffset, uSunDir) / max(uRadius * length(modelMatrix[1].xyz), 0.25);
          vLookWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vHeight = vLookWorld.y;
          // Verlauf von -1 bis 1 quer über die Fläche: auf Lichtseiten zur Sonne hin, auf Schattenseiten zum Boden hin.
          vec3 faceN = normalize(inverseTransformDirection(transformedNormal, viewMatrix));
          float faceSun = dot(faceN, uSunDir);
          vec3 faceTo = faceSun > 0.02 ? uSunDir : vec3(0.0, -1.0, 0.0);
          faceTo -= faceN * dot(faceTo, faceN);
          // Trifft die Sonne eine Fläche genau von vorn, gäbe es keine Richtung; dann läuft der Verlauf nach oben.
          if (length(faceTo) < 0.05) { faceTo = abs(faceN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0); faceTo -= faceN * dot(faceTo, faceN); }
          faceTo = normalize(faceTo);
          mat3 faceAxes = mat3(modelMatrix);
          float reach = 0.0;
          for (int i = 0; i < 3; i++) if (abs(dot(normalize(faceAxes[i]), faceN)) < 0.7) reach += abs(dot(faceAxes[i], faceTo)) * uHalf[i];
          vFace = clamp(dot(lookOffset, faceTo) / max(reach, 1e-4), -1.0, 1.0);`);
      const sum = /vec3 outgoingLight = [^;]+;/;
      if (!sum.test(shader.fragmentShader)) throw new Error('Lambert-Shader hat sich geändert: LookMaterial anpassen.');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          layout(location = 1) out highp vec4 gInfo;
          layout(location = 2) out highp vec4 gHalo;
          layout(location = 3) out highp vec4 gStyle;
          uniform float uStyle, uOwnReach;
          varying vec3 vRim;
          uniform float uHighlightReach;
          /** Liegt in dieser Richtung ein dünner Rand näher als best Bildpunkte? Merkt sich dann die Richtung dorthin. */
          void wallNear(float v, inout float best, inout vec2 to) {
            if (v < 3.5) return;
            float mask = clamp(floor(v / 4.0 + 0.001), 1.0, 3.0), at = clamp(v - mask * 4.0, 0.0, 1.0);
            vec2 grow = vec2(dFdx(v), dFdy(v));
            float steep = max(length(grow), 1e-6);
            if (mask != 2.0 && at / steep < best) { best = at / steep; to = -grow / steep; }
            if (mask != 1.0 && (1.0 - at) / steep < best) { best = (1.0 - at) / steep; to = grow / steep; }
          }
          uniform float uHalo; uniform vec3 uHaloColor;
          uniform float uShadowSaturation; uniform float uGradient, uFaceGradient, uFillHeight; uniform vec3 uFill; varying float vToSun, vFace, vHeight; varying vec3 vLookWorld;
          uniform int uShafts; uniform mat4 uShaftInverse[${MAX_SHAFTS}]; uniform vec3 uShaftColor[${MAX_SHAFTS}], uShaftSize[${MAX_SHAFTS}]; uniform vec4 uShaftShape[${MAX_SHAFTS}];
          uniform float uGlow, uGlowRange; uniform vec3 uGlowColor;
          uniform int uGlows; uniform vec4 uGlowsAt[${MAX_LIGHTS}]; uniform vec3 uGlowsColor[${MAX_LIGHTS}];
          uniform vec3 uGlint, uGlintColor;
          float glintHash(float i) { return fract(sin(i * 127.1 + 3.7) * 43758.5453); }
          /** Weiche, ungleich breite Streifen. Sie wiederholen sich nach 24 Stück, damit der Ablauf sich ohne Sprung schließt. */
          float glintBand(float u) {
            float i = floor(u), f = u - i;
            return smoothstep(0.42, 0.95, mix(glintHash(mod(i, 24.0)), glintHash(mod(i + 1.0, 24.0)), f * f * (3.0 - 2.0 * f)));
          }
          #ifdef LOOK_GLOWMAP
            varying vec3 vGlow;
          #endif
          #ifdef LOOK_FLECKS
            varying vec2 vFleck, vFleckEdge;
            uniform vec3 uFleck, uFleckA, uFleckB;
            float fleckHash(ivec2 c, int k) {
              uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(k) * 2246822519u + uint(int(uFleck.z)) * 3266489917u;
              h = (h ^ (h >> 13u)) * 1274126177u;
              h = (h ^ (h >> 16u)) * 2654435761u;
              return float((h ^ (h >> 15u)) & 65535u) / 65536.0;
            }
            // Höchstens ein Rechteck je Zelle. Die Zeilen sind gegeneinander verschoben, sonst sieht man das Raster.
            vec4 fleckAt() {
              vec2 cell = uFleck.y * vec2(1.7, 0.95), p = vFleck / cell;
              int row = int(floor(p.y));
              p.x += fleckHash(ivec2(0, row), 9);
              ivec2 c = ivec2(int(floor(p.x)), row);
              if (fleckHash(c, 1) >= uFleck.x) return vec4(0.0);
              vec2 size = vec2(0.3 + 0.35 * fleckHash(c, 2), 0.35 + 0.35 * fleckHash(c, 3));
              vec2 at = fract(p) - vec2(fleckHash(c, 4), fleckHash(c, 5)) * (1.0 - size);
              if (at.x < 0.0 || at.y < 0.0 || at.x > size.x || at.y > size.y) return vec4(0.0);
              // Zum Rand des Bodens hin auslaufend, damit dort keine Kante entsteht.
              return vec4(fleckHash(c, 6) < 0.55 ? uFleckA : uFleckB, 1.0 - smoothstep(0.5, 1.0, max(abs(vFleckEdge.x), abs(vFleckEdge.y))));
            }
          #endif
          vec2 octEncode(vec3 n) {
            n /= abs(n.x) + abs(n.y) + abs(n.z);
            return n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
          }`)
        .replace(sum, `
          // Teilweise auf den hellsten Kanal bezogen, sonst versinken dunkle Farben im Schatten in Schwarz.
          vec3 lookBase = max(diffuseColor.rgb, vec3(1e-4));
          float lookMax = max(lookBase.r, max(lookBase.g, lookBase.b));
          vec3 lookShade = pow(lookBase / pow(lookMax, 0.65), vec3(uShadowSaturation));
          vec3 outgoingLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * lookShade)
            * max(0.0, 1.0 + uGradient * vToSun) + totalEmissiveRadiance;
          #if !defined(LOOK_GROUND) && !defined(LOOK_PLAIN) && !defined(LOOK_FLAT)
            // Dunkles Ende satter, helles Ende heller: So wirkt der Verlauf gemalt statt nur abgedunkelt.
            float dim = uFaceGradient * (0.5 - 0.5 * vFace), lift = uFaceGradient * max(vFace, 0.0);
            outgoingLight *= mix(vec3(1.0), pow(lookBase / lookMax, vec3(0.5)) * 0.42, dim) * (1.0 + 0.5 * lift);
          #endif
          vec3 fillN = inverseTransformDirection(normalize(normal), viewMatrix);
          outgoingLight += uFill * (lookBase * 0.75 + 0.05) * (0.5 - 0.5 * fillN.y) * exp(-max(vHeight, 0.0) / uFillHeight);
          // Lichtsäulen beleuchten, was in ihnen und neben ihnen steht: am stärksten Flächen, die zu ihrem Fuß zeigen.
          for (int i = 0; i < uShafts; i++) {
            vec3 q = (uShaftInverse[i] * vec4(vLookWorld, 1.0)).xyz, size = uShaftSize[i];
            float wide = 0.5 * (1.0 + uShaftShape[i].x * clamp(q.y, 0.0, 1.0)), off = length(max(abs(q.xz) - max(wide, 0.0), 0.0) * size.xz);
            // In die Säule gedreht, ohne ihre Streckung
            vec3 n = normalize(mat3(uShaftInverse[i]) * fillN * size);
            vec3 toFoot = normalize(vec3(-q.x * 0.6, -max(q.y, 0.0) - 0.12, -q.z * 0.6) * size);
            float face = clamp(0.5 + 0.5 * dot(n, toFoot), 0.0, 1.0);
            float strength = face * exp(-max(q.y, 0.0) * size.y / uShaftShape[i].y - off / uShaftShape[i].z) * smoothstep(-0.35, 0.02, q.y * size.y);
            outgoingLight += uShaftColor[i] * (lookBase * 0.85 + 0.03) * strength;
          }
          // Wie eine Lampe, nur ganz nah nicht so grell. Flächen quer zum Licht bekommen noch etwas ab, und nach außen läuft es sanft aus.
          for (int i = 0; i < uGlows; i++) {
            vec3 to = uGlowsAt[i].xyz - vLookWorld;
            float d2 = dot(to, to), edge = d2 / (uGlowsAt[i].w * uGlowsAt[i].w);
            if (edge >= 1.0) continue;
            float face = clamp((dot(fillN, to / sqrt(max(d2, 1e-6))) + 0.15) / 1.15, 0.0, 1.0);
            outgoingLight += lookBase * uGlowsColor[i] * (RECIPROCAL_PI * face * (1.0 - edge) * (1.0 - edge) / (d2 + 0.22));
          }
          if (uGlow > 0.0) {
            #ifdef LOOK_GLOWMAP
              outgoingLight += vGlow * uGlow;
            #else
              float off = distance(sRGBTransferOETF(vec4(lookBase, 1.0)).rgb, sRGBTransferOETF(vec4(uGlowColor, 1.0)).rgb) / 1.7321;
              outgoingLight += lookBase * uGlow * (uGlowRange >= 1.0 ? 1.0 : 1.0 - smoothstep(uGlowRange * 0.8, uGlowRange, off));
            #endif
          }
          #ifdef LOOK_UNLIT
            outgoingLight = lookBase * uGlow; // Himmelskörper: Lampen der Szene erreichen sie nicht
          #endif
          if (uGlint.x > 0.0) {
            vec3 at = vLookWorld / uGlint.z;
            float streaks = glintBand(dot(at, vec3(3.1, 2.5, 2.0)) - uGlint.y * 24.0) + 0.7 * glintBand(dot(at, vec3(-3.4, 4.6, 2.6)) + uGlint.y * 48.0);
            outgoingLight += uGlintColor * uGlint.x * (0.1 * uGlint.x + streaks) * (0.45 + 0.75 * luminance(lookBase));
          }
          float lookLit = luminance(reflectedLight.directDiffuse) / max(luminance(diffuseColor.rgb), 0.01);
          gHalo = vec4(uHaloColor * uHalo, uHalo > 0.0 ? 1.0 : 0.0);
          gInfo = vec4(octEncode(normalize(normal)), clamp(lookLit, 0.0, 1.0), 1.0);
          // Kennzeichen: 0.9 = dünner Rand der zweiten Schicht, 2 bis 3 = Fläche neben so einem Rand, mit der Richtung dorthin
          // Nur bei Deckendem, sonst würde das Kennzeichen als Deckkraft gelten.
          #ifdef OPAQUE
          if (vRim.x > 0.5) gInfo.a = 0.9;
          else {
            float wallDist = uOwnReach > 0.0 ? uOwnReach : uHighlightReach; vec2 wallTo = vec2(0.0);
            wallNear(vRim.y, wallDist, wallTo); wallNear(vRim.z, wallDist, wallTo);
            if (dot(wallTo, wallTo) > 0.5) gInfo.a = 2.0 + fract(atan(wallTo.y, wallTo.x) / 6.2831853 + 1.0);
          }
          #endif
          #ifdef LOOK_GROUND
            gInfo.a = 0.5; // Kennzeichen: kein Randlicht
          #endif
          #ifdef LOOK_PLAIN
            gInfo.a = 0.25; // Kennzeichen: gar keine Linien
          #endif
          #ifdef LOOK_SKY
            gInfo.z = -gInfo.z - 0.05; // Kennzeichen: gehört zum Himmel, Nebelwände lassen es aus
          #endif
          gStyle = vec4(uStyle, 0.0, 0.0, 1.0);
          #ifdef LOOK_SHEER
            // Licht in der Luft: Kanten und Leuchtränder dahinter bleiben, wie sie sind.
            gInfo.a = 0.0;
            gHalo = gStyle = vec4(0.0);
          #endif
          #ifdef LOOK_CATCHER
            // Wie viel Licht fehlt hier im Vergleich zu einer Szene ohne Schatten?
            float open = 0.0;
            #if NUM_POINT_LIGHTS > 0
              #pragma unroll_loop_start
              for (int i = 0; i < NUM_POINT_LIGHTS; i ++) {
                getPointLightInfo(pointLights[ i ], geometryPosition, directLight);
                open += luminance(directLight.color) * saturate(dot(geometryNormal, directLight.direction));
              }
              #pragma unroll_loop_end
            #endif
            #if NUM_SPOT_LIGHTS > 0
              #pragma unroll_loop_start
              for (int i = 0; i < NUM_SPOT_LIGHTS; i ++) {
                getSpotLightInfo(spotLights[ i ], geometryPosition, directLight);
                open += luminance(directLight.color) * saturate(dot(geometryNormal, directLight.direction));
              }
              #pragma unroll_loop_end
            #endif
            #if NUM_DIR_LIGHTS > 0
              #pragma unroll_loop_start
              for (int i = 0; i < NUM_DIR_LIGHTS; i ++) {
                getDirectionalLightInfo(directionalLights[ i ], directLight);
                open += luminance(directLight.color) * saturate(dot(geometryNormal, directLight.direction));
              }
              #pragma unroll_loop_end
            #endif
            float ambient = luminance(reflectedLight.indirectDiffuse) * PI;
            float missing = max(0.0, open - luminance(reflectedLight.directDiffuse) * PI) / max(open + ambient, 1e-4);
            outgoingLight = shadowColor;
            diffuseColor.a = opacity * clamp(missing, 0.0, 1.0);
            #ifdef LOOK_FLECKS
              // Der Schatten liegt über den Flecken.
              vec4 spot = fleckAt();
              float under = spot.a * (1.0 - diffuseColor.a), all = max(diffuseColor.a + under, 1e-4);
              outgoingLight = (shadowColor * diffuseColor.a + spot.rgb * under) / all;
              diffuseColor.a = all;
            #endif
            // Alpha 0 lässt die Kantendaten dahinter unberührt.
            gInfo.a = 0.0;
            gStyle = vec4(0.0);
          #endif`)
        .replace('#include <lights_lambert_fragment>', `
          #ifdef LOOK_CATCHER
            vec3 shadowColor = diffuseColor.rgb;
            diffuseColor.rgb = vec3(1.0);
          #elif defined(LOOK_FLECKS)
            vec4 spot = fleckAt();
            diffuseColor.rgb = mix(diffuseColor.rgb, spot.rgb, spot.a);
          #endif
          #include <lights_lambert_fragment>`);
    };
    this.customProgramCacheKey = () => 'look';
  }

  setShape({ center, radius }: Sphere, box: Box3) {
    this.own.uCenter.value.copy(center);
    this.own.uRadius.value = radius;
    box.getSize(this.own.uHalf.value).multiplyScalar(0.5);
  }
}

/** Als onBeforeRender am Mesh: Der Verlauf richtet sich nach Mitte und Größe des Teils. */
export const passShape = (_r: unknown, _s: unknown, _c: unknown, geometry: BufferGeometry, material: Material) => {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (material instanceof LookMaterial) material.setShape(geometry.boundingSphere!, geometry.boundingBox!);
};

extend({ LookMaterial });
declare module '@react-three/fiber' {
  interface ThreeElements { lookMaterial: ThreeElement<typeof LookMaterial> }
}

import { ATMOSPHERE } from './atmosphere';
import { BACKDROP } from './backdrop';

export const MAX_RIMS = 4;

export const FULLSCREEN = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Zeichnet Kontur und Innenkanten in ein einzelnes Teilbild. Farben sind mit Alpha vormultipliziert. */
export const EDGES = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tColor, tInfo, tDepth;
  uniform mat4 uInvProj;
  uniform vec2 uTexel;
  uniform float uOutline, uOutlineWidth, uSeam, uHighlight, uHighlightWidth, uShadowSaturation, uContourLight;
  uniform vec3 uSunView;
  /** Helle Linien nur an Kanten, die zur Sonne zeigen, dafür auch am Umriss */
  uniform bool uSunEdges;
  /** Eigene Linienfarben: rgb und wie stark sie gelten; Helligkeit 1 = wie berechnet */
  uniform vec4 uInk, uShine;
  uniform float uInkLight, uShineLight;

  uniform int uRimCount;
  uniform vec3 uRimDir[${MAX_RIMS}], uRimColor[${MAX_RIMS}];
  uniform float uRimWidth[${MAX_RIMS}];

  vec3 octDecode(vec2 e) {
    vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
    if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
    return normalize(n);
  }
  vec3 viewPos(vec2 uv, float d) { vec4 p = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }

  ${ATMOSPHERE}
  /** Himmelskörper tragen das Vorzeichen als Kennzeichen, siehe LookMaterial. */
  float lit(float z) { return z < 0.0 ? -z - 0.05 : z; }
  vec3 lines(vec4 color, float depth);

  void main() {
    vec4 color = texture2D(tColor, vUv);
    float depth = texture2D(tDepth, vUv).r;
    #ifdef EMPTY_BEAMS
      gl_FragColor = emptyBeams(depth);
    #else
      if (depth < 1.0) color.rgb = lines(color, depth);
      gl_FragColor = atmosphere(color, depth);
    #endif
  }

  /** Wie sehr dieser Punkt an einem Umriss liegt, der im Bild zur Sonne zeigt. */
  float sunContour(vec3 P, vec3 N, float eps, float open) {
    vec2 outward = vec2(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634;
      vec2 dir = vec2(cos(a), sin(a)), q = vUv + dir * uTexel * uHighlightWidth;
      if (q != clamp(q, 0.0, 1.0)) continue;
      float dq = texture2D(tDepth, q).r;
      if (dq < 1.0) {
        vec3 Q = viewPos(q, dq), M = octDecode(texture2D(tInfo, q).xy);
        if (dot(N, Q - P) >= -eps || dot(M, P - Q) <= 0.06) continue;
      }
      outward += dir;
    }
    if (dot(outward, outward) < 0.25) return 0.0;
    // Steht die Sonne genau hinter der Kamera, zeigt kein Umriss zu ihr.
    float aside = length(uSunView.xy);
    return smoothstep(0.1, 0.5, dot(normalize(outward), uSunView.xy / max(aside, 1e-4))) * smoothstep(0.05, 0.3, aside) * open;
  }

  vec3 lines(vec4 color, float depth) {
    vec4 info = texture2D(tInfo, vUv);
    if (info.a < 0.4) return color.rgb;
    vec3 P = viewPos(vUv, depth), N = octDecode(info.xy);
    float eps = max(0.003, -P.z * 0.0005);
    float line = 0.0, glow = 0.0;
    vec2 outward = vec2(0.0);
    if (uAo > 0.0) {
      // Auch Kontaktschatten werden farbsatt statt grau. Leuchtendes bleibt hell.
      float peak = max(color.r, max(color.g, color.b)), dark = uAo * occlusion(P, N) * (1.0 - smoothstep(1.0, 2.0, peak));
      color.rgb *= (1.0 - dark) * mix(vec3(1.0), pow(max(color.rgb, 1e-4) / max(peak, 1e-4), vec3(uShadowSaturation)), dark);
    }
    vec3 bright = color.rgb;

    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634;
      vec2 dir = vec2(cos(a), sin(a)) * uTexel;

      // Außenkontur: Der Nachbar liegt hinter dieser Fläche, und dieser Punkt schwebt über der Fläche des Nachbarn.
      vec2 q = vUv + dir * uOutlineWidth;
      if (q == clamp(q, 0.0, 1.0)) {
        float dq = texture2D(tDepth, q).r;
        if (dq >= 1.0) { line = max(line, uOutline); outward += vec2(cos(a), sin(a)); }
        else {
          vec3 Q = viewPos(q, dq), M = octDecode(texture2D(tInfo, q).xy);
          float above = dot(M, P - Q);
          // Bis etwa ein Pixel Höhe ist es eine Naht der zweiten Schicht.
          if (dot(N, Q - P) < -eps && above > eps) {
            line = max(line, above > 0.06 ? uOutline : uSeam);
            if (above > 0.06) outward += vec2(cos(a), sin(a));
          }
        }
      }

      // Innenkante: Beide Flächen fallen voneinander weg und hängen zusammen.
      q = vUv + dir * uHighlightWidth;
      float dh = texture2D(tDepth, q).r;
      if (dh < 1.0) {
        vec4 iq = texture2D(tInfo, q);
        vec3 Q = viewPos(q, dh), M = octDecode(iq.xy);
        if (dot(N, M) < 0.95 && dot(N, Q - P) < eps && dot(M, P - Q) < eps) {
          float hit = max(lit(info.z), lit(iq.z));
          // Eine Kante leuchtet, wenn ihre Schräge zwischen beiden Flächen zur Sonne zeigt.
          glow = max(glow, uSunEdges ? smoothstep(0.35, 0.65, dot(normalize(N + M), uSunView)) * smoothstep(0.0, 0.3, hit) : mix(0.2, 1.0, hit));
          bright = max(bright, texture2D(tColor, q).rgb);
        }
      }
    }
    // Böden bleiben außen vor, sonst leuchtet der Horizont.
    if (uSunEdges && info.a > 0.75) {
      float rim = sunContour(P, N, eps, dot(N, uSunView) > 0.02 ? smoothstep(0.0, 0.3, lit(info.z)) : 1.0);
      glow = max(glow, rim);
      line *= 1.0 - rim * uHighlight;
    }
    vec3 c = color.rgb;
    vec3 shine = pow(max(bright, 0.0), vec3(0.6)) * 1.2 * uShineLight;
    c = mix(c, uShineLight < 1.0 || uShine.a > 0.0 ? mix(shine, uShine.rgb * uShineLight, uShine.a) : max(c, shine), glow * uHighlight);
    vec3 ink = mix(pow(max(c, 0.0), vec3(1.0 + uShadowSaturation)) * 0.22, uInk.rgb, uInk.a) * uInkLight;
    if (uContourLight > 0.0 && dot(outward, outward) > 0.25) {
      // Umrisse, die zum Licht zeigen, sind helle Lichtkanten statt dunkler Striche.
      float toSun = smoothstep(-0.15, 0.45, dot(normalize(outward), normalize(uSunView.xy + 1e-5)));
      ink = mix(ink, max(c, pow(max(color.rgb, 0.0), vec3(0.6)) * 1.35 + 0.04 * color.a), toSun * uContourLight);
    }
    c = mix(c, ink, line);

    // Randlicht: Umrisse, die zur Lampe zeigen, leuchten in deren Farbe. Nach außen heller.
    // Böden bleiben außen vor, sonst glüht der Horizont.
    for (int r = 0; r < uRimCount && info.a > 0.75; r++) {
      vec2 toLight = normalize(uRimDir[r].xy + 1e-5);
      float behind = smoothstep(0.75, 0.0, uRimDir[r].z), rim = 0.0;
      for (int i = 0; i < 16; i++) {
        float a = float(i % 8) * 0.7853981634, near = i < 8 ? 1.0 : 0.5;
        vec2 dir = vec2(cos(a), sin(a));
        float facing = dot(dir, toLight);
        if (facing <= 0.0) continue;
        vec2 q = vUv + dir * uTexel * uRimWidth[r] * near;
        float dq = texture2D(tDepth, q).r;
        bool open = dq >= 1.0;
        if (!open) { vec3 Q = viewPos(q, dq); open = dot(N, Q - P) < -0.15 && Q.z < P.z - 0.15; }
        if (open) rim = max(rim, facing * (i < 8 ? 0.55 : 1.0));
      }
      c += uRimColor[r] * rim * behind * color.a;
    }
    return c;
  }`;

export const ACCUMULATE = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tSum, tNew;
  uniform float uWeight;
  void main() { gl_FragColor = mix(texture2D(tSum, vUv), texture2D(tNew, vUv), uWeight); }`;

export const COPY = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  void main() { gl_FragColor = texture2D(tMap, vUv); }`;

const COMMON = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  vec3 decode(vec3 c) { return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  ${BACKDROP}`;

/** Was hell genug ist, um zu strahlen. */
export const BLOOM_SOURCE = /* glsl */ `
  ${COMMON}
  uniform vec2 uTexel;
  uniform float uExposure, uThreshold;
  uniform bool uTransparent, uLight;
  uniform sampler2D tLight;
  void main() {
    vec4 t = vec4(0.0);
    vec3 light = vec3(0.0);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec2 at = vUv + (vec2(x, y) - 1.5) * 0.25 * uTexel;
      t += texture2D(tMap, at);
      if (uLight) light += texture2D(tLight, at).rgb;
    }
    t /= 16.0;
    vec3 c = (t.rgb + light / 16.0) * uExposure + (uTransparent ? vec3(0.0) : backdrop() * (1.0 - t.a));
    float peak = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(min(c * max(0.0, peak - uThreshold) / max(peak, 1e-4), 40.0), 1.0);
  }`;

/** Verkleinert die Farben der Leuchtränder. Ihr Umriss bleibt in voller Auflösung im Alphakanal der Vorlage. */
export const HALO_SOURCE = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap, tDepth;
  uniform vec2 uTexel, uUnproject;
  // Statt der Farbe: Abstand zur Kamera (r) und Anteil (g). Verwischt ergibt r / g, wie weit weg der Träger ist.
  uniform bool uDistance;
  void main() {
    vec3 c = vec3(0.0);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec2 at = vUv + (vec2(x, y) - 1.5) * 0.25 * uTexel;
      vec4 t = texture2D(tMap, at);
      c += uDistance ? vec3(t.a / (uUnproject.x * (texture2D(tDepth, at).r * 2.0 - 1.0) + uUnproject.y), t.a, 0.0) : t.rgb;
    }
    gl_FragColor = vec4(c / 16.0, 1.0);
  }`;

export const BLOOM_DOWN = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  vec3 at(float x, float y) { return texture2D(tMap, vUv + vec2(x, y) * uTexel).rgb; }
  void main() {
    vec3 inner = at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
    vec3 cross_ = at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0);
    vec3 corner = at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0);
    gl_FragColor = vec4(at(0.0, 0.0) * 0.125 + inner * 0.125 + cross_ * 0.0625 + corner * 0.03125, 1.0);
  }`;

const TENT = /* glsl */ `
  vec3 tent(sampler2D map, vec2 uv, vec2 texel) {
    vec3 c = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(map, uv + vec2(x, y) * texel).rgb * float((2 - abs(x)) * (2 - abs(y)));
    return c / 16.0;
  }`;

export const BLOOM_UP = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap, tSmall;
  uniform vec2 uTexel;
  uniform float uRadius;
  ${TENT}
  void main() { gl_FragColor = vec4(mix(texture2D(tMap, vUv).rgb, tent(tSmall, vUv, uTexel), uRadius), 1.0); }`;

/** Lichtschein, Farbkorrektur, Vignette und Ausgabe. Ohne „Auch Hintergrund“ erscheint der Hintergrund genau in der gewählten Farbe. */
export const PRESENT = /* glsl */ `
  ${COMMON}
  uniform sampler2D tDepth, tLight, tBloom, tHalo, tHaloMask, tHaloDistance;
  uniform float uExposure, uContrast, uSaturation, uTemperature, uBloom, uVignette, uVignetteSize;
  uniform int uToneMap;
  uniform vec2 uBloomTexel;
  uniform vec4 uBloomFrame;
  uniform bool uTransparent, uWriteDepth, uGradeAll, uHalo, uLight;
  uniform vec2 uHaloTexel, uPixel, uUnproject;
  ${TENT}
  // Was deutlich vor dem Träger eines Leuchtrands liegt, verdeckt ihn. Mehrere Proben glätten die Kante.
  float haloOpen(vec2 at) {
    vec3 far = tent(tHaloDistance, at, uHaloTexel);
    if (far.g < 1e-5) return 1.0;
    float open = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      float here = 1.0 / max(uUnproject.x * (texture2D(tDepth, vUv + vec2(x, y) * uPixel).r * 2.0 - 1.0) + uUnproject.y, 1e-6);
      open += 1.0 - smoothstep(0.02, 0.12, far.r / far.g - here);
    }
    return open / 9.0;
  }
  vec3 grade(vec3 c) {
    c *= uExposure * vec3(1.0 + 0.25 * uTemperature, 1.0, 1.0 - 0.25 * uTemperature);
    c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSaturation), 0.0);
    c = 0.18 * pow(c / 0.18, vec3(uContrast));
    if (uToneMap == 1) {
      // Zu helle Farben behalten ihren Farbton und werden erst weit über Weiß allmählich weiß.
      float m = max(c.r, max(c.g, c.b));
      if (m > 0.8) c *= (0.8 + 0.2 * (1.0 - exp((0.8 - m) / 0.4))) / m;
      c = mix(c, vec3(1.0), 0.9 * smoothstep(1.2, 7.0, m));
    } else if (uToneMap == 2) {
      c *= 0.8;
      c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
    }
    return clamp(c, 0.0, 1.0);
  }
  void main() {
    vec4 t = texture2D(tMap, vUv);
    vec3 fg = t.a > 0.0 ? t.rgb / t.a : vec3(0.0), c;
    if (uTransparent) c = grade(fg) * t.a;
    else if (uGradeAll) c = grade(mix(backdrop(), fg, t.a));
    else c = mix(backdrop(), grade(fg), t.a);
    if (uLight) {
      // Strahlen vor dem Hintergrund: so viel heller, wie auch ein Objekt in dieser Farbe würde.
      vec4 light = texture2D(tLight, vUv);
      if (light.a > 0.0) {
        vec3 sky = mix(backdrop(), uGradeAll ? mix(backdrop(), fg, t.a) : c, light.a);
        c = min(c + light.a * (grade(sky + light.rgb / light.a) - grade(sky)), 1.0);
      }
    }
    float alpha = uTransparent ? t.a : 1.0;
    if (uHalo) {
      // Nur außerhalb der Objekte, die ihn tragen: Er umgibt sie, statt sie zu überstrahlen.
      vec2 at = uBloomFrame.xy + vUv * uBloomFrame.zw;
      vec3 h = (1.0 - exp(-tent(tHalo, at, uHaloTexel))) * (1.0 - texture2D(tHaloMask, vUv).a) * haloOpen(at);
      c += h * (1.0 - c);
      alpha += (1.0 - alpha) * max(h.r, max(h.g, h.b));
    }
    if (uBloom > 0.0) {
      vec3 b = 1.0 - exp(-uBloom * tent(tBloom, uBloomFrame.xy + vUv * uBloomFrame.zw, uBloomTexel));
      c += b * (1.0 - c);
      alpha += (1.0 - alpha) * max(b.r, max(b.g, b.b));
    }
    float corner = length((uFrame.xy + vUv * uFrame.zw - 0.5) * 2.0) / 1.4142;
    c *= 1.0 - uVignette * smoothstep(uVignetteSize * 0.8, uVignetteSize * 0.8 + 0.7, corner);
    gl_FragColor = vec4(encode(uTransparent ? c / max(alpha, 1e-4) : c), alpha);
    // Hilfslinien liegen oft genau auf Flächen; ein Hauch mehr Tiefe hält sie sichtbar.
    float d = uWriteDepth ? texture2D(tDepth, vUv).r : 1.0;
    gl_FragDepth = d + (1.0 - d) * 0.0002;
  }`;

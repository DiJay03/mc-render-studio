import { MAX_LIGHTS } from '../core/lights';
import { MAX_WALLS } from '../core/look';
export const MAX_BEAMS = 4;

/** Kontaktschatten, Dunst und Lichtstrahlen für ein Teilbild. Jedes Teilbild tastet woanders ab,
 *  erst der Mittelwert ist glatt. Der Startwert hängt an der Lage im ganzen Bild, damit Kacheln zusammenpassen. */
export const ATMOSPHERE = /* glsl */ `
  uniform mat4 uProj, uToWorld;
  uniform vec2 uPixel;
  uniform int uSeed;
  uniform float uAo, uAoRadius, uAoLimit, uHaze, uHazeHeight;
  uniform vec3 uHazeColor;
  uniform bool uHazeEmpty;
  uniform float uFog, uFogStart, uFogEnd;
  uniform vec3 uFogColor, uSubject;
  /** Nebelwände: Farbe und Deckkraft, (Abstand hinter der Figur, Breite des Übergangs) */
  uniform int uWalls;
  uniform vec4 uWallColor[${MAX_WALLS}];
  uniform vec2 uWallAt[${MAX_WALLS}];
  uniform bool uWallBlocky, uWallSky;

  /** Zufälliger Start je Pixel, dann gleichmäßige Schritte von Teilbild zu Teilbild. Das glättet viel schneller als reiner Zufall. */
  vec3 noise3(int n) {
    uvec3 v = uvec3(uvec2(gl_FragCoord.xy + uPixel), uint(n)) * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return fract(vec3(v) / 4294967296.0 + float(uSeed) * vec3(0.8191725134, 0.6710436067, 0.5497004779));
  }

  /** Anteil der Halbkugel über P, den nahe Flächen verdecken. */
  float occlusion(vec3 P, vec3 N) {
    float R = min(uAoRadius, uAoLimit * -P.z / uProj[1][1]), sum = 0.0;
    vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), B = cross(N, T);
    for (int i = 0; i < 8; i++) {
      vec3 h = noise3(i);
      float r = sqrt(h.x), a = h.y * 6.2831853;
      vec3 S = P + N * 0.004 + (T * cos(a) * r + B * sin(a) * r + N * sqrt(1.0 - h.x)) * R * h.z;
      vec4 clip = uProj * vec4(S, 1.0);
      vec2 q = clip.xy / clip.w * 0.5 + 0.5;
      if (q != clamp(q, 0.0, 1.0)) continue;
      float d = texture2D(tDepth, q).r;
      if (d >= 1.0) continue;
      float gap = viewPos(q, d).z - S.z;
      if (gap > 0.004 && gap < R * 1.5) sum += 1.0 - h.z * 0.5;
    }
    return min(1.0, sum / 8.0 * 1.5);
  }

  /** Dichte nimmt nach oben ab; das Integral entlang des Blickstrahls ist exakt lösbar. */
  float hazeAlong(vec3 from, vec3 ray, float far) {
    // Begrenzte Sichtweite, sonst entsteht auf Augenhöhe eine harte Kante.
    far = min(far, 40.0);
    float k = ray.y / uHazeHeight, x = clamp(k * far, -60.0, 60.0);
    float depth = abs(x) < 1e-4 ? far : (1.0 - exp(-x)) / k;
    return 1.0 - exp(-uHaze * exp(-max(from.y, 0.0) / uHazeHeight) * depth);
  }

  /** Schein um leuchtende Objekte: Mitte in der Welt und Halbmesser, Farbe mal Stärke */
  uniform int uAuras;
  uniform vec4 uAuraAt[${MAX_LIGHTS}];
  uniform vec3 uAuraColor[${MAX_LIGHTS}];
  /** Licht, das die Luft um jede Quelle zum Auge streut. Was davor steht, verdeckt es, denn summiert wird nur bis far. */
  vec3 auras(vec3 from, vec3 ray, float far) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < uAuras; i++) {
      vec3 to = uAuraAt[i].xyz - from;
      float R = uAuraAt[i].w, mid = dot(to, ray), off = dot(to, to) - mid * mid;
      if (off >= R * R) continue;
      float half_ = sqrt(R * R - off), a = max(-mid, -half_), b = min(far - mid, half_);
      if (b <= a) continue;
      float core = 0.1 * R, q = sqrt(max(off, 0.0) + core * core), fade = 1.0 - off / (R * R);
      sum += uAuraColor[i] * ((atan(b / q) - atan(a / q)) / q * core * 0.318 * fade * fade);
    }
    return sum;
  }

  #if BEAMS > 0
    uniform mat4 uBeamMatrix[BEAMS];
    uniform vec3 uBeamPos[BEAMS], uBeamDir[BEAMS], uBeamColor[BEAMS];
    /** Kosinus außen, Kosinus innen, 1 = Spotlicht, 1 = mit Schattenkarte */
    uniform vec4 uBeamCone[BEAMS];
    uniform highp sampler2DShadow tBeam0;
    #if BEAMS > 1
      uniform highp sampler2DShadow tBeam1;
    #endif
    #if BEAMS > 2
      uniform highp sampler2DShadow tBeam2;
    #endif
    #if BEAMS > 3
      uniform highp sampler2DShadow tBeam3;
    #endif

    float lattice(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float smoothNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(lattice(i), lattice(i + vec2(1, 0)), f.x), mix(lattice(i + vec2(0, 1)), lattice(i + vec2(1, 1)), f.x), f.y);
    }
    float open(int n, vec3 W) {
      if (uBeamCone[n].w < 0.5) return 1.0;
      vec4 s = uBeamMatrix[n] * vec4(W, 1.0);
      s.xyz /= s.w;
      if (s.xy != clamp(s.xy, 0.0, 1.0) || s.z > 1.0) return 1.0;
      if (n == 0) return texture(tBeam0, s.xyz);
      #if BEAMS > 1
        if (n == 1) return texture(tBeam1, s.xyz);
      #endif
      #if BEAMS > 2
        if (n == 2) return texture(tBeam2, s.xyz);
      #endif
      #if BEAMS > 3
        if (n == 3) return texture(tBeam3, s.xyz);
      #endif
      return 1.0;
    }

    vec3 beams(vec3 from, vec3 ray, float far) {
      vec3 sum = vec3(0.0);
      for (int n = 0; n < BEAMS; n++) {
        bool spot = uBeamCone[n].z > 0.5;
        // Beim Spotlicht nur den Bereich nahe der Lampe abtasten, sonst gingen die meisten Punkte daneben.
        float t0 = 0.0, t1 = min(far, 20.0), mid = 0.0, near = 1.0, a0 = 0.0, a1 = 0.0;
        if (spot) {
          mid = dot(uBeamPos[n] - from, ray);
          float off = length(uBeamPos[n] - from - ray * mid);
          if (off > 10.0) continue;
          float half_ = sqrt(100.0 - off * off);
          t0 = max(0.0, mid - half_); t1 = min(far, mid + half_);
          // Gleiche Winkel von der Lampe aus: Dort, wo es hell ist, liegen die Punkte dicht.
          near = max(off, 0.3); a0 = atan((t0 - mid) / near); a1 = atan((t1 - mid) / near);
        }
        if (t1 <= t0) continue;
        vec3 across = normalize(cross(uBeamDir[n], abs(uBeamDir[n].y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        float light = 0.0, dt = (t1 - t0) / 12.0, start = noise3(16 + n).x;
        for (int i = 0; i < 12; i++) {
          float at = t0 + (float(i) + start) * dt, v, size = dt;
          if (spot) {
            float side = near * tan(mix(a0, a1, (float(i) + start) / 12.0));
            at = mid + side; size = (near * near + side * side) / near * (a1 - a0) / 12.0;
          }
          vec3 W = from + ray * at;
          if (spot) {
            vec3 d = W - uBeamPos[n];
            float l = max(length(d), 0.05);
            v = smoothstep(uBeamCone[n].x, uBeamCone[n].y, dot(d / l, uBeamDir[n])) / (0.4 + l * l) * smoothstep(10.0, 6.0, l);
          } else {
            // Unregelmäßige Lücken in den Wolken machen aus Gegenlicht einzelne Strahlen.
            vec2 p = vec2(dot(W, across), dot(W, cross(uBeamDir[n], across)));
            v = smoothstep(0.35, 0.85, 0.65 * smoothNoise(p * 0.9) + 0.35 * smoothNoise(p * 2.7 + 7.0));
          }
          if (v > 0.0) light += v * size * open(n, W);
        }
        sum += uBeamColor[n] * light;
      }
      return sum;
    }
  #endif

  vec3 airLight(vec3 from, vec3 ray, float far) {
    vec3 sum = uAuras > 0 ? auras(from, ray, far) : vec3(0.0);
    #if BEAMS > 0
      sum += beams(from, ray, far);
    #endif
    return sum;
  }

  vec4 atmosphere(vec4 color, float depth) {
    // Sonne, Mond und Wolken tragen ein eigenes Kennzeichen (siehe LookMaterial).
    bool sky = depth >= 1.0 || texture2D(tInfo, vUv).z < -0.005;
    vec3 V = viewPos(vUv, min(depth, 0.999999));
    vec3 from = uToWorld[3].xyz, ray = normalize(mat3(uToWorld) * V);
    float far = depth >= 1.0 ? 1e4 : length(V);
    if (uFog > 0.0 && depth < 1.0) {
      float behind = far - distance(from, uSubject);
      color.rgb = mix(color.rgb, uFogColor * color.a, uFog * smoothstep(uFogStart, max(uFogEnd, uFogStart + 0.1), behind));
    }
    if (uWalls > 0 && (uWallSky ? depth < 1.0 || uHazeEmpty : !sky)) {
      vec3 W = from + ray * far;
      if (uWallBlocky) {
        // Jeder Block bekommt seinen Nebel als Ganzes, so verläuft die Grenze eckig statt rund.
        W = floor(W + ray * 0.04) + 0.5;
      }
      // Gezählt wird waagerecht in Blickrichtung, damit die Wände senkrecht stehen.
      vec3 ahead = uSubject - from; ahead.y = 0.0;
      float near = length(ahead), behind = sky ? 1e4 : near > 0.5 ? distance(from.xz, W.xz) - near : length(V) - near;
      vec4 back = vec4(0.0);
      for (int i = 0; i < uWalls; i++) {
        float f = uWallColor[i].a * (uWallAt[i].y > 0.0 ? smoothstep(-0.5, 0.5, (behind - uWallAt[i].x) / uWallAt[i].y) : step(uWallAt[i].x, behind));
        color.rgb = mix(color.rgb, uWallColor[i].rgb * color.a, f);
        back = mix(back, vec4(uWallColor[i].rgb, 1.0), uWallColor[i].a);
      }
      // Auch durch Halbdurchsichtiges hindurch ist der Himmel verdeckt.
      if (uWallSky && uHazeEmpty) color += back * (1.0 - color.a);
    }
    if (uHaze > 0.0 && (depth < 1.0 || uHazeEmpty)) {
      float f = hazeAlong(from, ray, far);
      color = vec4(color.rgb * (1.0 - f) + uHazeColor * f, color.a * (1.0 - f) + f);
    }
    #if AIR > 0
      // Über leerem Hintergrund sammelt emptyBeams die Strahlen getrennt. Nur beim freigestellten Export gehören sie ins Bild.
      if (depth < 1.0 || !uHazeEmpty) {
        vec3 light = airLight(from, ray, far);
        color.rgb += light;
        color.a = 1.0 - (1.0 - color.a) * (1.0 - min(1.0, 0.5 * max(light.r, max(light.g, light.b))));
      }
    #endif
    return color;
  }

  /** Strahlen vor leerem Hintergrund (rgb) und ob hier Hintergrund ist (a). */
  vec4 emptyBeams(float depth) {
    #if AIR > 0
      if (depth >= 1.0) return vec4(airLight(uToWorld[3].xyz, normalize(mat3(uToWorld) * viewPos(vUv, 0.999999)), 1e4), 1.0);
    #endif
    return vec4(0.0);
  }`;

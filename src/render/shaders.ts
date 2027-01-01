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
  uniform float uShadowSaturation;
  /** Linien je Objekt: Zeile 0 = Look. Welche Zeile gilt, steht in tStyle. */
  uniform sampler2D tStyle, tStyles;
  uniform bool uStyled;
  float uOutline, uOutlineWidth, uSeam, uHighlight, uHighlightWidth, uContourLight;
  uniform vec3 uSunView;
  /** Helle Linien nur an Kanten, die zur Sonne zeigen, dafür auch am Umriss */
  bool uSunEdges;
  /** Eigene Linienfarben: rgb und wie stark sie gelten; Helligkeit 1 = wie berechnet */
  vec4 uInk, uShine;
  float uInkLight, uShineLight;
  void loadLines() {
    int row = uStyled ? int(texture2D(tStyle, vUv).r + 0.5) : 0;
    vec4 a = texelFetch(tStyles, ivec2(0, row), 0), b = texelFetch(tStyles, ivec2(1, row), 0), c = texelFetch(tStyles, ivec2(2, row), 0);
    uOutline = a.x; uOutlineWidth = a.y; uSeam = a.z; uContourLight = a.w;
    uHighlight = b.x; uHighlightWidth = b.y; uInkLight = b.z; uShineLight = b.w;
    uSunEdges = c.x > 0.5;
    uInk = texelFetch(tStyles, ivec2(3, row), 0);
    uShine = texelFetch(tStyles, ivec2(4, row), 0);
  }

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

  /** Bildpunkte je Block in der Tiefe von A. */
  float perBlock(vec3 A) { return uProj[1][1] * 0.5 / (max(-A.z, 0.05) * uTexel.y); }
  /** So weit darf die Suche in Blöcken reichen, damit sich die Kacheln eines großen Bildes weit genug überlappen. */
  float within(vec3 A, float blocks) { return min(blocks, uAoLimit * -A.z / uProj[1][1]); }
  /** 0, wenn in Richtung dir dicht neben der Kante etwas auf der Fläche durch A steht, etwa ein Kopf auf dem Hals. */
  float openFace(vec2 from, vec3 A, vec3 n, vec2 dir) {
    float open = 1.0, reach = within(A, 0.15) * perBlock(A);
    for (int i = 1; i <= 8; i++) {
      float part = float(i) / 8.0;
      vec2 q = from + dir * uTexel * (0.7 * float(i) + reach * part * part);
      if (q != clamp(q, 0.0, 1.0)) break;
      float d = texture2D(tDepth, q).r;
      if (d >= 1.0) break;
      vec3 to = viewPos(q, d) - A;
      if (dot(n, to) > 0.012) open = min(open, smoothstep(0.05, 0.15, length(to)));
    }
    return open;
  }
  /** Berühren sich zwei Teile, ist der Schatten dazwischen lückenhaft, und ein schmaler Streifen bliebe hell. */
  float touching(vec3 P, vec3 N) {
    float start = noise3(37).x;
    for (int i = 0; i < 4; i++) {
      vec3 at = P + N * 0.004 + uSunView * 0.014 * (float(i) + start) / 4.0;
      vec4 clip = uProj * vec4(at, 1.0);
      vec2 q = clip.xy / clip.w * 0.5 + 0.5;
      if (q != clamp(q, 0.0, 1.0)) break;
      float d = texture2D(tDepth, q).r, gap = d < 1.0 ? viewPos(q, d).z - at.z : 0.0;
      if (gap > 0.003 && gap < 0.16) return 1.0;
    }
    return 0.0;
  }
  vec2 onScreen(vec3 A) { vec4 clip = uProj * vec4(A, 1.0); return clip.xy / clip.w * 0.5 + 0.5; }
  /** Farbe des Schattens gleich neben einem solchen Streifen. a = 1, wenn dort wirklich Schatten liegt. */
  vec4 shadeBeside(vec3 P, vec3 N) {
    vec3 down = -normalize(uSunView - N * dot(N, uSunView) + 1e-5), side = cross(N, down), shade = vec3(0.0);
    // Erst von der Sonne weg, dann zu beiden Seiten. Dort muss links und rechts Schatten liegen oder die Fläche enden, sonst franst er aus.
    bool found = false;
    for (int k = 0; k < 3; k++) {
      bool dark = false, bare = false;
      for (int i = 1; i <= 4 && !dark; i++) {
        vec2 q = onScreen(P + (k == 0 ? down : k == 1 ? side : -side) * 0.008 * float(i));
        if (q != clamp(q, 0.0, 1.0)) continue;
        float d = texture2D(tDepth, q).r;
        if (d >= 1.0 || abs(dot(N, viewPos(q, d) - P)) >= 0.004 || dot(N, octDecode(texture2D(tInfo, q).xy)) < 0.95) continue;
        if (lit(texture2D(tInfo, q).z) >= 0.02) { bare = true; continue; }
        dark = true;
        if (!found) shade = texture2D(tColor, q).rgb;
        found = true;
      }
      if (k == 0 && dark) break;
      if (k > 0 && bare && !dark) return vec4(0.0);
    }
    return vec4(shade, found ? 1.0 : 0.0);
  }
  /** Fällt die Fläche hinter diesem Punkt ab? Ergibt den Abstand nach hinten, 0 = nein. */
  float dropAt(vec2 q, vec3 P, vec3 N, float eps, out float above) {
    above = 1.0;
    if (q != clamp(q, 0.0, 1.0)) return 0.0;
    float d = texture2D(tDepth, q).r;
    if (d >= 1.0) return 1e3;
    vec3 Q = viewPos(q, d);
    above = dot(octDecode(texture2D(tInfo, q).xy), P - Q);
    return dot(N, Q - P) < -eps && above > eps ? max(P.z - Q.z, 1e-4) : 0.0;
  }
  bool thinRim(float mark) { return mark > 0.8 && mark < 0.95; }
  /** Wie sehr eine Kante zwischen zwei Flächen zur Sonne zeigt. Hängt nur von den Flächen ab, deshalb ist eine Linie von Ecke zu Ecke gleich hell. */
  float facesSun(vec3 N, vec3 M) { return smoothstep(0.3, 0.55, dot(normalize(N + M), uSunView)); }
  /** Die Fläche hinter einem Umriss, von hier aus nicht zu sehen: Sie steht senkrecht auf dieser und zeigt nach außen. */
  vec3 behindEdge(vec3 P, vec3 N, vec2 away) {
    vec3 ray = viewPos(vUv + vec2(-away.y, away.x) * uTexel * 4.0, 0.5);
    float along = dot(N, ray);
    vec3 E = ray * (dot(N, P) / (abs(along) < 1e-5 ? 1e-5 : along)) - P, H = cross(E, N);
    if (dot(H, H) < 1e-12) return vec3(away, 0.0);
    H = normalize(H);
    vec4 clip = uProj * vec4(P + H * 0.01, 1.0);
    return dot((clip.xy / clip.w * 0.5 + 0.5 - vUv) / uTexel, away) < 0.0 ? -H : H;
  }
  /** Ist bei A noch die Fläche durch Q mit der Normalen M zu sehen? Im Zweifel ja: am Bildrand, und wenn etwas weiter vorn als front davor steht. */
  bool onFace(vec3 A, vec3 Q, vec3 M, float front) {
    vec2 q = onScreen(A);
    if (q != clamp(q, 0.0, 1.0)) return true;
    float d = texture2D(tDepth, q).r;
    if (d >= 1.0) return false;
    vec3 S = viewPos(q, d);
    return S.z > A.z + front || (abs(dot(M, S - Q)) < 0.006 && dot(M, octDecode(texture2D(tInfo, q).xy)) > 0.95);
  }
  /** Ist die Fläche M an der Kante zu N nur ein schmaler Rand, etwa die Dicke der zweiten Skin-Schicht? Gilt auch für Modelle aus Blockbench. */
  bool slimFace(vec3 Q, vec3 M, vec3 N) {
    if (0.04 * perBlock(Q) < 2.0) return false; // zu weit weg, um es zu sehen
    vec3 dir = normalize(M * dot(N, M) - N) * 0.04, to = Q + dir;
    // Von der Seite gesehen ist die Fläche nur wenige Pixel hoch, dann zählt ein Punkt weiter hinten.
    float px = length((onScreen(to) - onScreen(Q)) / uTexel);
    to = Q + dir * clamp(2.5 / max(px, 0.01), 1.0, 4.0);
    // An einer Ecke reicht so ein Rand zwar nach hinten, ist dafür aber quer zu schmal.
    vec3 T = normalize(cross(N, M)) * 0.012;
    float front = length(to - Q) + 0.02;
    if (!onFace(to, Q, M, front)) return true;
    // Beide Richtungen zusammen, damit ein Streifen von nur einem Skin-Pixel in der Mitte genauso zählt wie am Ende.
    int run = 0;
    for (int k = -3; k <= 3; k++) if (k != 0 && onFace(to + T * float(k), Q, M, front)) run++;
    return run < 3 && !onFace(to + T * 3.75, Q, M, front) && !onFace(to - T * 3.75, Q, M, front);
  }
  /** Ist der Umriss hier lang genug? Kurze Stummel an Ärmelecken leuchten sonst als Punkt. Misst in beide Richtungen zusammen, damit eine kurze Kante keine Lücke in der Mitte bekommt. */
  bool carriesOn(vec3 P, vec3 N, vec3 H, vec2 away, float px, float eps) {
    vec3 T = normalize(cross(N, H)) * 0.012;
    if (0.027 * perBlock(P) < 2.0) return true;
    // Die Richtung des Umrisses ist nur ungefähr bekannt, deshalb mit etwas Abstand nach innen und außen.
    vec2 pad = away * uTexel * 0.018 * perBlock(P);
    int run = 0;
    for (int i = 0; i < 2; i++) for (int k = 1; k <= 4; k++) {
      float far = k == 4 ? 2.25 : float(k);
      vec3 A = P + T * (i == 0 ? far : -far);
      vec2 q = onScreen(A) - pad;
      if (q != clamp(q, 0.0, 1.0)) return true;
      float d = texture2D(tDepth, q).r, above;
      if (d >= 1.0 || abs(dot(N, viewPos(q, d) - P)) > 0.012) continue;
      if (dropAt(q + 2.0 * pad + away * uTexel * (px + 1.5), A, N, eps, above) > 0.0 && above > 0.04) run += k == 4 ? 3 : 1;
    }
    return run >= 3;
  }
  /** Linien, wenn sie der Sonne folgen. Auf der Sonnenseite liegt die Lichtlinie ganz außen am Rand und ersetzt dort die dunkle Kontur. Sucht die ganze Linienbreite ab statt nur ihren Rand, und dreht die Suche von Teilbild zu Teilbild.
   *  So bleiben Linien auch an schmalen Stellen geschlossen und werden glatt. */
  void sunLines(vec4 info, vec3 P, vec3 N, float eps, inout float line, inout float glow, inout vec3 bright, inout vec2 outward) {
    float turn = fract(float(uSeed) * 0.6180339887) * 0.7853981634, wide = uHighlightWidth, inside = max(uOutlineWidth, wide), best = 0.0, drop = 0.0;
    int rings = int(clamp(ceil(inside / 1.5), 1.0, 4.0)), nearest = 99;
    vec2 away = vec2(0.0), beside = vec2(0.0), across = vec2(0.0), at = vUv;
    vec3 Qb = P, Mb = N;
    bool thin = thinRim(info.a);
    // Richtung zu einem dünnen Rand gleich daneben: Dort endet nur die Schicht, da leuchtet nichts.
    vec2 wall = info.a > 1.5 ? vec2(cos((info.a - 2.0) * 6.2831853), sin((info.a - 2.0) * 6.2831853)) : vec2(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853981634 + turn;
      vec2 dir = vec2(cos(a), sin(a));
      bool blocked = thin;
      for (int k = 1; k <= rings; k++) {
        float part = float(k) / float(rings), above;
        float far = dropAt(vUv + dir * uTexel * uOutlineWidth * part, P, N, eps, above);
        if (far > 0.0) { line = max(line, above > 0.06 ? uOutline : uSeam); if (above > 0.06) outward += dir; }
        vec2 q = vUv + dir * uTexel * wide * part;
        if (!blocked && thinRim(texture2D(tInfo, q).a)) { blocked = true; beside += dir; }
        if (blocked) continue;
        far = dropAt(vUv + dir * uTexel * inside * part, P, N, eps, above);
        if (far > 0.0) {
          // An Ecken gehört jeder Punkt zur nächsten Kante.
          if (k < nearest) { nearest = k; away = vec2(0.0); drop = 0.0; }
          if (k == nearest) { away += dir; drop = max(drop, far); }
          continue;
        }
        float d = texture2D(tDepth, q).r;
        if (d >= 1.0 || q != clamp(q, 0.0, 1.0)) continue;
        vec4 iq = texture2D(tInfo, q);
        vec3 Q = viewPos(q, d), M = octDecode(iq.xy);
        if (dot(N, M) >= 0.95 || dot(N, Q - P) >= eps || dot(M, P - Q) >= eps) continue;
        float hit = facesSun(N, M) * smoothstep(0.0, 0.3, lit(info.z));
        across += dir * hit;
        if (hit > best) { best = hit; Qb = Q; Mb = M; at = q; }
        if (hit > 0.0) bright = max(bright, texture2D(tColor, q).rgb);
      }
    }
    // Was von der Sonne weg zeigt, bekommt kein Licht, auch nicht an seinen Rändern.
    if (thin || dot(N, uSunView) < 0.02) return;
    if (best > 0.01 && dot(across, across) > 1e-4 && !slimFace(Qb, Mb, N) && !slimFace(P, N, Mb)) {
      // Gerade von der Kante weg. Schräg gesucht, träfe es den Ärmel daneben, und die Linie würde fleckig.
      vec2 back = (onScreen(Qb + normalize(Mb * dot(N, Mb) - N) * 0.02) - onScreen(Qb)) / uTexel;
      glow = max(glow, best * openFace(at, Qb, Mb, normalize(dot(back, back) > 0.25 ? back : across)));
    }
    // Umriss. Böden bleiben außen vor, sonst leuchtet der Horizont.
    if (info.a < 0.75 || dot(away, away) < 0.05) return;
    if (dot(normalize(away), wall) > 0.6) return;
    // An der Ecke daneben zählt nur die andere Kante. Stößt die Fläche selbst an so einen Rand, gehört er zu ihrem Umriss.
    if (dot(wall, wall) > 0.5) away -= wall * max(dot(away, wall), 0.0);
    else away += beside;
    if (dot(away, away) < 0.05) return;
    float shade = smoothstep(0.015, 0.03, drop) * smoothstep(0.0, 0.3, lit(info.z)), rim = 0.0;
    away = normalize(away);
    // Acht Richtungen schätzen den Umriss nur grob, und eine schiefe Schätzung ließe die Schattenseite flimmern. Ein feiner Kreis misst nach.
    if (shade > 0.01 && dot(wall, wall) < 0.5 && dot(beside, beside) < 0.05) {
      vec2 sum = vec2(0.0);
      int hits = 0;
      for (int i = 0; i < 24; i++) {
        float a = float(i) * 0.2617993878 + turn, above;
        vec2 dir = vec2(cos(a), sin(a));
        if (dropAt(vUv + dir * uTexel * (inside + 2.0), P, N, eps, above) > 0.0) { sum += dir; hits++; }
      }
      // Mehr als ein Halbkreis heißt Ecke.
      if (hits > 0 && hits <= 12 && dot(sum, sum) > 0.5) away = normalize(sum);
    }
    // Genau auf einer Ecke zeigt away schräg zwischen beide Kanten. Dann zählt die hellere von ihnen, sonst bliebe dort eine dunkle Naht.
    for (int i = 0; i < 3 && shade > 0.01; i++) {
      vec2 to = i == 0 ? away : vec2(away.x - away.y, away.x + away.y) * 0.70710678;
      if (i == 2) to = vec2(to.y, -to.x);
      float above;
      if (i > 0 && dropAt(vUv + to * uTexel * (inside + 0.5), P, N, eps, above) <= 0.0) continue;
      vec3 H = behindEdge(P, N, to);
      float lightened = max(facesSun(N, H), smoothstep(0.3, 0.55, dot(H, uSunView)));
      if (i > 0 && lightened <= rim) continue;
      if (!carriesOn(P, N, H, to, inside, eps)) continue;
      rim = lightened;
      if (i == 0) break; // gerade Kante, keine Ecke
    }
    rim *= shade;
    glow = max(glow, rim);
    line *= 1.0 - smoothstep(0.0, 0.35, rim) * min(1.0, uHighlight * 2.0);
  }

  vec3 lines(vec4 color, float depth) {
    vec4 info = texture2D(tInfo, vUv);
    if (info.a < 0.4) return color.rgb;
    loadLines();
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

    if (uSunEdges) {
      float leak = lit(info.z) > 0.02 && dot(N, uSunView) > 0.05 ? touching(P, N) : 0.0;
      if (leak > 0.0) {
        vec4 shade = shadeBeside(P, N);
        // Der Streifen gilt dann ganz als Schatten, sonst säße dort noch ein Lichtpunkt.
        if (shade.a > 0.5) { color.rgb = shade.rgb; info.z = 0.0; }
      }
      bright = color.rgb;
      sunLines(info, P, N, eps, line, glow, bright, outward);
    }
    else for (int i = 0; i < 8; i++) {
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
          glow = max(glow, mix(0.2, 1.0, max(lit(info.z), lit(iq.z))));
          bright = max(bright, texture2D(tColor, q).rgb);
        }
      }
    }
    vec3 c = color.rgb;
    // Mit der Sonne ist die Linie farbiger und näher an der Fläche, sonst wirkt sie wie ein weißer Aufkleberrand.
    vec3 shine = pow(max(bright, 0.0), vec3(0.6)) * 1.2;
    if (uSunEdges) shine = mix(bright * 1.5, shine, 0.6);
    shine *= uShineLight;
    c = mix(c, uShineLight < 1.0 || uShine.a > 0.0 ? mix(shine, uShine.rgb * uShineLight, uShine.a) : max(c, shine), glow * uHighlight);
    // Überbelichtete Farben würden die Kontur sonst mit überstrahlen.
    vec3 base = max(c, 0.0) / (uSunEdges ? max(1.0, max(c.r, max(c.g, c.b))) : 1.0);
    vec3 ink = mix(pow(base, vec3(1.0 + uShadowSaturation)) * 0.22, uInk.rgb, uInk.a) * uInkLight;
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

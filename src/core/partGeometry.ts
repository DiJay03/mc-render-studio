import { BufferAttribute, BufferGeometry } from 'three';
import type { FaceArt } from './face';
import type { Vec3 } from './nodes';
import { LINEAR } from './pixels';
import { FACES, faceCells, PART_DEFS, partBox, pixelAt, type Face, type OverlayMode, type Part, type SkinPixels } from './skin';

const isFront = (f: Face) => f.axis === 2 && f.dir > 0;

/** Baut ein Körperteil mit einem Rechteck pro Skin-Pixel und der Farbe an den Ecken.
 *  Ohne Textur gibt es weder Weichzeichnen noch Farbränder, egal wie groß gerendert wird.
 *  Mit `shell` entsteht stattdessen eine Rüstungshülle, die so viele Pixel absteht.
 *  Materialgruppe 0 = deckend, 1 = halbtransparent (z. B. Brillengläser). */
export function buildPart(part: Part, slim: boolean, overlay: OverlayMode, skin: SkinPixels, glow: SkinPixels | null = null, face: FaceArt | null = null, shell: number | null = null): BufferGeometry {
  const k = skin.size / 64;
  const def = PART_DEFS[part];
  const box = partBox(part, slim);
  const max = box.min.map((m, i) => m + box.size[i]) as Vec3;
  const cells = box.size.map((s) => s * k) as Vec3;
  const layers = [0, 1].map(() => ({ pos: [] as number[], nor: [] as number[], col: [] as number[], glow: [] as number[], rim: [] as number[] }));

  const quad = (corners: Vec3[], axis: number, dir: number, rgba: number[], layer: number, shine: number[], rim = 0, walls: readonly [number, number] = [0, 0]) => {
    const [a, b, , d] = corners;
    const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
    const cross = (b[i] - a[i]) * (d[j] - a[j]) - (b[j] - a[j]) * (d[i] - a[i]);
    const order = cross * dir > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const normal = [0, 0, 0];
    normal[axis] = dir;
    for (const n of order) {
      layers[layer].pos.push(...corners[n].map((p) => p / 16));
      layers[layer].nor.push(...normal);
      layers[layer].col.push(...rgba);
      // Je Richtung: 4 × Maske der Wände (1 = Anfang, 2 = Ende) plus Lage im Rechteck von 0 bis 1.
      layers[layer].rim.push(rim, walls[0] && walls[0] * 4 + (n === 1 || n === 2 ? 1 : 0), walls[1] && walls[1] * 4 + (n > 1 ? 1 : 0));
      if (glow) layers[layer].glow.push(...shine);
    }
  };
  /** Rechteck senkrecht zu `axis` auf Höhe `at`, aufgespannt über die Achsen t und u. */
  const rect = (axis: number, at: number, t: number, t0: number, t1: number, u: number, u0: number, u1: number): Vec3[] =>
    [[t0, u0], [t1, u0], [t1, u1], [t0, u1]].map(([tv, uv]) => { const p: Vec3 = [0, 0, 0]; p[axis] = at; p[t] = tv; p[u] = uv; return p; });

  const read = (f: Face, c: Vec3, uv: readonly [number, number]) => {
    const [x, y] = pixelAt(f, c, cells, [uv[0] * k, uv[1] * k]);
    const i = (y * skin.size + x) * 4;
    return skin.data.subarray(i, i + 4);
  };
  /** Farbe im Leucht-Skin, schwarz = leuchtet nicht. Er darf eine andere Auflösung haben. */
  const shineOf = (f: Face, c: Vec3, uv: readonly [number, number]) => {
    if (!glow) return [0, 0, 0];
    const [x, y] = pixelAt(f, c, cells, [uv[0] * k, uv[1] * k]).map((n) => Math.floor((n * glow.size) / skin.size));
    const p = glow.data.subarray((y * glow.size + x) * 4);
    return [0, 1, 2].map((i) => (LINEAR[p[i]] * p[3]) / 255);
  };
  const color = (p: Uint8ClampedArray) => [LINEAR[p[0]], LINEAR[p[1]], LINEAR[p[2]]];

  const addLayer = (uv: readonly [number, number], grow: number, mode: 'base' | '3d' | 'flat') => {
    const line = (axis: number, n: number) => box.min[axis] - grow + (n / cells[axis]) * (box.size[axis] + 2 * grow);
    // 0 = leer, 1 = halbtransparent, 2 = deckend. Die Grundschicht ist wie im Spiel immer deckend.
    const solidity = (f: Face, c: Vec3) => { if (face && mode !== 'base' && isFront(f) && face.hidden[(7 - Math.floor(c[1] / k)) * 8 + Math.floor(c[0] / k)] && read(f, c, uv)[3] > 250) return 0; const a = read(f, c, uv)[3]; return mode === 'base' || a > 250 ? 2 : a > 12 ? 1 : 0; };

    for (const f of FACES) if (!face || mode !== 'base' || !isFront(f)) for (const c of faceCells(f, cells)) {
      const own = solidity(f, c);
      if (!own) continue;
      const px = read(f, c, uv);
      const rgba = [...color(px), own === 2 ? 1 : px[3] / 255];
      const layer = own === 2 ? 0 : 1, shine = shineOf(f, c, uv);
      const [t, u] = [0, 1, 2].filter((i) => i !== f.axis);
      const outer = f.dir > 0 ? max[f.axis] + grow : box.min[f.axis] - grow;
      const inner = f.dir > 0 ? max[f.axis] : box.min[f.axis];
      const top = rect(f.axis, outer, t, line(t, c[t]), line(t, c[t] + 1), u, line(u, c[u]), line(u, c[u] + 1));
      if (mode !== '3d') quad(top, f.axis, f.dir, rgba, layer, shine);
      if (mode === 'flat') quad(top, f.axis, -f.dir, rgba, layer, shine);
      if (mode !== '3d') continue;

      // Seitenwände zu leeren Nachbarn geben dem Pixel Dicke. An Quaderkanten liegt der Nachbar auf der nächsten Seite.
      const neighbour = (axis: number, dir: number) => {
        const n = [...c] as Vec3;
        n[axis] += dir;
        return n[axis] >= 0 && n[axis] < cells[axis] ? solidity(f, n) : solidity({ axis, dir } as Face, c);
      };
      const wall = (axis: number, dir: number) => { const other = neighbour(axis, dir); return !(other === 2 || (other === 1 && own === 1)); };
      const walls = [t, u].map((axis) => +wall(axis, -1) + 2 * +wall(axis, 1)) as [number, number];
      quad(top, f.axis, f.dir, rgba, layer, shine, 0, walls);
      for (const [along, across] of [[t, u], [u, t]]) for (const dir of [-1, 1]) {
        if (!wall(along, dir)) continue;
        const edge = line(along, c[along] + (dir > 0 ? 1 : 0));
        let from = line(across, c[across]), to = line(across, c[across] + 1);
        // An Ecken würden zwei Wände dieselbe Fläche belegen und flimmern: Nur eine Seite füllt die Ecke.
        if (f.axis > across) {
          if (c[across] === 0 && neighbour(across, -1)) from = box.min[across];
          if (c[across] === cells[across] - 1 && neighbour(across, 1)) to = max[across];
        }
        quad(rect(along, edge, f.axis, inner, outer, across, from, to), along, dir, rgba, layer, shine, 1);
        if (dir > 0 ? c[along] === cells[along] - 1 : c[along] === 0) {
          const base = dir > 0 ? max[along] : box.min[along];
          quad(rect(f.axis, inner, along, base, edge, across, from, to), f.axis, -f.dir, rgba, layer, shine, 1);
        }
      }
    }
  };
  // Rüstung ist nur eine Hülle mit Löchern; man sieht durch sie von innen auf die andere Seite.
  if (shell !== null) {
    addLayer(def.uv, shell, 'flat');
    if (part === 'head') addLayer(def.overlayUv, shell + 0.5, 'flat');
  } else addLayer(def.uv, 0, 'base');
  if (face) {
    // Bewegliches Gesicht: gleiche Fläche, nur feiner geteilt. So liegt nichts übereinander und nichts flimmert.
    const front: Face = { axis: 2, dir: 1 }, X = (x: number) => box.min[0] + x, Y = (y: number) => max[1] - y, z = max[2];
    for (let j = 1; j < face.ys.length; j++) for (let i = 1; i < face.xs.length; i++) {
      const [x0, x1, y0, y1] = [face.xs[i - 1], face.xs[i], face.ys[j - 1], face.ys[j]], { color: c, from } = face.at((x0 + x1) / 2, (y0 + y1) / 2);
      const cell = from && ([Math.floor(from[0] * k), cells[1] - 1 - Math.floor(from[1] * k), cells[2] - 1] as Vec3);
      const shine = cell ? shineOf(front, cell, def.uv).map((v, n) => Math.max(v, overlay === 'off' ? 0 : face.hidden[Math.floor(from[1]) * 8 + Math.floor(from[0])] ? shineOf(front, cell, def.overlayUv)[n] : 0)) : [0, 0, 0];
      quad(rect(2, z, 0, X(x0), X(x1), 1, Y(y1), Y(y0)), 2, 1, [...c.map((v) => LINEAR[Math.round(v)]), 1], 0, shine);
    }
    for (const r of overlay === 'off' ? [] : face.raised) {
      const front = z + def.inflate + 0.05, rgba = [...r.color.map((v) => LINEAR[Math.round(v)]), 1], [a, b, lo, hi] = [X(r.x0), X(r.x1), Y(r.y1), Y(r.y0)];
      quad(rect(2, front, 0, a, b, 1, lo, hi), 2, 1, rgba, 0, [0, 0, 0], 0, [3, 3]);
      for (const [at, dir] of [[a, -1], [b, 1]]) quad(rect(0, at, 1, lo, hi, 2, z, front), 0, dir, rgba, 0, [0, 0, 0], 1);
      for (const [at, dir] of [[lo, -1], [hi, 1]]) quad(rect(1, at, 0, a, b, 2, z, front), 1, dir, rgba, 0, [0, 0, 0], 1);
    }
  }
  if (overlay !== 'off' && shell === null) addLayer(def.overlayUv, def.inflate, overlay);

  const geometry = new BufferGeometry();
  const join = (key: 'pos' | 'nor' | 'col' | 'glow' | 'rim') => {
    const out = new Float32Array(layers[0][key].length + layers[1][key].length);
    out.set(layers[0][key]);
    out.set(layers[1][key], layers[0][key].length);
    return out;
  };
  geometry.setAttribute('position', new BufferAttribute(join('pos'), 3));
  geometry.setAttribute('normal', new BufferAttribute(join('nor'), 3));
  geometry.setAttribute('color', new BufferAttribute(join('col'), 4));
  // Dünne Ränder der zweiten Schicht: An ihnen gibt es keine Lichtkanten, y und z sagen den Flächen daneben, wo sie liegen.
  geometry.setAttribute('rim', new BufferAttribute(join('rim'), 3));
  if (glow) geometry.setAttribute('glow', new BufferAttribute(join('glow'), 3));
  const solid = layers[0].pos.length / 3, glass = layers[1].pos.length / 3;
  geometry.addGroup(0, solid, 0);
  if (glass) geometry.addGroup(solid, glass, 1);
  return geometry;
}

/** Schlichter Quader für den Auswahlrahmen, in Höhe `cut` geteilt, damit er dort knicken kann. Ecken in Pixeln. */
export function buildFrame(min: Vec3, max: Vec3, cut?: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], stops = cut === undefined ? [min[1], max[1]] : [min[1], cut, max[1]];
  for (let s = 1; s < stops.length; s++) {
    const lo: Vec3 = [min[0], stops[s - 1], min[2]], hi: Vec3 = [max[0], stops[s], max[2]];
    for (const { axis, dir } of FACES) {
      if (axis === 1 && (dir > 0 ? s < stops.length - 1 : s > 1)) continue;
      const [t, u] = [(axis + 1) % 3, (axis + 2) % 3];
      const c = [[lo[t], lo[u]], [hi[t], lo[u]], [hi[t], hi[u]], [lo[t], hi[u]]].map(([a, b]) => { const p: Vec3 = [0, 0, 0]; p[axis] = dir > 0 ? hi[axis] : lo[axis]; p[t] = a; p[u] = b; return p; });
      const n = [0, 0, 0];
      n[axis] = dir;
      for (const k of dir > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...c[k].map((v) => v / 16)); nor.push(...n); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.addGroup(0, pos.length / 3, 0);
  return g;
}

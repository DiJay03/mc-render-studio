import { Euler, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { hash, smooth } from './noise';
import { LINEAR, mix, rgb, type PixelImage } from './pixels';
import { spriteGeometry, type Dot } from './billboards';
import { Quads } from './quads';
import { spriteFrames, type Sprite } from './sprites';
import type { PropValue, Vec3 } from './nodes';

type Props = Record<string, PropValue>;
type Color = [number, number, number, number];
/** Wie sich die Teilchen verteilen. */
type Motion = 'plume' | 'flames' | 'rise' | 'around' | 'burst' | 'box' | 'helix' | 'ball' | 'stand' | 'ground';

interface Effect {
  label: string;
  /** Strahlt selbst, statt von den Lampen der Szene beleuchtet zu werden. */
  bright?: boolean;
  /** Diese Art gibt es auch als Körper aus kleinen Würfeln. */
  solid?: boolean;
  sprite: Sprite; motion: Motion;
  /** Jedes Teilchen zufällig drehen */
  spin?: boolean;
  /** Passende Partikelbilder in Texturepacks, das erste vorhandene gilt. */
  pack?: string;
  /** Passende Einstellungen, sobald diese Art gewählt wird. */
  props: { color: string; color2: string; count: number; size: number; spread: number; height: number; glow: number; light: number; opacity: number };
}
const look = (color: string, color2: string, count: number, size: number, spread: number, height: number, more: { glow?: number; light?: number; opacity?: number } = {}): Effect['props'] => ({ color, color2, count, size, spread, height, glow: 0, light: 0, opacity: 100, ...more });
export const EFFECTS = {
  smoke: { label: 'Rauch', solid: true, sprite: 'smoke', motion: 'plume', pack: 'big_smoke,generic', props: look('#6d7480', '#d7dce4', 60, 1.2, 1, 3) },
  fire: { label: 'Feuer', bright: true, solid: true, sprite: 'flame', motion: 'flames', pack: 'flame', props: look('#ffd24a', '#ee4a0c', 14, 1, 0.5, 1.4, { glow: 0.6, light: 8 }) },
  soulfire: { label: 'Seelenfeuer', bright: true, sprite: 'flame', motion: 'flames', pack: 'soul_fire_flame', props: look('#7ff5ff', '#1a7fd8', 14, 1, 0.5, 1.4, { glow: 0.7, light: 7 }) },
  bubbles: { label: 'Blasen', bright: true, solid: true, sprite: 'bubble', motion: 'rise', pack: 'bubble', props: look('#4fb4f2', '#e8fbff', 24, 0.6, 2, 3, { glow: 0.1 }) },
  sparks: { label: 'Funken', bright: true, solid: true, sprite: 'spark', motion: 'burst', pack: 'spark,lava', props: look('#fff0a8', '#ff7a1a', 60, 0.6, 1.3, 1.6, { glow: 1.5 }) },
  embers: { label: 'Glut', bright: true, sprite: 'ember', motion: 'plume', pack: 'lava,flame', props: look('#ff9a2e', '#d8350c', 60, 0.6, 2, 4, { glow: 1.4 }) },
  debris: { label: 'Brocken', solid: true, sprite: 'chunk', motion: 'burst', spin: true, props: look('#8a5f3f', '#74ad43', 40, 0.7, 1.2, 1.2) },
  twinkle: { label: 'Funkeln', bright: true, solid: true, sprite: 'star', motion: 'around', pack: 'glint,glitter,spark', props: look('#ffffff', '#7fe9ff', 18, 0.6, 1.4, 2.2, { glow: 0.8 }) },
  streaks: { label: 'Bewegungsstreifen', bright: true, solid: true, sprite: 'square', motion: 'box', props: look('#ffffff', '#8fd0ff', 16, 1, 0.7, 1.9, { glow: 0.2, opacity: 70 }) },
  explosion: { label: 'Explosion', bright: true, sprite: 'boom', motion: 'ball', pack: 'explosion', props: look('#ffe9a8', '#6d6a70', 40, 1.2, 1.6, 2.6, { glow: 0.5, light: 12 }) },
  cloud: { label: 'Staubwolke', sprite: 'cloud', motion: 'ground', pack: 'generic', props: look('#f2f0ea', '#b9b4aa', 40, 0.9, 1.4, 0.5) },
  steam: { label: 'Dampf', sprite: 'cloud', motion: 'plume', pack: 'generic', props: look('#ffffff', '#dfe8f2', 40, 0.9, 0.7, 2.5, { opacity: 55 }) },
  hearts: { label: 'Herzen', bright: true, sprite: 'heart', motion: 'around', pack: 'heart', props: look('#f2323c', '#8f1020', 10, 0.7, 0.9, 2.4) },
  brokenhearts: { label: 'Gebrochene Herzen', bright: true, sprite: 'broken', motion: 'around', pack: 'damage', props: look('#a3202a', '#3a0a10', 10, 0.7, 0.9, 2.2) },
  notes: { label: 'Noten', bright: true, sprite: 'note', motion: 'rise', pack: 'note', props: look('#55d84a', '#55d84a', 10, 0.7, 0.8, 2.4) },
  happy: { label: 'Grüne Sterne (Dorfbewohner)', bright: true, sprite: 'star', motion: 'around', pack: 'glint', props: look('#3fd84a', '#b8ff9a', 20, 0.6, 1, 2.1, { glow: 0.4 }) },
  crit: { label: 'Kritischer Treffer', bright: true, sprite: 'crit', motion: 'burst', pack: 'critical_hit', props: look('#f4d29a', '#8a6a3a', 26, 0.6, 1.1, 1.4, { glow: 0.2 }) },
  enchanthit: { label: 'Verzauberter Treffer', bright: true, sprite: 'crit', motion: 'burst', pack: 'enchanted_hit', props: look('#4fe0e8', '#1a5fb0', 26, 0.6, 1.1, 1.4, { glow: 0.6 }) },
  sweep: { label: 'Schwerthieb', bright: true, sprite: 'sweep', motion: 'around', pack: 'sweep', props: look('#e8f0f6', '#9fb2c4', 2, 1.6, 0.6, 1.6, { glow: 0.2, opacity: 90 }) },
  magic: { label: 'Zauberspirale', bright: true, sprite: 'spiral', motion: 'helix', pack: 'effect,spell', props: look('#b45cff', '#5fd8ff', 40, 0.5, 0.9, 2.3, { glow: 0.6 }) },
  glyphs: { label: 'Verzauberungszeichen', bright: true, sprite: 'glyph', motion: 'ball', pack: 'sga_a,sga_b,sga_c,sga_d,sga_e,sga_f,sga_g,sga_h', props: look('#d9d0ff', '#8f7ae8', 40, 0.45, 1.6, 2.4, { glow: 0.7 }) },
  portal: { label: 'Portal / Enderman', bright: true, sprite: 'portal', motion: 'around', pack: 'generic', props: look('#c04cff', '#5a14b0', 70, 0.5, 1, 2.4, { glow: 0.7 }) },
  totem: { label: 'Totem', bright: true, sprite: 'chunk', motion: 'burst', pack: 'glitter,generic', props: look('#ffe14a', '#4fd84a', 90, 0.45, 1.8, 3, { glow: 0.8 }) },
  redstone: { label: 'Redstone-Staub', bright: true, sprite: 'dust', motion: 'box', pack: 'redstone,generic', props: look('#ff2a1a', '#7a0a06', 40, 0.6, 0.8, 1, { glow: 0.5 }) },
  souls: { label: 'Seelen', bright: true, sprite: 'soul', motion: 'rise', pack: 'soul', props: look('#7ff0e8', '#1a4a50', 12, 0.8, 1.2, 2.6, { glow: 0.5, opacity: 85 }) },
  skulls: { label: 'Totenköpfe', bright: true, sprite: 'skull', motion: 'rise', pack: 'skull', props: look('#e8e4d8', '#2a2430', 8, 0.8, 1, 2.4) },
  slime: { label: 'Schleim', sprite: 'slime', motion: 'burst', pack: 'sulfur_cube_goo', props: look('#6fd84a', '#2f8f2a', 30, 0.7, 1.1, 1) },
  splash: { label: 'Wasserspritzer', sprite: 'splash', motion: 'burst', pack: 'splash', props: look('#4f9fe8', '#d8f0ff', 50, 0.6, 1.2, 1.3) },
  drips: { label: 'Tropfen', sprite: 'drip', motion: 'box', pack: 'drip_fall,water_drip_fall', props: look('#3f8fe0', '#cfe8ff', 24, 0.5, 1.5, 3) },
  rain: { label: 'Regen', bright: true, sprite: 'drop', motion: 'box', props: look('#8fb8e8', '#d8ecff', 500, 0.7, 7, 7, { opacity: 65 }) },
  snow: { label: 'Schneefall', bright: true, sprite: 'flake', motion: 'box', pack: 'freezing,generic', props: look('#e8f4ff', '#ffffff', 350, 0.5, 7, 6) },
  leaves: { label: 'Fallende Blätter', sprite: 'leaf', motion: 'box', spin: true, pack: 'leaf', props: look('#5f9a34', '#a8c84a', 40, 0.8, 4, 4) },
  autumn: { label: 'Herbstlaub', sprite: 'leaf', motion: 'box', spin: true, pack: 'orange_poplar,leaf', props: look('#d8702a', '#e8b03a', 50, 0.8, 4, 4) },
  petals: { label: 'Kirschblüten', sprite: 'petal', motion: 'box', spin: true, pack: 'cherry', props: look('#f6b4d2', '#ffe0ee', 70, 0.7, 4, 4) },
  feathers: { label: 'Federn', sprite: 'feather', motion: 'box', spin: true, props: look('#f4f4f0', '#c8ccd4', 16, 0.7, 1.4, 2) },
  spores: { label: 'Sporen', bright: true, sprite: 'dust', motion: 'box', pack: 'spore,small_spore,generic', props: look('#5fe0c8', '#2a8f8a', 90, 0.35, 4, 3.5, { glow: 0.5 }) },
  ash: { label: 'Asche', sprite: 'dust', motion: 'box', pack: 'generic', props: look('#8a8a90', '#3a3a40', 160, 0.3, 5, 5) },
  fireflies: { label: 'Glühwürmchen', bright: true, sprite: 'firefly', motion: 'box', pack: 'firefly', props: look('#d8ff5a', '#8fd82a', 30, 0.6, 4, 2.6, { glow: 2 }) },
  sculk: { label: 'Sculk', bright: true, sprite: 'soul', motion: 'rise', pack: 'sculk_soul,sculk_charge', props: look('#1fc8d8', '#07343c', 16, 0.8, 1.2, 2, { glow: 0.6 }) },
  confetti: { label: 'Konfetti', sprite: 'confetti', motion: 'box', spin: true, props: look('#ff4a6a', '#4ad8ff', 160, 0.5, 3, 4) },
  fireworks: { label: 'Feuerwerk', bright: true, sprite: 'spark', motion: 'ball', pack: 'spark', props: look('#ffd84a', '#ff4a8a', 140, 0.7, 2.6, 5, { glow: 1.6, light: 10 }) },
  coins: { label: 'Münzen', bright: true, sprite: 'coin', motion: 'burst', props: look('#ffd23a', '#c8861a', 22, 0.6, 1.2, 1.6) },
  gems: { label: 'Edelsteine', bright: true, sprite: 'gem', motion: 'burst', props: look('#3fd8c8', '#1a7a8a', 24, 0.7, 1.2, 1.5, { glow: 0.3 }) },
  xp: { label: 'Erfahrungskugeln', bright: true, sprite: 'eye', motion: 'ground', props: look('#a8f03a', '#f4ff8a', 24, 0.7, 1.5, 0.9, { glow: 0.8 }) },
  webs: { label: 'Spinnweben', sprite: 'cobweb', motion: 'ground', props: look('#e4e8ec', '#a8b0b8', 10, 0.9, 1.4, 1.2, { opacity: 80 }) },
  lightning: { label: 'Blitz', bright: true, sprite: 'bolt', motion: 'stand', props: look('#a8c8ff', '#ffffff', 1, 1, 1, 8, { glow: 1.6, light: 60 }) },
  shockwave: { label: 'Druckwelle', bright: true, sprite: 'ring', motion: 'around', pack: 'shriek,sonic_boom', props: look('#5fe8f0', '#1a7f9a', 5, 1, 0.1, 2.6, { glow: 0.8, opacity: 80 }) },
  flash: { label: 'Lichtblitze', bright: true, sprite: 'flash', motion: 'ball', pack: 'flash', props: look('#fff2b0', '#ffffff', 5, 0.9, 1, 2, { glow: 1.2, light: 10 }) },
} satisfies Record<string, Effect>;
export type EffectKind = keyof typeof EFFECTS;
export const effectOf = (kind: unknown): Effect => EFFECTS[kind as EffectKind];
export const isSolid = (p: Props) => p.style === '3d' && !!effectOf(p.kind).solid || p.kind === 'streaks';

const linear = (c: number[], a = 1): Color => [LINEAR[c[0]], LINEAR[c[1]], LINEAR[c[2]], a];
/** Vier Töne von `a` nach `b`: wenige Stufen wirken gemalt, ein glatter Verlauf nicht. */
const ramp = (a: string, b: string, alpha = 1) => [0, 0.35, 0.7, 1].map((t) => linear(mix(rgb(a), rgb(b), t), alpha));

const MAX_VOXELS = 400_000;
/** Würfelraster über dem Feld von -r bis r und 0 bis h. Sehr feine Würfel werden bei großen Feldern gröber. */
function grid(r: number, h: number, size: number) {
  let v = size / 16;
  const n = () => [Math.ceil(r / v) * 2, Math.ceil(h / v), Math.ceil(r / v) * 2];
  while (n()[0] * n()[1] * n()[2] > MAX_VOXELS) v *= 1.15;
  const [nx, ny, nz] = n(), cells = new Uint8Array(nx * ny * nz);
  const inside = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz;
  return {
    v, nx, ny, nz,
    /** Ruft `fn` für alle Würfel in einem Bereich auf; `x`,`y`,`z` sind Blöcke ab dem Ursprung. Ergebnis 1–4 = Farbton, 0 = leer lassen. */
    paint(min: Vec3, max: Vec3, fn: (x: number, y: number, z: number, i: number, j: number, k: number) => number) {
      const lo = [min[0] / v + nx / 2, min[1] / v, min[2] / v + nz / 2].map((a) => Math.max(0, Math.floor(a))), hi = [max[0] / v + nx / 2, max[1] / v, max[2] / v + nz / 2];
      for (let j = lo[1]; j < Math.min(ny, hi[1]); j++) for (let k = lo[2]; k < Math.min(nz, hi[2]); k++) for (let i = lo[0]; i < Math.min(nx, hi[0]); i++) {
        const c = fn((i + 0.5 - nx / 2) * v, (j + 0.5) * v, (k + 0.5 - nz / 2) * v, i, j, k);
        if (c) cells[(j * nz + k) * nx + i] = c;
      }
    },
    /** Nur die Seiten, die an leere Stellen grenzen. */
    mesh(q: Quads, colors: Color[]) {
      for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
        const c = cells[(j * nz + k) * nx + i];
        if (!c) continue;
        const min: Vec3 = [(i - nx / 2) * v, j * v, (k - nz / 2) * v], max: Vec3 = [min[0] + v, min[1] + v, min[2] + v];
        for (let axis = 0; axis < 3; axis++) for (const dir of [1, -1] as const) {
          const n = [i, j, k];
          n[axis] += dir;
          if (!inside(n[0], n[1], n[2]) || !cells[(n[1] * nz + n[2]) * nx + n[0]]) q.face(min, max, axis, dir, colors[c - 1]);
        }
      }
    },
  };
}
const clampTone = (t: number) => Math.min(4, Math.max(1, 1 + Math.floor(t * 4)));

function smoke(p: Props, q: Quads) {
  const [r, h, n, seed] = [p.spread, p.height, p.count, p.seed] as number[];
  const g = grid(r * 1.25, h, p.size as number);
  // Schmaler Fuß, am breitesten bei zwei Dritteln, oben rund.
  const wide = (t: number) => (t < 0.65 ? 0.12 + 1.35 * t : Math.sqrt(Math.max(0, 1 - ((t - 0.65) / 0.42) ** 2)));
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0.5, rnd = (k: number) => hash(i, k, seed + 90);
    // Unten schmal, oben breit und bauschig.
    const size = Math.max(g.v * 1.3, Math.min(h / 2, r * (0.17 + 0.27 * t) * (0.65 + 0.7 * rnd(1)))), out = Math.max(0, r * wide(t) - size * 0.5);
    const a = rnd(2) * Math.PI * 2, d = Math.sqrt(0.25 + 0.75 * rnd(3)) * out, own = (rnd(5) - 0.5) * 0.3, c: Vec3 = [Math.cos(a) * d, size * 0.7 + t * Math.max(0, h - size * 1.8), Math.sin(a) * d];
    g.paint(c.map((x) => x - size) as Vec3, c.map((x) => x + size) as Vec3, (x, y, z, vi, vj, vk) => {
      const far = Math.hypot(x - c[0], (y - c[1]) * 1.1, z - c[2]) / size;
      if (far + (hash(vi >> 1, vj >> 1, vk >> 1) - 0.5) * 0.3 > 1) return 0;
      return clampTone(t * 0.35 + ((y - c[1]) / size) * 0.38 + 0.18 + own + (smooth(vi / 2.5, vj / 2.5 + vk * 1.7, seed) - 0.3) * 0.5);
    });
  }
  // Abgerissene Fetzen am Rand.
  for (let i = 0; i < n * 1.5; i++) {
    const rnd = (k: number) => hash(i, k, seed + 91), t = 0.25 + rnd(1) * 0.75, a = rnd(2) * Math.PI * 2, d = r * (wide(t) + 0.12 + 0.12 * rnd(5)), snap = (u: number) => Math.round(u / g.v) * g.v, s = g.v * (rnd(3) < 0.7 ? 0.5 : 1.5);
    const [x, y, z] = [snap(Math.cos(a) * d), snap(t * h * 0.95), snap(Math.sin(a) * d)];
    g.paint([x + g.v * 0.1, y + g.v * 0.1, z + g.v * 0.1], [x + s, y + s, z + s], () => clampTone(t * 0.7 + rnd(4) * 0.3));
  }
  g.mesh(q, ramp(p.color as string, p.color2 as string, (p.opacity as number) / 100));
}

function fire(p: Props, q: Quads) {
  const [r, h, n, seed] = [p.spread, p.height, p.count, p.seed] as number[];
  const g = grid(r * 1.3, h * 1.25, p.size as number);
  for (let i = 0; i < n; i++) {
    const rnd = (k: number) => hash(i, k, seed + 60), a = i * 2.4 + rnd(1), d = i === 0 ? 0 : r * 0.62 * Math.sqrt(i / n);
    const tall = h * (i === 0 ? 1 : (1 - (d / r) * 0.55) * (0.6 + 0.4 * rnd(2))), wide = Math.max(g.v * 0.8, r * (0.36 + 0.16 * rnd(3)));
    const c = [Math.cos(a) * d, Math.sin(a) * d], sway = rnd(4) * 6;
    g.paint([c[0] - wide * 1.5, 0, c[1] - wide * 1.5], [c[0] + wide * 1.5, tall, c[1] + wide * 1.5], (x, y, z, vi, vj, vk) => {
      const u = y / tall, lean = Math.sin(u * 4 + sway) * wide * 0.4 * u;
      // Bauchig über dem Boden, nach oben spitz.
      const reach = wide * (u < 0.22 ? 0.8 + u : Math.pow(Math.max(0, 1 - (u - 0.22) / 0.78), 0.75) * 1.02);
      if (Math.max(Math.abs(x - c[0] - lean), Math.abs(z - c[1])) * 0.5 + Math.hypot(x - c[0] - lean, z - c[1]) * 0.5 > reach) return 0;
      return clampTone(u * 0.95 + (hash(vi >> 1, vj >> 1, vk >> 1) - 0.5) * 0.3);
    });
  }
  // Einzelne Glut löst sich nach oben.
  for (let i = 0; i < n; i++) {
    const rnd = (k: number) => hash(i, k, seed + 61), x = (rnd(1) - 0.5) * r * 1.4, z = (rnd(2) - 0.5) * r * 1.4, y = h * (0.7 + rnd(3) * 0.5);
    g.paint([x, y, z], [x + g.v * 0.5, y + g.v * 0.5, z + g.v * 0.5], () => 3);
  }
  const hot = '#' + mix(rgb(p.color as string), [255, 255, 255], 0.55).map((v) => v.toString(16).padStart(2, '0')).join('');
  g.mesh(q, [linear(rgb(hot)), linear(rgb(p.color as string)), linear(mix(rgb(p.color as string), rgb(p.color2 as string), 0.6)), linear(rgb(p.color2 as string))]);
}

/** Flache Pixelbilder, die ungefähr nach vorn schauen. */
function signs(p: Props, q: Quads, draw: (i: number, put: (x: number, y: number, c: Color) => void) => void) {
  const [r, h, n, seed] = [p.spread, p.height, p.count, p.seed] as number[], px = (p.size as number) / 16;
  for (let i = 0; i < n; i++) {
    const rnd = (k: number) => hash(i, k, seed + 30), a = rnd(1) * Math.PI * 2, d = Math.sqrt(rnd(2)) * r;
    const m = new Matrix4().makeRotationY((rnd(3) - 0.5) * 0.8).setPosition(Math.cos(a) * d, rnd(4) * h, Math.sin(a) * d);
    draw(i, (x, y, c) => q.box([(x - 0.5) * px, (y - 0.5) * px, -px / 2], [(x + 0.5) * px, (y + 0.5) * px, px / 2], c, m));
  }
}
function bubbles(p: Props, q: Quads) {
  const ring = linear(rgb(p.color as string)), dark = linear(mix(rgb(p.color as string), [10, 40, 110], 0.3)), shine = linear(rgb(p.color2 as string));
  signs(p, q, (i, put) => {
    const r = [1, 2, 2, 3, 4, 5][Math.floor(hash(i, 9, p.seed as number) * 6)];
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (Math.round(d) === r) put(x, y, x + y > 0 || r === 1 ? ring : dark);
    }
    if (r > 2) { put(-r + 2, r - 2, shine); if (r > 3) { put(-r + 3, r - 2, shine); put(-r + 2, r - 3, shine); } }
  });
}
function twinkle(p: Props, q: Quads) {
  const inner = linear(rgb(p.color as string)), outer = linear(rgb(p.color2 as string));
  signs(p, q, (i, put) => {
    const r = 1 + Math.floor(hash(i, 9, p.seed as number) ** 1.5 * 5);
    put(0, 0, inner);
    for (let d = 1; d <= r; d++) for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]]) put(x, y, d > r / 2 ? outer : inner);
    if (r > 3) for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) put(x, y, outer);
  });
}

/** Flugrichtung in einer Halbkugel nach oben, `far` 0–1 = wie weit schon geflogen. */
function burst(p: Props, i: number, salt: number) {
  const rnd = (k: number) => hash(i, k, (p.seed as number) + salt), a = rnd(1) * Math.PI * 2, up = 0.12 + rnd(2) * 0.88, far = 0.25 + 0.75 * Math.sqrt(rnd(3)), side = Math.sqrt(1 - up * up);
  const dir = new Vector3(Math.cos(a) * side * (p.spread as number), up * (p.height as number), Math.sin(a) * side * (p.spread as number));
  return { rnd, far, dir, at: dir.clone().multiplyScalar(far) };
}
function sparks(p: Props, q: Quads) {
  const colors = ramp(p.color as string, p.color2 as string), up = new Vector3(0, 1, 0), px = (p.size as number) / 16;
  for (let i = 0; i < (p.count as number); i++) {
    const { rnd, far, dir, at } = burst(p, i, 10), w = (px * (0.5 + 0.5 * rnd(4))) / 2, long = Math.min(dir.length() * far, px * (3 + 9 * rnd(5)) * (1.1 - far * 0.5));
    const m = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(up, dir.clone().normalize())).setPosition(at), tone = clampTone(far * 0.9) - 1;
    // Heller Kopf, dunklerer Schweif.
    q.box([-w, -long * 0.35, -w], [w, 0, w], colors[Math.max(0, tone - 1)], m);
    q.box([-w * 0.6, -long, -w * 0.6], [w * 0.6, -long * 0.35, w * 0.6], colors[Math.min(3, tone + 1)], m);
  }
}
function debris(p: Props, q: Quads) {
  for (let i = 0; i < (p.count as number); i++) {
    const { rnd, at, far } = burst(p, i, 20), s = ((p.size as number) / 32) * (0.35 + 0.65 * rnd(4)) * (1.15 - far * 0.4);
    const base = rgb((rnd(5) < 0.3 ? p.color2 : p.color) as string), t = (rnd(6) - 0.5) * 0.35, c = linear(mix(base, t > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(t)));
    q.box([-s, -s, -s], [s, s, s], c, new Matrix4().makeRotationFromEuler(new Euler(rnd(7) * 6.3, rnd(8) * 6.3, rnd(9) * 6.3)).setPosition(at.x, Math.max(at.y, s * 1.5), at.z));
  }
}
/** Streifen hinter etwas, das sich nach vorn (+Z) bewegt. Sie werden in Stufen dünner und blasser. */
function streaks(p: Props, q: Quads) {
  const [r, h, len, seed] = [p.spread, p.height, p.length, p.seed] as number[], steps = 7;
  for (let i = 0; i < (p.count as number); i++) {
    const rnd = (k: number) => hash(i, k, seed + 50), x = (rnd(1) * 2 - 1) * r, y = rnd(2) * h, start = -rnd(3) * len * 0.35, long = (len + start) * (0.4 + 0.6 * rnd(4)), w = ((p.size as number) / 32) * (0.4 + 0.6 * rnd(5));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, k = w * (1 - t * 0.7), alpha = ((p.opacity as number) / 100) * (1 - t) ** 1.2;
      const c = linear(mix(rgb(p.color as string), rgb(p.color2 as string), Math.min(1, t * 0.8 + rnd(6) * 0.3)), alpha);
      q.box([x - k, y - k, start - (long * (s + 1)) / steps], [x + k, y + k, start - long * t], c);
    }
  }
}

const BUILD: Partial<Record<EffectKind, (p: Props, q: Quads) => void>> = { smoke, fire, bubbles, sparks, debris, twinkle, streaks };
export function buildEffect(p: Props): BufferGeometry {
  const q = new Quads();
  // Mehr Würfel wären nur langsam, nicht schöner.
  p = { ...p, count: Math.min(300, p.count as number) };
  BUILD[p.kind as EffectKind]!(p, q);
  return q.build();
}

/** Größe eines Bildes in Pixeln, auf die sich „Pixelgröße“ bei Bildern aus Texturepacks bezieht. */
const NATIVE = 8;
/** Teilchen als flache Bilder, die immer zur Kamera zeigen. `own` = Bilder aus einem Texturepack. */
export function effectSprites(p: Props, own: PixelImage[] | null) {
  const { motion, spin, sprite } = effectOf(p.kind), [r, h, n, seed, px] = [p.spread, p.height, p.count, p.seed, (p.size as number) / 16] as number[];
  const tint = !own || p.tint, frames = own ?? spriteFrames(sprite, p.color as string, p.color2 as string);
  // Dichte 50 % verteilt gleichmäßig, mehr rückt alles zur Mitte.
  const pull = 2 ** (((p.density as number) - 50) / 22), near = (u: number) => Math.min(1, u) ** pull, wild = (p.variance as number) / 100;
  const dots: Dot[] = [];
  for (let i = 0; i < n; i++) {
    const rnd = (k: number) => hash(i, k, seed + 200), a = rnd(1) * Math.PI * 2, t = n > 1 ? (i + rnd(2)) / n : 0.4;
    let at: Vec3 = [0, 0, 0], size = 1 - wild * 0.7 * rnd(3), age = rnd(4), frame = Math.floor(rnd(5) * frames.length), fade = 1;
    const disc = (y: number, reach = 1) => { const d = near(Math.sqrt(rnd(6))) * r * reach; at = [Math.cos(a) * d, y, Math.sin(a) * d]; };
    switch (motion) {
      case 'plume': {
        const wide = t < 0.65 ? 0.12 + 1.35 * t : Math.sqrt(Math.max(0, 1 - ((t - 0.65) / 0.42) ** 2));
        disc(t * h, wide); age = t; size *= 0.55 + 0.75 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62);
        // Große Wölkchen in der Mitte, Fetzen am Rand
        if (sprite === 'smoke' || sprite === 'cloud') frame = Math.min(frames.length - 1, Math.floor((own ? t : rnd(5) ** 1.6) * frames.length));
        break;
      }
      case 'flames': {
        // Unten große Flammen, darüber einzelne kleine.
        const big = i < Math.max(1, n * 0.6), u = big ? rnd(6) * 0.25 : 0.4 + 0.6 * rnd(6), tall = own ? NATIVE * px : 16 * px;
        size = big ? (h * (0.62 + 0.3 * rnd(3)) / 16) / px * (1 - wild * 0.25 * rnd(8)) : 0.32 + 0.3 * rnd(3);
        if (own) size = big ? 1.4 - u : 0.8 - u * 0.4;
        const d = near(Math.sqrt(rnd(7))) * r * (big ? 0.7 : 0.85 * (1 - u * 0.5));
        at = [Math.cos(a) * d, big && !own ? tall * size * 0.5 - (rnd(9) * 0.06) * h : u * h + 0.05, Math.sin(a) * d]; age = own ? u : big ? 0 : 0.3;
        break;
      }
      case 'rise': disc(t * h); age = t; break;
      case 'around': { const d = r * (1 - 0.35 * near(rnd(6))) * (pull > 1 ? 1 / Math.sqrt(pull) : 1); at = [Math.cos(a) * d, t * h, Math.sin(a) * d]; break; }
      case 'burst': {
        const up = 0.1 + rnd(2) * 0.9, far = near(0.2 + 0.8 * Math.sqrt(rnd(6))), side = Math.sqrt(1 - up * up);
        at = [Math.cos(a) * side * r * far, up * h * far + 0.08, Math.sin(a) * side * r * far]; age = far; size *= 1.15 - far * 0.45;
        break;
      }
      case 'box': { const c = (k: number) => { const u = rnd(k) * 2 - 1; return Math.sign(u) * near(Math.abs(u)) * r; }; at = [c(6), rnd(8) * h, c(7)]; break; }
      case 'helix': { const strand = i % 2, w = t * Math.PI * 5 + strand * Math.PI; at = [Math.cos(w) * r + (rnd(6) - 0.5) * 0.12, t * h, Math.sin(w) * r + (rnd(7) - 0.5) * 0.12]; age = strand; break; }
      case 'ball': {
        const y = rnd(7) * 2 - 1, d = near(Math.cbrt(rnd(6))), side = Math.sqrt(1 - y * y);
        at = [Math.cos(a) * side * d * r, h / 2 + (y * d * h) / 2, Math.sin(a) * side * d * r]; age = d;
        if (sprite === 'boom') { frame = Math.min(frames.length - 1, Math.floor(d * frames.length)); size *= 1.3 - d * 0.6; }
        break;
      }
      case 'ground': disc(rnd(8) ** 1.6 * h + 0.12); break;
      case 'stand': disc(h / 2, n > 1 ? 1 : 0); size = h / (64 * px); frame = Math.floor(rnd(5) * frames.length); break;
    }
    const f = frames[frame], unit = own ? (NATIVE * px) / f.width : px, w = f.width * unit * size, tall = f.height * unit * size;
    // Teilchen auf dem Boden sinken nicht hinein.
    if (motion === 'burst' || motion === 'ground') at[1] = Math.max(at[1], tall / 2);
    // Ohne Pack steckt der Farbverlauf in den Bildern; zusätzlich altert die Farbe zur zweiten hin.
    const aged = !own && !/flame|bolt|chunk|leaf|petal|confetti|boom/.test(sprite) ? mix(rgb(p.color as string), rgb(p.color2 as string), age * 0.8) : null, base = rgb(p.color as string);
    const c = own ? (tint ? mix(base, rgb(p.color2 as string), age * 0.6).map((v) => LINEAR[v]) : [1, 1, 1]) : aged ? aged.map((v, k) => (LINEAR[v] + 0.02) / (LINEAR[base[k]] + 0.02)) : [1, 1, 1];
    if (sprite === 'ring') { size = 1; fade = 1 - t * 0.5; }
    dots.push({ at, width: w, height: tall, roll: spin ? rnd(10) * Math.PI * 2 : 0, frame, color: [c[0], c[1], c[2], ((p.opacity as number) / 100) * fade], flip: !spin && motion !== 'stand' && !/note|glyph/.test(sprite) && rnd(11) < 0.5 });
  }
  return { geometry: spriteGeometry(dots, frames), frames, dots };
}

/** Schwebende Teilchen in einem Quader der Größe `area`. */
export function driftSprites(p: Props, area: Vec3, own: PixelImage[] | null) {
  const { look, count, size, seed, density, color, color2, tint } = p as Record<string, never>;
  const frames = own ?? spriteFrames(look as Sprite, color, color2), pull = 2 ** ((density - 50) / 22), dots: Dot[] = [];
  const spin = /^(petal|leaf|confetti)$/.test(look);
  for (let i = 0; i < (count as number); i++) {
    const rnd = (k: number) => hash(i, k, (seed as number) + 400), c = (k: number) => { const u = rnd(k) * 2 - 1; return (Math.sign(u) * Math.abs(u) ** pull * area[k]) / 2; };
    const frame = Math.floor(rnd(5) * frames.length), f = frames[frame];
    // Bei den Quadraten zählt die Kantenlänge, sonst die Größe eines Bildpunkts.
    const unit = (((size as number) / 16) * (0.35 + 0.65 * rnd(3) ** 2)) / (own ? f.width / NATIVE : 1), t = rnd(4);
    const tone = own ? (tint ? mix(rgb(color), rgb(color2), t).map((v) => LINEAR[v]) : [1, 1, 1]) : [1, 1, 1];
    dots.push({ at: [c(0), c(1), c(2)], width: f.width * unit, height: f.height * unit, roll: spin ? rnd(10) * Math.PI * 2 : 0, frame, color: [tone[0], tone[1], tone[2], 1] });
  }
  return { geometry: spriteGeometry(dots, frames), frames, dots };
}

/** Ungefähre Hülle in Blöcken, ohne die Geometrie zu bauen. */
export function effectBox(p: Props): { min: Vec3; max: Vec3 } {
  const r = p.spread as number, h = p.height as number;
  return p.kind === 'streaks' ? { min: [-r, 0, -(p.length as number)], max: [r, h, 0] } : { min: [-r, 0, -r], max: [r, p.kind === 'fire' ? h * 1.25 : h, r] };
}

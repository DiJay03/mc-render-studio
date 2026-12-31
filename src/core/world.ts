import type { Field, PropValue } from './nodes';

export interface World {
  /** 'dome' = gezeichneter Himmel, 'sky' = eigenes Panorama. */
  backdrop: 'color' | 'gradient' | 'dome' | 'image' | 'sky';
  background: string;
  background2: string;
  /** Dritte Farbe zwischen den beiden anderen. */
  gradient3: boolean;
  background3: string;
  gradientMiddle: number;
  gradientShape: 'linear' | 'radial' | 'diamond' | 'mirror';
  gradientAngle: number;
  /** Mitte in Prozent des Bildes, (0, 0) = Bildmitte. */
  gradientX: number; gradientY: number; gradientSize: number;
  /** 0 = weich, sonst Anzahl harter Farbstufen. */
  gradientSteps: number;
  domeTop: string; domeHorizon: string; domeGround: string; domeCurve: number;
  /** Himmelskörper: Richtung 0° = hinter der Szene (−Z), positiv = rechts. Größen in Grad. */
  sunSize: number; sunShape: 'block' | 'round'; sunColor: string; sunTurn: number; sunHeight: number; sunGlow: number; sunRays: number; sunRayCount: number;
  moonSize: number; moonPhase: 'full' | 'most' | 'half' | 'crescent'; moonColor: string; moonTurn: number; moonHeight: number; moonGlow: number;
  stars: number; starSize: number; starColor: string; starSeed: number;
  clouds: number; cloudSize: number; cloudColor: string; cloudOpacity: number; cloudSeed: number;
  /** Zwei weiche Farbflecke. */
  glowA: number; glowAColor: string; glowAX: number; glowAY: number; glowASize: number;
  glowB: number; glowBColor: string; glowBX: number; glowBY: number; glowBSize: number;
  shape: keyof typeof SHAPES;
  shapeColor: string; shapeOpacity: number; shapeSize: number; shapeWidth: number; shapeAngle: number; shapeX: number; shapeY: number; shapeSoft: number; shapeFade: number; shapeSeed: number;
  grain: number;
  /** Verweise auf doc.assets, '' = noch kein Bild. */
  image: string;
  imageFit: 'cover' | 'contain';
  sky: string;
  skyRotation: number;
  skyBrightness: number;
  blur: number;
  grid: boolean;
  skyColor: string;
  groundColor: string;
  ambient: number;
}

/** Reihenfolge = Nummer im Shader (render/backdrop.ts). */
export const SHAPES = {
  none: 'Keine', rays: 'Strahlen', stripes: 'Streifen', rings: 'Ringe', zigzag: 'Zickzack', checker: 'Schachbrett', dots: 'Punkte', squares: 'Quadrate', triangles: 'Dreiecke',
  circle: 'Großer Kreis', square: 'Großes Quadrat', triangle: 'Großes Dreieck', hexagon: 'Großes Sechseck', pixels: 'Pixelmuster', floating: 'Schwebende Blöcke', skyline: 'Block-Hügel',
};

type WorldField = Field & { key: keyof World };
type Values = Record<string, PropValue>;
const is = (...kinds: string[]) => (w: Values) => kinds.includes(w.backdrop as string);
const on = (key: keyof World, dome = false) => (w: Values) => (!dome || w.backdrop === 'dome') && !!w[key] && w[key] !== 'none';
const both = (...tests: ((w: Values) => boolean)[]) => (w: Values) => tests.every((t) => t(w));
const num = (key: keyof World, label: string, def: number, min: number, max: number, step: number, unit?: string, showIf?: Field['showIf']): WorldField => ({ key, label, kind: 'number', default: def, min, max, step, unit, showIf });
const color = (key: keyof World, label: string, def: string, showIf?: Field['showIf']): WorldField => ({ key, label, kind: 'color', default: def, showIf });
const choice = (key: keyof World, label: string, options: Record<string, string>, showIf?: Field['showIf']): WorldField =>
  ({ key, label, kind: 'choice', default: Object.keys(options)[0], options: Object.entries(options).map(([value, l]) => ({ value, label: l })), showIf });

const glow = (k: 'glowA' | 'glowB', x: number, y: number, c: string): WorldField[] => [
  num(k, 'Stärke', 0, 0, 1, 0.01), color(`${k}Color`, 'Farbe', c, on(k)), num(`${k}Size`, 'Größe', 60, 5, 300, 1, '%', on(k)),
  num(`${k}X`, 'Waagerecht', x, -100, 100, 1, '%', on(k)), num(`${k}Y`, 'Senkrecht', y, -100, 100, 1, '%', on(k)),
];
const shaped = (...kinds: string[]) => (w: Values) => kinds.includes(w.shape as string);
const not = (f: (w: Values) => boolean) => (w: Values) => !f(w);

export const WORLD_GROUPS: { label: string; fields: WorldField[] }[] = [
  {
    label: 'Hintergrund', fields: [
      choice('backdrop', 'Art', { color: 'Farbe', gradient: 'Verlauf', dome: 'Himmel', image: 'Bild', sky: '360°-Bild' }),
      color('background', 'Farbe', '#2b2f36', not(is('dome'))),
      { key: 'gradient3', label: 'Mittlere Farbe', kind: 'bool', default: false, showIf: is('gradient') },
      color('background3', 'Mitte', '#5d6a7c', both(is('gradient'), on('gradient3'))),
      num('gradientMiddle', 'Lage der Mitte', 50, 1, 99, 1, '%', both(is('gradient'), on('gradient3'))),
      color('background2', 'Zweite Farbe', '#8fa3bd', is('gradient')),
      choice('gradientShape', 'Form', { linear: 'Gerade', radial: 'Kreisförmig', diamond: 'Raute', mirror: 'Gespiegelt' }, is('gradient')),
      num('gradientAngle', 'Winkel', 0, -180, 180, 1, '°', both(is('gradient'), (w) => w.gradientShape !== 'radial')),
      num('gradientSize', 'Größe', 100, 5, 400, 1, '%', is('gradient')),
      num('gradientX', 'Waagerecht', 0, -100, 100, 1, '%', is('gradient')),
      num('gradientY', 'Senkrecht', 0, -100, 100, 1, '%', is('gradient')),
      num('gradientSteps', 'Farbstufen', 0, 0, 24, 1, undefined, is('gradient')),
      color('domeTop', 'Oben', '#2f86e6', is('dome')), color('domeHorizon', 'Horizont', '#cfeaff', is('dome')), color('domeGround', 'Unter dem Horizont', '#a9cbe6', is('dome')),
      num('domeCurve', 'Höhe des Horizonts', 45, 5, 100, 1, '%', is('dome')),
      { key: 'image', label: 'Bild', kind: 'asset', default: '', showIf: is('image') },
      choice('imageFit', 'Einpassung', { cover: 'Füllen', contain: 'Ganz zeigen' }, is('image')),
      { key: 'sky', label: 'Panorama', kind: 'asset', default: '', showIf: is('sky') },
      num('skyRotation', 'Drehung', 0, -180, 180, 0.5, '°', is('sky')),
      num('skyBrightness', 'Helligkeit', 1, 0, 10, 0.02, undefined, is('sky')),
      num('blur', 'Unschärfe', 0, 0, 100, 0.5, '%', is('image', 'sky', 'dome')),
      { key: 'grid', label: 'Raster', kind: 'bool', default: true },
    ],
  },
  {
    label: 'Sonne am Himmel', fields: [
      num('sunSize', 'Größe', 0, 0, 60, 0.5, '°', is('dome')), choice('sunShape', 'Form', { block: 'Eckig', round: 'Rund' }, on('sunSize', true)), color('sunColor', 'Farbe', '#fff3c0', on('sunSize', true)),
      num('sunTurn', 'Richtung', 20, -180, 180, 0.5, '°', on('sunSize', true)), num('sunHeight', 'Höhe', 30, -20, 90, 0.5, '°', on('sunSize', true)),
      num('sunGlow', 'Schein', 0.6, 0, 1, 0.01, undefined, on('sunSize', true)), num('sunRays', 'Strahlenkranz', 0, 0, 1, 0.01, undefined, on('sunSize', true)),
      num('sunRayCount', 'Anzahl Strahlen', 14, 3, 60, 1, undefined, both(on('sunSize', true), on('sunRays'))),
    ],
  },
  {
    label: 'Mond am Himmel', fields: [
      num('moonSize', 'Größe', 0, 0, 60, 0.5, '°', is('dome')), choice('moonPhase', 'Phase', { full: 'Vollmond', most: 'Dreiviertelmond', half: 'Halbmond', crescent: 'Sichel' }, on('moonSize', true)), color('moonColor', 'Farbe', '#e8eefc', on('moonSize', true)),
      num('moonTurn', 'Richtung', -20, -180, 180, 0.5, '°', on('moonSize', true)), num('moonHeight', 'Höhe', 30, -20, 90, 0.5, '°', on('moonSize', true)), num('moonGlow', 'Schein', 0.4, 0, 1, 0.01, undefined, on('moonSize', true)),
    ],
  },
  { label: 'Sterne', fields: [num('stars', 'Anzahl', 0, 0, 100, 1, '%', is('dome')), num('starSize', 'Größe', 1, 0.2, 5, 0.05, undefined, on('stars', true)), color('starColor', 'Farbe', '#ffffff', on('stars', true)), num('starSeed', 'Verteilung', 1, 1, 999, 1, undefined, on('stars', true))] },
  { label: 'Wolken am Himmel', fields: [num('clouds', 'Menge', 0, 0, 100, 1, '%', is('dome')), num('cloudSize', 'Größe', 1, 0.2, 5, 0.05, undefined, on('clouds', true)), color('cloudColor', 'Farbe', '#ffffff', on('clouds', true)), num('cloudOpacity', 'Deckkraft', 0.85, 0, 1, 0.01, undefined, on('clouds', true)), num('cloudSeed', 'Verteilung', 1, 1, 999, 1, undefined, on('clouds', true))] },
  { label: 'Farbschein 1', fields: glow('glowA', -30, 20, '#ff5fa2') },
  { label: 'Farbschein 2', fields: glow('glowB', 30, -20, '#4fb4ff') },
  {
    label: 'Formen', fields: [
      choice('shape', 'Muster', SHAPES), color('shapeColor', 'Farbe', '#ffffff', on('shape')), num('shapeOpacity', 'Deckkraft', 0.2, 0, 1, 0.01, undefined, on('shape')),
      num('shapeSize', 'Größe', 20, 1, 300, 0.5, '%', on('shape')), num('shapeWidth', 'Füllung', 50, 1, 100, 1, '%', both(on('shape'), not(shaped('checker', 'skyline')))),
      num('shapeAngle', 'Winkel', 0, -180, 180, 1, '°', on('shape')), num('shapeX', 'Waagerecht', 0, -100, 100, 1, '%', on('shape')), num('shapeY', 'Senkrecht', 0, -100, 100, 1, '%', on('shape')),
      num('shapeSoft', 'Weiche Kanten', 0, 0, 100, 1, '%', on('shape')), num('shapeFade', 'Auslaufen (− innen, + außen)', 0, -1, 1, 0.01, undefined, on('shape')),
      num('shapeSeed', 'Verteilung', 1, 1, 999, 1, undefined, shaped('pixels', 'floating', 'skyline')),
    ],
  },
  { label: 'Körnung', fields: [num('grain', 'Stärke', 0, 0, 1, 0.01)] },
  {
    label: 'Umgebungslicht', fields: [
      color('skyColor', 'Von oben', '#d3dcff'), color('groundColor', 'Von unten', '#a98f8a'), num('ambient', 'Stärke', 0.8, 0, 10, 0.02),
    ],
  },
];
export const WORLD_FIELDS = WORLD_GROUPS.flatMap((g) => g.fields);
export const DEFAULT_WORLD = Object.fromEntries(WORLD_FIELDS.map((f) => [f.key, f.default])) as unknown as World;

type Preset = { name: string; value: Partial<World> };
const only = (group: string) => Object.fromEntries(WORLD_GROUPS.find((g) => g.label === group)!.fields.map((f) => [f.key, f.default])) as Partial<World>;
const GRADIENT_BASE = Object.fromEntries(Object.entries(only('Hintergrund')).filter(([k]) => /^(gradient|background)/.test(k))) as Partial<World>;
const gradient = (name: string, background: string, background2: string, gradientShape: World['gradientShape'] = 'linear', background3?: string, more: Partial<World> = {}): Preset =>
  ({ name, value: { ...GRADIENT_BASE, backdrop: 'gradient', background, background2, gradientShape, ...(background3 && { gradient3: true, background3 }), ...more } });
export const GRADIENTS = [
  gradient('Himmel', '#3f8fe0', '#d3ecff'), gradient('Abendrot', '#3d2a70', '#ff9356'), gradient('Nacht', '#060916', '#2c3a6e'),
  gradient('Studio', '#f6f7f9', '#b9c0cb', 'radial'), gradient('Energie', '#ffd45c', '#d9500f', 'radial'),
  gradient('Wiese', '#9ecb5f', '#a0913c'), gradient('Wüste', '#1f78e8', '#c4e2f2'), gradient('Verlies', '#0b0c12', '#0c4766'), gradient('Unterwasser', '#5d8fb5', '#0c2740'),
  gradient('Sonnenuntergang', '#2b1a5a', '#ffc062', 'linear', '#e2557a'), gradient('Neon', '#1a0b3d', '#1fd4ff', 'linear', '#c02bff', { gradientAngle: 35 }),
  gradient('Bonbon', '#ff9ccf', '#8fd8ff', 'linear', '#ffe3a8', { gradientAngle: -45 }), gradient('Farbstufen', '#ffd76a', '#c2371f', 'radial', '#f58a2c', { gradientSteps: 6, gradientSize: 120 }),
];

const DOME_BASE = { ...Object.fromEntries(Object.entries(only('Hintergrund')).filter(([k]) => k.startsWith('dome'))), ...only('Sonne am Himmel'), ...only('Mond am Himmel'), ...only('Sterne'), ...only('Wolken am Himmel') } as Partial<World>;
const dome = (name: string, domeTop: string, domeHorizon: string, domeGround: string, more: Partial<World>): Preset => ({ name, value: { ...DOME_BASE, backdrop: 'dome', domeTop, domeHorizon, domeGround, ...more } });
export const DOMES = [
  dome('Tag', '#2f86e6', '#cfeaff', '#a9cbe6', { sunSize: 9, clouds: 45 }),
  dome('Sonnenstrahlen', '#1f7fe8', '#d9f1ff', '#b4d6ee', { sunSize: 10, sunRays: 0.45, sunGlow: 0.8, clouds: 35 }),
  dome('Morgen', '#6f9fe0', '#ffd9b0', '#d9b7a5', { sunSize: 10, sunColor: '#fff0c8', sunHeight: 10, clouds: 40, cloudColor: '#fff0ea', sunGlow: 0.8 }),
  dome('Abendrot', '#2f2566', '#ff8a4c', '#6a3550', { sunSize: 13, sunColor: '#ffd27a', sunHeight: 6, sunGlow: 0.9, clouds: 40, cloudColor: '#ff9f86', stars: 12, domeCurve: 60 }),
  dome('Nacht', '#070b20', '#27376f', '#131b3a', { moonSize: 9, stars: 45, clouds: 25, cloudColor: '#53639c', cloudOpacity: 0.6 }),
  dome('Sternenklar', '#04050f', '#1a2350', '#0b1026', { stars: 90, moonSize: 7, moonPhase: 'crescent' }),
  dome('Bewölkt', '#8f9dab', '#d3dade', '#aeb8bf', { clouds: 85, cloudColor: '#e6eaed', cloudOpacity: 0.7 }),
  dome('Nether', '#3a0808', '#a8301a', '#5a1410', { domeCurve: 70 }),
  dome('End', '#0b0714', '#2c1f3d', '#140e1f', { stars: 70, starColor: '#c9a4ff', starSize: 0.8 }),
];

const pattern = (name: string, shape: World['shape'], more: Partial<World>): Preset => ({ name, value: { ...only('Formen'), shape, ...more } });
/** Ändern nur die Formen, Farbe oder Verlauf dahinter bleiben. */
export const PATTERNS = [
  pattern('Strahlenkranz', 'rays', { shapeSize: 16, shapeOpacity: 0.22, shapeFade: 0.6 }), pattern('Schräge Streifen', 'stripes', { shapeSize: 14, shapeAngle: 35, shapeOpacity: 0.12 }),
  pattern('Ringe', 'rings', { shapeSize: 22, shapeOpacity: 0.14 }), pattern('Kreis hinter Figur', 'circle', { shapeSize: 80, shapeWidth: 100, shapeOpacity: 0.9 }), pattern('Rahmen', 'square', { shapeSize: 75, shapeWidth: 12, shapeAngle: 45, shapeOpacity: 0.85 }),
  pattern('Pixel', 'pixels', { shapeSize: 9, shapeWidth: 60, shapeOpacity: 0.16 }), pattern('Schwebende Blöcke', 'floating', { shapeSize: 28, shapeOpacity: 0.3 }), pattern('Block-Hügel', 'skyline', { shapeSize: 7, shapeY: -18, shapeOpacity: 0.35 }),
  pattern('Dreiecke', 'triangles', { shapeSize: 18, shapeWidth: 92, shapeOpacity: 0.12, shapeFade: -0.7 }), pattern('Schachbrett', 'checker', { shapeSize: 10, shapeOpacity: 0.12 }),
];

/** Richtung am Himmel als Einheitsvektor. */
export function domeDirection(turn: number, height: number): [number, number, number] {
  const a = (turn * Math.PI) / 180, h = (height * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}
/** Umkehrung von domeDirection, auf halbe Grad gerundet. */
export function domeAngles([x, y, z]: readonly number[]): { turn: number; height: number } {
  const half = (v: number) => Math.round((v * 360) / Math.PI) / 2 || 0;
  return { turn: half(Math.atan2(x, -z)), height: half(Math.asin(Math.max(-1, Math.min(1, y / Math.hypot(x, y, z))))) };
}

import type { Doc } from './doc';
import { NODE_DEFS, readField, type Field, type PropValue } from './nodes';
import { mix, rgb } from './pixels';
import type { World } from './world';

/** Alles, was den Stil ausmacht. Linienbreiten in Pixeln bei 1080 Pixeln Bildhöhe, damit jede Auflösung gleich aussieht. */
export interface Look {
  shadowSaturation: number; gradient: number; faceGradient: number; ao: number; aoRadius: number;
  outlineLight: number; outlineTint: number; outlineColor: string; highlightLight: number; highlightTint: number; highlightColor: string;
  outline: number; outlineWidth: number; contourLight: number; seam: number; highlight: number; highlightWidth: number; sunEdges: boolean;
  /** Wie weit Leuchtränder reichen. Ob ein Objekt einen hat, steht am Objekt. */
  haloSize: number;
  bloom: number; bloomThreshold: number; bloomRadius: number;
  haze: number; hazeColor: string; hazeHeight: number;
  /** Farbiges Licht von unten, unabhängig vom Umgebungslicht. */
  fill: number; fillColor: string; fillHeight: number;
  /** Entfernungen zählen ab der Figur nach hinten. */
  fog: number; fogColor: string; fogStart: number; fogEnd: number;
  /** Nebelwände: Ab jedem Abstand liegt eine weitere Farbschicht über allem dahinter. */
  walls: number; wallSoft: number; wallBlocky: boolean; wallSky: boolean;
  wall1At: number; wall1: number; wall1Color: string; wall2At: number; wall2: number; wall2Color: string; wall3At: number; wall3: number; wall3Color: string;
  wall4At: number; wall4: number; wall4Color: string; wall5At: number; wall5: number; wall5Color: string;
  exposure: number; contrast: number; saturation: number; temperature: number; toneMap: 'none' | 'soft' | 'aces'; gradeAll: boolean;
  vignette: number; vignetteSize: number;
}
type LookField = Field & { key: keyof Look };
export const MAX_WALLS = 5;
const WALLS: [number, number, string][] = [[8, 0.35, '#8fb3cf'], [16, 0.45, '#9fc0d6'], [28, 0.6, '#b2cfdf'], [45, 0.75, '#c6dde8'], [70, 1, '#d8e9f0']];
export const wallsOf = (l: Look) => Array.from({ length: Math.round(l.walls) }, (_, i) => {
  const v = l as unknown as Record<string, number | string>;
  return { at: v[`wall${i + 1}At`] as number, strength: v[`wall${i + 1}`] as number, color: v[`wall${i + 1}Color`] as string };
});

const n = (key: keyof Look, label: string, def: number, max: number, step = 0.01, more: { min?: number; unit?: string; needs?: keyof Look } = {}): LookField =>
  ({ key, label, kind: 'number', default: def, min: more.min ?? 0, max, step, unit: more.unit, showIf: more.needs && ((p) => (p[more.needs!] as number) > 0) });

export const LOOK_GROUPS: { label: string; fields: LookField[] }[] = [
  { label: 'Schattierung', fields: [
    n('shadowSaturation', 'Farbsatte Schatten', 0.47, 1.5), n('gradient', 'Verlauf über Körperteile', 0.14, 0.6), n('faceGradient', 'Verlauf je Fläche', 0, 1),
    n('ao', 'Kontaktschatten', 0, 1), n('aoRadius', 'Reichweite', 0.5, 3, 0.01, { min: 0.05, unit: 'Blöcke', needs: 'ao' }),
  ] },
  { label: 'Außenkontur (dunkle Linien)', fields: [n('outline', 'Stärke', 0.75, 1), n('outlineWidth', 'Dicke', 1.3, 12, 0.05), n('outlineLight', 'Helligkeit', 1, 6), n('outlineTint', 'Eigene Farbe', 0, 1), { key: 'outlineColor', label: 'Farbe', kind: 'color', default: '#000000', showIf: (p) => (p.outlineTint as number) > 0 }, n('contourLight', 'Hell zum Licht', 0, 1), n('seam', 'Nähte der 2. Schicht', 0.35, 1)] },
  { label: 'Innenkanten (helle Linien)', fields: [{ key: 'sunEdges', label: 'Folgen der Sonne', kind: 'bool', default: false }, n('highlight', 'Stärke', 0.7, 1), n('highlightWidth', 'Dicke', 0.75, 12, 0.05), n('highlightLight', 'Helligkeit', 1, 6), n('highlightTint', 'Eigene Farbe', 0, 1), { key: 'highlightColor', label: 'Farbe', kind: 'color', default: '#ffffff', showIf: (p) => (p.highlightTint as number) > 0 }] },
  { label: 'Lichtschein', fields: [
    n('bloom', 'Stärke', 0, 3), n('bloomThreshold', 'Ab Helligkeit', 0.9, 4, 0.01, { needs: 'bloom' }), n('bloomRadius', 'Ausbreitung', 0.6, 1, 0.01, { needs: 'bloom' }),
    n('haloSize', 'Breite der Leuchtränder', 0.25, 1),
  ] },
  { label: 'Dunst', fields: [
    n('haze', 'Dichte', 0, 0.5, 0.001), { key: 'hazeColor', label: 'Farbe', kind: 'color', default: '#aebfd6', showIf: (p) => (p.haze as number) > 0 },
    n('hazeHeight', 'Höhe', 4, 100, 0.1, { min: 0.1, unit: 'Blöcke', needs: 'haze' }),
  ] },
  { label: 'Licht von unten', fields: [
    n('fill', 'Stärke', 0, 5), { key: 'fillColor', label: 'Farbe', kind: 'color', default: '#2fa8ff', showIf: (p) => (p.fill as number) > 0 },
    n('fillHeight', 'Höhe', 1.2, 50, 0.05, { min: 0.05, unit: 'Blöcke', needs: 'fill' }),
  ] },
  { label: 'Nebelwände', fields: [
    { key: 'walls', label: 'Anzahl der Stufen', kind: 'number', default: 0, min: 0, max: MAX_WALLS, step: 1 },
    ...WALLS.flatMap(([at, strength, color], i): LookField[] => {
      const showIf = (p: Record<string, PropValue>) => (p.walls as number) > i, k = i + 1;
      return [
        { key: `wall${k}At` as keyof Look, label: `Stufe ${k}: ab`, kind: 'number', default: at, min: -20, max: 500, step: 0.5, unit: 'Blöcke', showIf },
        { key: `wall${k}` as keyof Look, label: `Stufe ${k}: Stärke`, kind: 'number', default: strength, min: 0, max: 1, step: 0.01, showIf },
        { key: `wall${k}Color` as keyof Look, label: `Stufe ${k}: Farbe`, kind: 'color', default: color, showIf },
      ];
    }),
    n('wallSoft', 'Weicher Übergang', 0, 100, 0.1, { unit: 'Blöcke', needs: 'walls' }), { key: 'wallBlocky', label: 'Eckig nach Blöcken', kind: 'bool', default: true, showIf: (p) => (p.walls as number) > 0 },
    { key: 'wallSky', label: 'Auch vor Himmel, Sonne und Wolken', kind: 'bool', default: false, showIf: (p) => (p.walls as number) > 0 },
  ] },
  { label: 'Tiefennebel', fields: [
    n('fog', 'Stärke', 0, 1), { key: 'fogColor', label: 'Farbe', kind: 'color', default: '#aebfd6', showIf: (p) => (p.fog as number) > 0 },
    n('fogStart', 'Beginnt hinter der Figur', 1, 200, 0.1, { unit: 'Blöcke', needs: 'fog' }), n('fogEnd', 'Voll nach', 20, 400, 0.1, { min: 0.1, unit: 'Blöcke', needs: 'fog' }),
  ] },
  { label: 'Farben', fields: [
    n('exposure', 'Helligkeit', 1, 4), n('contrast', 'Kontrast', 1.04, 2), n('saturation', 'Sättigung', 1.06, 2), n('temperature', 'Farbtemperatur', 0, 1, 0.01, { min: -1 }),
    { key: 'toneMap', label: 'Helle Bereiche', kind: 'choice', default: 'none', options: [{ value: 'none', label: 'Unverändert' }, { value: 'soft', label: 'Weich, farbtreu' }, { value: 'aces', label: 'Filmisch (ACES)' }] },
    { key: 'gradeAll', label: 'Auch Hintergrund', kind: 'bool', default: false },
  ] },
  { label: 'Vignette', fields: [n('vignette', 'Stärke', 0, 1), n('vignetteSize', 'Größe', 0.6, 1, 0.01, { needs: 'vignette' })] },
];
const steps = (list: [number, number, string?][], more: Partial<Look> = {}): Partial<Look> => ({ walls: list.length, wallSoft: 0, wallBlocky: true, wallSky: false, ...more, ...Object.fromEntries(list.flatMap(([at, s, c], i) => [[`wall${i + 1}At`, at], [`wall${i + 1}`, s], ...(c ? [[`wall${i + 1}Color`, c]] : [])])) });
/** Schnellwahl für Nebelwände. `sky`: Die Farben laufen zur Farbe des Hintergrunds hin. */
export const WALL_PRESETS: { name: string; sky?: boolean; value: Partial<Look> }[] = [
  { name: 'Aus', value: { walls: 0 } },
  { name: 'Drei Stufen', sky: true, value: steps([[8, 0.35], [20, 0.5], [40, 0.8]]) },
  { name: 'Fünf Stufen', sky: true, value: steps([[6, 0.25], [13, 0.35], [22, 0.45], [35, 0.6], [55, 0.9]]) },
  { name: 'Silhouetten', sky: true, value: steps([[10, 0.92], [22, 0.95], [40, 1]]) },
  { name: 'Dunkle Höhle', value: steps([[3, 0.45, '#10131c'], [7, 0.65, '#0b0d14'], [12, 0.85, '#06070b'], [18, 1, '#020305']], { wallSky: true }) },
  { name: 'Weiche Wand', sky: true, value: steps([[14, 1]], { wallSoft: 10, wallBlocky: false }) },
];
/** Farben der Stufen zwischen einem dunkleren Ton und der Farbe des Hintergrunds. */
export function wallColors(horizon: string, count: number): Partial<Look> {
  const far = rgb(horizon), near = mix(far, [40, 70, 110], 0.55);
  return Object.fromEntries(Array.from({ length: count }, (_, i) => [`wall${i + 1}Color`, '#' + mix(near, far, count > 1 ? i / (count - 1) : 1).map((v) => v.toString(16).padStart(2, '0')).join('')]));
}
/** Schnellwahl für Nebel. Die Farbe kommt vom Hintergrund, damit Ferne und Himmel ineinander übergehen. */
export const FOGS: { name: string; value: Pick<Look, 'fog' | 'fogStart' | 'fogEnd' | 'haze' | 'hazeHeight'> }[] = [
  { name: 'Aus', value: { fog: 0, fogStart: 1, fogEnd: 20, haze: 0, hazeHeight: 4 } },
  { name: 'Ferne', value: { fog: 0.85, fogStart: 10, fogEnd: 80, haze: 0, hazeHeight: 4 } },
  { name: 'Morgennebel', value: { fog: 0.8, fogStart: 2, fogEnd: 35, haze: 0.01, hazeHeight: 3 } },
  { name: 'Dicht', value: { fog: 1, fogStart: 0, fogEnd: 14, haze: 0.02, hazeHeight: 8 } },
  { name: 'Bodennebel', value: { fog: 0, fogStart: 1, fogEnd: 20, haze: 0.12, hazeHeight: 0.8 } },
];
export const fogColorOf = (w: World) => (w.backdrop === 'dome' ? w.domeHorizon : w.backdrop === 'gradient' ? (w.gradient3 ? w.background3 : w.background2) : w.backdrop === 'color' ? w.background : null);

export const LOOK_FIELDS = LOOK_GROUPS.flatMap((g) => g.fields);
export const DEFAULT_LOOK = Object.fromEntries(LOOK_FIELDS.map((f) => [f.key, f.default])) as unknown as Look;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readLook(v: unknown): Look {
  const o = isObj(v) ? v : {};
  return Object.fromEntries(LOOK_FIELDS.map((f) => [f.key, readField(f, o[f.key])])) as unknown as Look;
}

/** Ein Preset enthält auch Umgebungslicht und Sonne, denn ohne sie sähe derselbe Look anders aus. Die Sonnenrichtung bleibt Sache der Szene. */
export interface LookPreset {
  look: Look;
  ambient: Pick<World, 'skyColor' | 'groundColor' | 'ambient'>;
  sun: { color: string; intensity: number; softness: number; beam: number } | null;
}
const SUN_KEYS = ['color', 'intensity', 'softness', 'beam'] as const;
const readSun = (o: Record<string, unknown>) => Object.fromEntries(SUN_KEYS.map((k) => [k, readField(NODE_DEFS.sun.fields.find((f) => f.key === k)!, o[k])])) as unknown as NonNullable<LookPreset['sun']>;

export function getLookPreset(doc: Doc): LookPreset {
  const { skyColor, groundColor, ambient } = doc.world;
  const sun = Object.values(doc.nodes).find((x) => x.type === 'sun');
  return { look: doc.look, ambient: { skyColor, groundColor, ambient }, sun: sun ? readSun(sun.props) : null };
}

export function applyLookPreset(doc: Doc, p: LookPreset): Doc {
  const nodes = !p.sun ? doc.nodes : Object.fromEntries(Object.entries(doc.nodes).map(([id, x]) =>
    [id, x.type === 'sun' ? { ...x, props: { ...x.props, ...(p.sun as unknown as Record<string, PropValue>) } } : x]));
  return { ...doc, nodes, look: p.look, world: { ...doc.world, ...p.ambient } };
}

export function readLookPreset(v: unknown): LookPreset | null {
  if (!isObj(v) || !isObj(v.look) || !isObj(v.ambient)) return null;
  const hex = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  const { skyColor, groundColor, ambient } = v.ambient;
  if (!hex(skyColor) || !hex(groundColor) || typeof ambient !== 'number' || !(ambient >= 0)) return null;
  return { look: readLook(v.look), ambient: { skyColor, groundColor, ambient }, sun: isObj(v.sun) ? readSun(v.sun) : null };
}

const preset = (name: string, look: Partial<Look>, ambient: LookPreset['ambient'], sun: Partial<NonNullable<LookPreset['sun']>>) =>
  ({ name, value: { look: { ...DEFAULT_LOOK, ...look }, ambient, sun: { color: '#fff9ef', intensity: 4.2, softness: 0.4, beam: 0, ...sun } } satisfies LookPreset });
export const BUILTIN_LOOKS: { name: string; value: LookPreset }[] = [
  preset('Key-Art', {}, { skyColor: '#d3dcff', groundColor: '#a98f8a', ambient: 0.8 }, {}),
  preset('Neon-Nacht', {
    shadowSaturation: 0.35, gradient: 0.22, ao: 0.6, outline: 0.5, highlight: 0.5, bloom: 1, bloomThreshold: 0.85, bloomRadius: 0.75,
    haze: 0.03, hazeColor: '#2a1460', hazeHeight: 3, contrast: 1.12, saturation: 1.12, toneMap: 'soft', vignette: 0.55,
  }, { skyColor: '#7a68d8', groundColor: '#2a1a4a', ambient: 0.75 }, { color: '#98a4ff', intensity: 1.1, softness: 1 }),
  preset('Tempel', {
    shadowSaturation: 0.38, gradient: 0.2, ao: 0.8, aoRadius: 0.8, outline: 0.25, outlineWidth: 1, seam: 0.2, highlight: 0.35, bloom: 0.4, bloomThreshold: 0.8,
    haze: 0.025, hazeColor: '#8f7a50', hazeHeight: 6, contrast: 1.1, saturation: 0.92, temperature: 0.18, toneMap: 'soft', vignette: 0.4,
  }, { skyColor: '#c4bd9c', groundColor: '#7a6547', ambient: 1.1 }, { color: '#ffe0a8', intensity: 3.2, softness: 1.5, beam: 0.6 }),
  preset('Vektor', {
    shadowSaturation: 0.6, gradient: 0.05, faceGradient: 0.6, outline: 0.7, outlineWidth: 1.4, contourLight: 0.8, seam: 0.4, highlight: 0.9, highlightWidth: 1,
    contrast: 1.08, saturation: 1.15,
  }, { skyColor: '#dfe6ff', groundColor: '#9aa4cc', ambient: 1.05 }, { color: '#fffaf0', intensity: 3.9, softness: 0 }),
  preset('Wüste', {
    shadowSaturation: 0.42, gradient: 0.06, faceGradient: 0.4, outline: 0.6, outlineWidth: 1.1, contourLight: 0.7, seam: 0.3, highlight: 0.6, highlightWidth: 0.8,
    fill: 0.35, fillColor: '#ffb27a', fillHeight: 1.5, fog: 0.8, fogColor: '#b9cfe6', fogStart: 4, fogEnd: 45, contrast: 1.04, saturation: 1.1,
  }, { skyColor: '#cfe0ff', groundColor: '#c99468', ambient: 0.8 }, { color: '#fff0d2', intensity: 4.3, softness: 0 }),
  preset('Verlies', {
    shadowSaturation: 0.4, gradient: 0.08, faceGradient: 0.6, outline: 0.7, contourLight: 0.85, highlight: 0.8, highlightWidth: 0.9, ao: 0.4,
    bloom: 0.6, bloomThreshold: 0.9, bloomRadius: 0.7, fill: 2.6, fillColor: '#1597e0', fillHeight: 0.7, fog: 0.95, fogColor: '#071722', fogStart: 1, fogEnd: 9,
    contrast: 1.1, saturation: 1.08, toneMap: 'soft', vignette: 0.45,
  }, { skyColor: '#8d92a8', groundColor: '#27506e', ambient: 0.6 }, { color: '#fff0cc', intensity: 3, softness: 0.3 }),
  preset('Unterwasser', {
    shadowSaturation: 0.42, gradient: 0.1, faceGradient: 0.5, outline: 0.6, contourLight: 0.9, highlight: 0.8, highlightWidth: 0.9,
    bloom: 0.4, fill: 0.5, fillColor: '#2f6fd0', fillHeight: 2, fog: 0.95, fogColor: '#14395a', fogStart: 0.5, fogEnd: 12, contrast: 1.1, saturation: 1.25, temperature: -0.08, toneMap: 'soft', vignette: 0.4,
  }, { skyColor: '#8fc4ee', groundColor: '#3a5f9c', ambient: 0.95 }, { color: '#e6f6ff', intensity: 4, softness: 0.5, beam: 0.2 }),
  preset('Comic', { outline: 1, outlineWidth: 3, seam: 0.7, highlight: 0.85, highlightWidth: 1.2, contrast: 1.15, saturation: 1.2 },
    { skyColor: '#d3dcff', groundColor: '#a98f8a', ambient: 0.95 }, { intensity: 4.4, softness: 0 }),
  preset('Weich', { shadowSaturation: 0.3, gradient: 0.2, ao: 0.5, outline: 0.35, outlineWidth: 1, seam: 0.15, highlight: 0.35, contrast: 1, saturation: 1 },
    { skyColor: '#dfe8ff', groundColor: '#c0aa9c', ambient: 1.3 }, { color: '#ffefd6', intensity: 3.4, softness: 5 }),
  preset('Ohne Stil', { shadowSaturation: 0, gradient: 0, outline: 0, seam: 0, highlight: 0, contrast: 1, saturation: 1 },
    { skyColor: '#ffffff', groundColor: '#8f8a85', ambient: 1.2 }, { color: '#ffffff', intensity: 3.5 }),
];

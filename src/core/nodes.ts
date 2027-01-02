/** Szenenknoten: Typen und Beschreibung ihrer Eigenschaften.
 *  Inspector und Projekt-Validierung lesen beide NODE_DEFS; ein neuer Knotentyp
 *  braucht daher nur einen Eintrag hier und eine Darstellung in NodeView. */

import type { Cells } from './blocks';
import type { Thing } from './things';
import type { Biomes } from './biomes';
import type { Mob } from './mobs';
import type { Dot } from './billboards';
import { EFFECTS, effectOf, isSolid, type EffectKind } from './effects';
import { ARMOR_FIELDS } from './armor';
import { FACE_FIELDS } from './face';
import { OBJECT_LINES } from './lines';
import { isPackRef } from './pack';
import { BIOMES } from './packBlocks';
import type { Cracks } from './cracks';
import { BUILTIN_ITEMS } from './items';
import { DRIFTS, PHASES, PLANTS } from './scenery';
import { PARTS } from './skin';

export type Vec3 = [number, number, number];
export type NodeType = 'character' | 'bone' | 'model' | 'cube' | 'group' | 'box' | 'item' | 'text' | 'blocks' | 'plant' | 'water' | 'clouds' | 'moon' | 'effect' | 'shaft' | 'plane' | 'stage' | 'particles' | 'sun' | 'rim' | 'point' | 'spot' | 'camera';
export type PropValue = number | string | boolean;

/** `asset` '' = ohne Textur. `uv` ist [links, oben, rechts, unten] im Bereich 0–1, `turn` in Vierteldrehungen. */
export interface CubeFace { asset: string; uv: [number, number, number, number]; turn: number }
/** Ecken in Pixeln relativ zum Drehpunkt des Knotens. */
export interface CubeData { min: Vec3; max: Vec3; faces: Partial<Record<'north' | 'east' | 'south' | 'west' | 'up' | 'down', CubeFace>> }

/** Einheiten: 1 = ein Minecraft-Block (16 Pixel). Rotation in Grad, Reihenfolge ZYX wie in Blockbench. */
export interface MobFx { asset: string; count: number; lit: boolean; dots: Dot[] }
export interface SceneNode {
  id: string;
  type: NodeType;
  name: string;
  parent: string | null;
  children: string[];
  visible: boolean;
  locked: boolean;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  props: Record<string, PropValue>;
  /** Nur bei type 'cube'. */
  cube?: CubeData;
  /** Nur bei type 'blocks'. */
  cells?: Cells;
  /** Nur bei type 'blocks': Risse vom Abbauen */
  cracks?: Cracks;
  /** Nur bei type 'blocks': Schilder, Banner, Item-Rahmen, Displays … */
  things?: Thing[];
  /** Nur bei Blöcken aus Maps, die ihre Biome mitbringen */
  biomes?: Biomes;
  /** Nur bei type 'model': ein Tier aus Minecraft. `parts` sind die Teile beim letzten Aufbau. */
  mob?: { look: Mob; pack: string; parts: string[]; /** Partikel der Animation: ein Bild mit `count` Bildern nebeneinander */ fx?: MobFx[]; /** Größe eines Modellpixels */ unit?: number; /** Gesichtsausdruck, siehe mobFace.ts */ face?: Record<string, PropValue> };
  /** Teil eines Tieres: Kennung und Grundhaltung, zu der „Zurücksetzen“ führt. */
  rig?: { key: string; rest: [Vec3, Vec3, Vec3] };
  /** Ausrüstung, die zum Skin „Blockbound“ gehört und mit ihm verschwindet */
  gear?: true;
}

export type Field = {
  /** Blendet das Feld aus, wenn es gerade keine Wirkung hat. */
  showIf?: (props: Record<string, PropValue>) => boolean;
} & (
  | { key: string; label: string; kind: 'number'; default: number; min: number; max: number; step: number; unit?: string; /** Regler ohne Verzerrung, überall gleich fein */ even?: boolean }
  | { key: string; label: string; kind: 'color'; default: string }
  | { key: string; label: string; kind: 'bool'; default: boolean }
  | { key: string; label: string; kind: 'text'; default: string; max: number }
  | { key: string; label: string; kind: 'choice'; default: number | string; options: { value: number | string; label: string }[] }
  /** Verweis auf ein Bild in doc.assets, '' = eingebautes Standardbild. */
  | { key: string; label: string; kind: 'asset'; default: string }
  /** Verweis auf ein geladenes Texturepack, '' = eigene Zeichnung. */
  | { key: string; label: string; kind: 'pack'; default: string }
  /** Gehört zur Struktur und ist nicht bearbeitbar. */
  | { key: string; label: string; kind: 'fixed'; default: string; options: readonly string[] }
);

export interface NodeDef {
  label: string;
  fields: Field[];
  /** Licht und Kamera haben keine sinnvolle Skalierung. */
  scalable: boolean;
  /** Hat selbst keine Fläche, nur ein Symbol im Editor. */
  isHelper?: boolean;
  initial?: { position?: Vec3; rotation?: Vec3; scale?: Vec3 };
}

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const color = (def: string): Field => ({ key: 'color', label: 'Farbe', kind: 'color', default: def });
const intensity = (def: number, max: number): Field => ({
  key: 'intensity', label: 'Stärke', kind: 'number', default: def, min: 0, max, step: 0.1,
});
const surface: Field[] = [
  { key: 'castShadow', label: 'Wirft Schatten', kind: 'bool', default: true },
  { key: 'receiveShadow', label: 'Empfängt Schatten', kind: 'bool', default: true },
];
/** Böden werfen selbst keinen Schatten, sonst verdunkeln sie Licht von unten und hinten. */
const ground = surface.map((f) => (f.key === 'castShadow' ? { ...f, default: false } as Field : f));
const aim: Field = { key: 'aim', label: 'Zielt auf Figur', kind: 'bool', default: true };
const size: Field = { key: 'size', label: 'Lampengröße', kind: 'number', default: 0.15, min: 0, max: 5, step: 0.01, unit: 'Blöcke' };
const beam: Field = { key: 'beam', label: 'Lichtstrahlen', kind: 'number', default: 0, min: 0, max: 5, step: 0.02 };
const glow = (def = 0): Field => ({ key: 'glow', label: 'Leuchten', kind: 'number', default: def, min: 0, max: 20, step: 0.05 });
const glows = (p: Record<string, PropValue>) => (p.glow as number) > 0 && !p.glowSkin && !p.flat;
/** Weicher Schein um den Umriss. Was an einer Figur oder einem Modell hängt, erbt ihn. */
const halo: Field[] = [
  { key: 'halo', label: 'Leuchtrand', kind: 'number', default: 0, min: 0, max: 5, step: 0.02 },
  { key: 'haloColor', label: 'Farbe Leuchtrand', kind: 'color', default: '#fff3b0', showIf: (p) => (p.halo as number) > 0 },
];
/** Licht, das ein Objekt abgibt. Woher es kommt, liest core/lights.ts aus Form und Farben. */
const shines = (p: Record<string, PropValue>) => (p.shine as number) > 0 || (p.aura as number) > 0;
const light = (blocks = false): Field[] => [
  { key: 'shine', label: 'Licht abgeben', kind: 'number', default: 0, min: 0, max: 200, step: 0.1 },
  { key: 'aura', label: 'Schein in der Luft', kind: 'number', default: 0, min: 0, max: 5, step: 0.02 },
  { key: 'auraSize', label: 'Größe des Scheins', kind: 'number', default: 1.5, min: 0.1, max: 30, step: 0.02, unit: 'Blöcke', showIf: (p) => (p.aura as number) > 0 },
  ...(blocks ? [] : [{ key: 'source', label: 'Licht kommt von', kind: 'choice', default: 'pixels', options: options({ pixels: 'Leuchtenden Pixeln', top: 'Oben (Docht)', middle: 'Der Mitte' }), showIf: shines }] satisfies Field[]),
  { key: 'shineAuto', label: blocks ? 'Farbe wie im Spiel' : 'Farbe aus dem Modell', kind: 'bool', default: true, showIf: shines },
  { key: 'shineColor', label: 'Lichtfarbe', kind: 'color', default: '#ffb04a', showIf: (p) => shines(p) && !p.shineAuto },
  ...(blocks ? [] : [{ key: 'shineShadow', label: 'Licht wirft Schatten', kind: 'bool', default: false, showIf: (p) => (p.shine as number) > 0 }] satisfies Field[]),
  { key: 'flame', label: blocks ? 'Flammen an Kerzen und Fackeln' : 'Flamme', kind: 'number', default: 0, min: 0, max: 6, step: 0.02 },
  ...(blocks ? [] : [{ key: 'sparks', label: 'Funken', kind: 'number', default: 0, min: 0, max: 300, step: 1 }] satisfies Field[]),
  { key: 'flicker', label: 'Flackern', kind: 'number', default: 0, min: 0, max: 100, step: 1, unit: '%', showIf: (p) => shines(p) || (p.glow as number) > 0 && !blocks },
  { key: 'fxAt', label: 'Ablauf', kind: 'number', default: 0, min: 0, max: 100, step: 0.1, unit: '%', even: true, showIf: (p) => (p.flicker as number) > 0 || (p.flame as number) > 0 || (p.sparks as number) > 0 },
];
/** Wandernder Schimmer wie bei verzauberten Items. */
const enchanted = (p: Record<string, PropValue>) => !!p.enchanted;
const enchant = (figure = false): Field[] => [
  { key: 'enchanted', label: 'Verzaubert', kind: 'bool', default: false },
  ...(figure ? [{ key: 'glintOn', label: 'Schimmer auf', kind: 'choice', default: 'armor', options: options({ armor: 'Nur der Rüstung', all: 'Rüstung und Körper' }), showIf: enchanted }] satisfies Field[] : []),
  { key: 'glintAt', label: 'Ablauf', kind: 'number', default: 0, min: 0, max: 100, step: 0.1, unit: '%', even: true, showIf: enchanted },
  { key: 'glint', label: 'Stärke', kind: 'number', default: 1, min: 0, max: 5, step: 0.02, showIf: enchanted },
  { key: 'glintColor', label: 'Farbe', kind: 'color', default: '#9a4dff', showIf: enchanted },
  { key: 'glintSize', label: 'Streifengröße', kind: 'number', default: 1, min: 0.1, max: 10, step: 0.02, showIf: enchanted },
];
const flat: Field = { key: 'flat', label: 'Flache Farben', kind: 'bool', default: false };
/** Welche Pixel leuchten: alle, die der Farbe ähnlich genug sind. 100 % = alle. */
const glowPixels: Field[] = [
  { key: 'glowRange', label: 'Leuchtende Pixel', kind: 'number', default: 100, min: 1, max: 100, step: 0.5, unit: '%', showIf: glows },
  { key: 'glowColor', label: 'Ähnlich wie', kind: 'color', default: '#ffffff', showIf: (p) => glows(p) && (p.glowRange as number) < 100 },
];
/** Flach wie ein Bild im Spiel oder mit Dicke. */
const form = (def: '3d' | 'flat', showIf?: Field['showIf']): Field => ({ key: 'shape', label: 'Form', kind: 'choice', default: def, options: [{ value: '3d', label: '3D (mit Dicke)' }, { value: 'flat', label: 'Flach (2D-Bild)' }], showIf });
const sprites = (p: Record<string, PropValue>) => !isSolid(p);
const ring = (n: 1 | 2 | 3, name: string, col: string, width: number, alpha: number): Field[] => {
  const sun = (p: Record<string, PropValue>) => p.phase === 'sun', on = (p: Record<string, PropValue>) => sun(p) && (p[`ring${n}Width`] as number) > 0;
  return [
    { key: `ring${n}Width`, label: `${name}: Breite`, kind: 'number', default: width, min: 0, max: 16, step: 1, unit: 'px', showIf: sun },
    { key: `ring${n}Color`, label: `${name}: Farbe`, kind: 'color', default: col, showIf: on },
    { key: `ring${n}Alpha`, label: `${name}: Deckkraft`, kind: 'number', default: alpha, min: 0, max: 100, step: 1, unit: '%', showIf: on },
  ];
};
const seed: Field = { key: 'seed', label: 'Verteilung', kind: 'number', default: 1, min: 0, max: 999, step: 1 };
const percent = (key: string, label: string, def: number): Field => ({ key, label, kind: 'number', default: def, min: 0, max: 100, step: 0.5, unit: '%' });
const smoke = EFFECTS.smoke.props;
const effect = (...kinds: EffectKind[]) => (p: Record<string, PropValue>) => kinds.includes(p.kind as EffectKind);
const shadow: Field[] = [
  { key: 'castShadow', label: 'Schatten', kind: 'bool', default: true },
  { key: 'shadowRes', label: 'Schattenauflösung', kind: 'choice', default: 2048, options: [512, 1024, 2048, 4096].map((value) => ({ value, label: `${value} px` })) },
  { key: 'shadowBias', label: 'Schatten-Bias', kind: 'number', default: -0.0005, min: -0.01, max: 0.01, step: 0.0001 },
];

export const FOV = { key: 'fov', label: 'Sichtfeld (FOV)', kind: 'number' as const, default: 35, min: 5, max: 120, step: 0.5, unit: '°' };

export const NODE_DEFS: Record<NodeType, NodeDef> = {
  character: {
    label: 'Figur', scalable: true,
    fields: [
      { key: 'model', label: 'Modell', kind: 'choice', default: 'classic', options: [{ value: 'classic', label: 'Standard (Steve)' }, { value: 'slim', label: 'Slim (Alex)' }] },
      { key: 'overlay', label: 'Zweite Schicht', kind: 'choice', default: '3d', options: [{ value: '3d', label: '3D' }, { value: 'flat', label: 'Flach' }, { value: 'off', label: 'Aus' }] },
      { key: 'skin', label: 'Skin', kind: 'asset', default: '' },
      ...surface,
      glow(),
      { key: 'glowSkin', label: 'Leucht-Skin', kind: 'asset', default: '', showIf: (p) => (p.glow as number) > 0 },
      ...glowPixels, ...light(), ...halo, ...enchant(true), ...OBJECT_LINES, ...FACE_FIELDS, ...ARMOR_FIELDS,
    ],
  },
  /** Körperteil einer Figur. Fest eingebaut: beweglich, aber nicht löschbar oder umhängbar. */
  bone: { label: 'Körperteil', scalable: true, fields: [{ key: 'part', label: 'Teil', kind: 'fixed', default: 'head', options: PARTS }, { key: 'bend', label: 'Beugen', kind: 'number', default: 0, min: -135, max: 135, step: 0.5, unit: '°' }] },
  model: { label: 'Modell', scalable: true, fields: [...surface, glow(), ...glowPixels, ...light(), ...halo, ...enchant(), ...OBJECT_LINES] },
  cube: { label: 'Modellteil', scalable: true, fields: [glow()] },
  group: { label: 'Gruppe', scalable: true, fields: [...OBJECT_LINES] },
  box: { label: 'Würfel', scalable: true, fields: [color('#d9803f'), flat, glow(), ...light(), ...surface, ...halo, ...enchant(), ...OBJECT_LINES], initial: { position: [0, 0.5, 0] } },
  item: {
    label: 'Item', scalable: true, initial: { position: [0, 1, 0.6] },
    fields: [
      { key: 'image', label: 'Item', kind: 'asset', default: '' },
      // Wird zusammen mit dem Bild ausgewählt, deshalb ohne eigenes Feld.
      { key: 'template', label: 'Vorlage', kind: 'choice', default: 'sword', showIf: () => false, options: Object.entries(BUILTIN_ITEMS).map(([value, b]) => ({ value, label: b.label })) },
      { ...color('#4fc7cf'), showIf: (p) => !p.image && !!BUILTIN_ITEMS[p.template as string].tinted },
      { key: 'hold', label: 'Griff', kind: 'choice', default: 'tool', options: [{ value: 'tool', label: 'Schräg (Werkzeug)' }, { value: 'straight', label: 'Gerade (Fackel, Essen)' }, { value: 'bow', label: 'Bogen' }, { value: 'crossbow', label: 'Armbrust' }] },
      form('3d'),
      { key: 'thickness', label: 'Dicke', kind: 'number', default: 1, min: 0.1, max: 16, step: 0.05, unit: 'px', showIf: (p) => p.shape !== 'flat' },
      flat, ...surface, glow(), ...glowPixels, ...light(), ...halo, ...enchant(), ...OBJECT_LINES,
    ],
  },
  text: {
    label: '3D-Schrift', scalable: true, initial: { position: [0, 2.3, 0], scale: [0.4, 0.4, 0.4] },
    fields: [
      { key: 'text', label: 'Text', kind: 'text', default: 'HALLO!', max: 200 },
      { key: 'font', label: 'Schrift', kind: 'choice', default: 'block', options: [{ value: 'block', label: 'Wuchtig' }, { value: 'classic', label: 'Schmal' }] },
      { key: 'align', label: 'Ausrichtung', kind: 'choice', default: 'center', options: [{ value: 'left', label: 'Links' }, { value: 'center', label: 'Mitte' }, { value: 'right', label: 'Rechts' }] },
      { key: 'spacing', label: 'Buchstabenabstand', kind: 'number', default: 1, min: 0, max: 20, step: 1, unit: 'px' },
      { key: 'lineGap', label: 'Zeilenabstand', kind: 'number', default: 2, min: 0, max: 40, step: 1, unit: 'px' },
      color('#ffffff'),
      { key: 'gradient', label: 'Farbverlauf', kind: 'bool', default: false },
      { key: 'color2', label: 'Farbe unten', kind: 'color', default: '#ffb02e', showIf: (p) => !!p.gradient },
      { key: 'sideColor', label: 'Seitenfarbe', kind: 'color', default: '#8d97a8' },
      { key: 'depth', label: 'Tiefe', kind: 'number', default: 3, min: 0.2, max: 60, step: 0.1, unit: 'px' },
      { key: 'outline', label: 'Umrandung', kind: 'number', default: 0, min: 0, max: 6, step: 1, unit: 'px' },
      { key: 'outlineColor', label: 'Randfarbe', kind: 'color', default: '#1d2230', showIf: (p) => (p.outline as number) > 0 },
      flat, ...surface, glow(), ...glowPixels, ...light(), ...halo, ...enchant(), ...OBJECT_LINES,
    ],
  },
  // Ein Hauch über dem Boden, damit sich beide Flächen nicht überlagern.
  blocks: {
    label: 'Blöcke', scalable: true, initial: { position: [0, 0.01, 0] },
    fields: [
      { key: 'models', label: 'Darstellung', kind: 'choice', default: 'own', options: options({ own: 'Vereinfacht', game: 'Wie in Minecraft' }) },
      { key: 'pack', label: 'Texturen', kind: 'pack', default: '' },
      { key: 'biome', label: 'Gras- und Laubfarbe', kind: 'choice', default: 'plains', options: options({ ...Object.fromEntries(Object.entries(BIOMES).map(([k, b]) => [k, b.label])), map: 'Biome der Map' }), showIf: (p) => !!p.pack || p.models === 'game' },
      { key: 'entities', label: 'Entities anzeigen', kind: 'bool', default: true, showIf: (p) => p.models === 'game' },
      { key: 'variation', label: 'Farbschwankung', kind: 'number', default: 20, min: 0, max: 100, step: 1, unit: '%' },
      { ...glow(1), label: 'Leuchtende Blöcke' }, ...light(true), ...surface, ...halo, ...OBJECT_LINES,
    ],
  },
  plant: {
    label: 'Pflanze', scalable: true, initial: { position: [1.5, 0.01, 0] },
    fields: [
      { key: 'image', label: 'Textur', kind: 'asset', default: '' },
      { key: 'plant', label: 'Art', kind: 'choice', default: 'grass', options: options(Object.fromEntries(Object.entries(PLANTS).map(([k, p]) => [k, p.label]))), showIf: (p) => !p.image },
      form('3d', (p) => !!p.image || !!PLANTS[p.plant as string].paint),
      { key: 'tint', label: 'Einfärben', kind: 'bool', default: false, showIf: (p) => !!p.image },
      { ...color(PLANTS.grass.tint!), showIf: (p) => !p.image || !!p.tint },
      // Lässt sich das Bild nach oben fortsetzen, wie bei Zuckerrohr?
      { key: 'stretch', label: 'Fortsetzen', kind: 'bool', default: false, showIf: () => false }, { key: 'hangs', label: 'Hängt', kind: 'bool', default: false, showIf: () => false },
      { key: 'length', label: 'Länge', kind: 'number', default: 3, min: 0.5, max: 12, step: 0.05, unit: 'Blöcke', showIf: (p) => (p.image ? !!p.stretch : !!PLANTS[p.plant as string].tall) },
      { key: 'count', label: 'Anzahl', kind: 'number', default: 1, min: 1, max: 60, step: 1 },
      { key: 'spread', label: 'Streuung', kind: 'number', default: 3, min: 0, max: 40, step: 0.05, unit: 'Blöcke', showIf: (p) => (p.count as number) > 1 },
      { ...seed, showIf: (p) => (p.count as number) > 1 },
      ...surface, glow(), ...glowPixels, ...light(), ...halo, ...OBJECT_LINES,
    ],
  },
  water: {
    label: 'Wasser', scalable: true, initial: { position: [0, 0.6, 0], scale: [14, 0.6, 14] },
    fields: [
      color('#2a78bd'), { key: 'foamColor', label: 'Helle Streifen', kind: 'color', default: '#bfe9ff' },
      percent('foam', 'Menge der Streifen', 45), percent('opacity', 'Deckkraft', 88),
      { key: 'waves', label: 'Wellenhöhe', kind: 'number', default: 1, min: 0, max: 8, step: 0.05, unit: 'px' },
      seed, glow(), ...ground,
    ],
  },
  clouds: {
    label: 'Wolken', scalable: true, initial: { position: [0, 10, -14], scale: [48, 0.8, 30] },
    fields: [
      color('#ffffff'),
      { key: 'style', label: 'Form', kind: 'choice', default: 'flat', options: [{ value: 'flat', label: 'Flache Platten' }, { value: 'puffy', label: 'Aufgetürmt' }] },
      percent('amount', 'Bedeckung', 30), percent('opacity', 'Deckkraft', 100),
      { key: 'size', label: 'Stückgröße', kind: 'number', default: 1.5, min: 0.25, max: 16, step: 0.02, unit: 'Blöcke' },
      seed, glow(0.25), ...ground, ...OBJECT_LINES,
    ],
  },
  moon: {
    label: 'Sonne / Mond', scalable: true, initial: { position: [5, 8, -16], scale: [3, 3, 3] },
    fields: [
      { key: 'phase', label: 'Form', kind: 'choice', default: 'full', options: options(PHASES) },
      { ...color('#e8efff'), label: 'Farbe (Mitte)' }, ...ring(1, 'Innerer Ring', '#fff3a0', 2, 100), ...ring(2, 'Mittlerer Ring', '#ffe14a', 2, 100), ...ring(3, 'Äußerer Ring', '#ffd873', 3, 100), glow(1.1),
      { key: 'thickness', label: 'Dicke', kind: 'number', default: 2, min: 0.1, max: 16, step: 0.05, unit: 'px' },
      ...ground.map((f): Field => ({ ...f, showIf: () => false })), ...halo,
    ],
  },
  effect: {
    label: 'Effekt', scalable: true, initial: { position: [1.5, 0.01, 0] },
    fields: [
      { key: 'kind', label: 'Art', kind: 'choice', default: 'smoke', options: options(Object.fromEntries(Object.entries(EFFECTS).map(([k, e]) => [k, e.label]))) },
      { key: 'style', label: 'Form', kind: 'choice', default: '2d', options: [{ value: '2d', label: 'Flache Pixelbilder (2D)' }, { value: '3d', label: 'Aus Würfeln (3D)' }], showIf: (p) => !!effectOf(p.kind).solid && p.kind !== 'streaks' },
      { key: 'image', label: 'Textur', kind: 'asset', default: '', showIf: sprites },
      { key: 'tint', label: 'Einfärben', kind: 'bool', default: false, showIf: (p) => sprites(p) && !!p.image },
      { ...color(smoke.color), showIf: (p) => !sprites(p) || !p.image || !!p.tint }, { key: 'color2', label: 'Zweite Farbe', kind: 'color', default: smoke.color2, showIf: (p) => !sprites(p) || !p.image || !!p.tint },
      { key: 'count', label: 'Häufigkeit (Anzahl)', kind: 'number', default: smoke.count, min: 1, max: 3000, step: 1 },
      { ...percent('density', 'Dichte', 50), showIf: sprites },
      { ...percent('variance', 'Größenunterschied', 50), showIf: sprites },
      { key: 'size', label: 'Pixelgröße', kind: 'number', default: smoke.size, min: 0.1, max: 16, step: 0.02, unit: 'px' },
      { key: 'spread', label: 'Breite', kind: 'number', default: smoke.spread, min: 0.05, max: 40, step: 0.02, unit: 'Blöcke' },
      { key: 'height', label: 'Höhe', kind: 'number', default: smoke.height, min: 0.05, max: 40, step: 0.02, unit: 'Blöcke' },
      { key: 'length', label: 'Länge', kind: 'number', default: 3, min: 0.1, max: 60, step: 0.05, unit: 'Blöcke', showIf: effect('streaks') },
      { ...percent('opacity', 'Deckkraft', 100), showIf: (p) => sprites(p) || effect('smoke', 'streaks')(p) },
      seed, glow(),
      { key: 'light', label: 'Beleuchtet Umgebung', kind: 'number', default: 0, min: 0, max: 1000, step: 0.2 },
      ...ground.map((f): Field => (f.key === 'castShadow' ? { ...f, showIf: (p) => !sprites(p) } : f)), ...halo, ...OBJECT_LINES,
    ],
  },
  shaft: {
    label: 'Lichtsäule', scalable: true, initial: { position: [0, 0.02, 0], scale: [1.6, 2.4, 1.6] },
    fields: [
      color('#35d6ff'), { key: 'color2', label: 'Farbe oben', kind: 'color', default: '#b8f4ff' },
      { key: 'form', label: 'Form', kind: 'choice', default: 'box', options: [{ value: 'box', label: 'Eckig' }, { value: 'round', label: 'Rund' }] },
      percent('opacity', 'Deckkraft', 70),
      { key: 'glow', label: 'Helligkeit', kind: 'number', default: 1.3, min: 0, max: 10, step: 0.05 },
      { key: 'fade', label: 'Auslaufen nach oben', kind: 'number', default: 45, min: 0, max: 100, step: 1, unit: '%' },
      { key: 'flare', label: 'Weitet sich', kind: 'number', default: 0.15, min: -1, max: 4, step: 0.01 },
      percent('rays', 'Einzelne Strahlen', 0),
      { key: 'steps', label: 'Pixelstufen (0 = weich)', kind: 'number', default: 0, min: 0, max: 40, step: 1 },
      percent('floor', 'Leuchtender Boden', 55),
      { key: 'light', label: 'Beleuchtet Objekte', kind: 'number', default: 2.5, min: 0, max: 40, step: 0.05 },
      { key: 'reach', label: 'Licht reicht nach oben', kind: 'number', default: 1.8, min: 0.1, max: 60, step: 0.05, unit: 'Blöcke' },
      { key: 'around', label: 'Licht reicht zur Seite', kind: 'number', default: 1, min: 0.05, max: 60, step: 0.05, unit: 'Blöcke' },
      { key: 'castShadow', label: 'Wirft echte Schatten', kind: 'bool', default: true },
      seed,
    ],
  },
  plane: {
    label: 'Boden', scalable: true,
    fields: [
      { key: 'catcher', label: 'Nur Schatten zeigen', kind: 'bool', default: false },
      ...[color('#7d8794'), ...ground].map((f): Field => ({ ...f, showIf: (p) => !p.catcher })),
      { key: 'shadowColor', label: 'Schattenfarbe', kind: 'color', default: '#141a2e', showIf: (p) => !!p.catcher },
      { key: 'shadowStrength', label: 'Deckkraft', kind: 'number', default: 0.8, min: 0, max: 1, step: 0.01, showIf: (p) => !!p.catcher },
      percent('flecks', 'Flecken', 0),
      ...[
        { key: 'fleckColor', label: 'Farbe der Flecken', kind: 'color', default: '#a3adb9' }, { key: 'fleckColor2', label: 'Zweite Fleckenfarbe', kind: 'color', default: '#667080' },
        { key: 'fleckSize', label: 'Fleckengröße', kind: 'number', default: 0.3, min: 0.02, max: 10, step: 0.01, unit: 'Blöcke' }, seed,
      ].map((f) => ({ ...f, showIf: (p: Record<string, PropValue>) => (p.flecks as number) > 0 }) as Field),
      ...OBJECT_LINES,
    ],
  },
  stage: { label: 'Studio-Bühne', scalable: true, initial: { position: [0, 0.005, 0], scale: [12, 12, 12] }, fields: [color('#c9ced6'), ...ground, ...OBJECT_LINES] },
  particles: {
    label: 'Partikel', scalable: true, initial: { position: [0, 1.5, 0], scale: [7, 3, 7] },
    fields: [
      { key: 'look', label: 'Art', kind: 'choice', default: 'square', options: options(DRIFTS) },
      { key: 'image', label: 'Textur', kind: 'asset', default: '', showIf: (p) => p.look !== 'cube' },
      { key: 'tint', label: 'Einfärben', kind: 'bool', default: false, showIf: (p) => p.look !== 'cube' && !!p.image },
      color('#ffe2a0'), { key: 'color2', label: 'Zweite Farbe', kind: 'color', default: '#ffffff', showIf: (p) => p.look !== 'cube' }, glow(1.5),
      { key: 'count', label: 'Häufigkeit (Anzahl)', kind: 'number', default: 120, min: 1, max: 5000, step: 1 },
      { ...percent('density', 'Dichte', 50), showIf: (p) => p.look !== 'cube' },
      { key: 'size', label: 'Größe', kind: 'number', default: 0.6, min: 0.05, max: 16, step: 0.05, unit: 'px' },
      seed,
    ],
  },
  sun: {
    label: 'Sonne', scalable: false, isHelper: true, initial: { position: [-3, 6, 5], rotation: [-45, -30, 0] },
    fields: [
      color('#fff9ef'), intensity(4.2, 20), beam, ...shadow,
      { key: 'softness', label: 'Weiche Schatten', kind: 'number', default: 0.4, min: 0, max: 20, step: 0.05, unit: '°' },
    ],
  },
  rim: {
    label: 'Randlicht', scalable: false, isHelper: true, initial: { position: [2.5, 3.5, -4] },
    fields: [
      color('#a8d4ff'), intensity(5, 40),
      { key: 'edge', label: 'Leuchtkante', kind: 'number', default: 1.4, min: 0, max: 4, step: 0.02 },
      { key: 'edgeWidth', label: 'Kantenbreite', kind: 'number', default: 4, min: 0.5, max: 20, step: 0.1, unit: 'px' },
      aim, beam, ...shadow,
      { key: 'softness', label: 'Weiche Schatten', kind: 'number', default: 0.4, min: 0, max: 20, step: 0.05, unit: '°' },
    ],
  },
  point: { label: 'Punktlicht', scalable: false, isHelper: true, fields: [color('#ffd9a0'), intensity(15, 1000), size, ...shadow], initial: { position: [0, 3, 2] } },
  spot: {
    label: 'Spotlicht', scalable: false, isHelper: true, initial: { position: [0, 4, 4], rotation: [-45, 0, 0] },
    fields: [
      color('#ffffff'), intensity(60, 2000),
      { key: 'angle', label: 'Kegelwinkel', kind: 'number', default: 35, min: 1, max: 89, step: 0.5, unit: '°' },
      { key: 'penumbra', label: 'Weicher Rand', kind: 'number', default: 0.2, min: 0, max: 1, step: 0.01 },
      aim, beam, size, ...shadow,
    ],
  },
  camera: {
    label: 'Kamera', scalable: false, isHelper: true, initial: { position: [0, 1.5, 7] },
    fields: [
      FOV,
      { key: 'dof', label: 'Tiefenschärfe', kind: 'bool', default: false },
      { key: 'focusOn', label: 'Scharf auf', kind: 'choice', default: 'face', showIf: (p) => !!p.dof, options: [{ value: 'face', label: 'Gesicht der Figur' }, { value: 'distance', label: 'Feste Entfernung' }] },
      { key: 'focus', label: 'Entfernung', kind: 'number', default: 7, min: 0.1, max: 200, step: 0.02, unit: 'Blöcke', showIf: (p) => !!p.dof && p.focusOn === 'distance' },
      { key: 'aperture', label: 'Blendenöffnung', kind: 'number', default: 0.12, min: 0, max: 2, step: 0.005, unit: 'Blöcke', showIf: (p) => !!p.dof },
    ],
  },
};

/** Sichtfeld der freien Ansicht. Gleiche Grenzen wie bei der Kamera. */
export const VIEW_FOV = { ...FOV, default: 40 };

/** Alles, was sich einzeln hinzufügen lässt. */
export const ADDABLE_TYPES = (Object.keys(NODE_DEFS) as NodeType[]).filter((t) => !['bone', 'model', 'cube'].includes(t));

/** Prüft einen gespeicherten Wert; Unbrauchbares wird zum Standardwert. Verweise auf Bilder prüft project.ts. */
export function readField(f: Field, v: unknown): PropValue {
  switch (f.kind) {
    case 'number': return typeof v === 'number' && Number.isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : f.default;
    case 'color': return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : f.default;
    case 'bool': return typeof v === 'boolean' ? v : f.default;
    case 'choice': return f.options.some((o) => o.value === v) ? (v as PropValue) : f.default;
    case 'text': return typeof v === 'string' ? v.slice(0, f.max) : f.default;
    case 'fixed': return typeof v === 'string' && f.options.includes(v) ? v : f.default;
    case 'pack': return isPackRef(v) ? v : f.default;
    case 'asset': return f.default;
  }
}

export const newId = () => crypto.randomUUID();

export function createNode(type: NodeType, over: Partial<SceneNode> = {}): SceneNode {
  const def = NODE_DEFS[type];
  return {
    id: newId(), type, name: def.label, parent: null, children: [], visible: true, locked: false,
    position: def.initial?.position ?? [0, 0, 0],
    rotation: def.initial?.rotation ?? [0, 0, 0],
    scale: def.initial?.scale ?? [1, 1, 1],
    ...(type === 'blocks' && { cells: {} }),
    ...over,
    props: { ...Object.fromEntries(def.fields.map((f) => [f.key, f.default])), ...over.props },
  };
}

import type { Direction } from './bbmodel';
import type { Field, PropValue } from './nodes';
import { inksOf, lidTone } from './face';
import { placeOn, stackAt, texelOf, VIEWS, type Head, type HeadFace, type View } from './mobHead';
import { rgb, type PixelImage } from './pixels';
import type { Preset } from './preset';

/** Gesichtsausdruck eines Tieres. Gezeichnet wird auf die Flächen seines Kopfes, so wie man sie von vorn und von den Seiten sieht.
 *  Maße in Modellpixeln; bei sehr großen und sehr kleinen Köpfen entsprechend mehr oder weniger. */
export type MobFace = Record<string, PropValue>;
type RGB = number[];

const num = (key: string, label: string, min: number, max: number, step: number, unit: string, def = 0, showIf?: Field['showIf']): Field => ({ key, label, kind: 'number', default: def, min, max, step, unit, showIf });
const mouth = (p: MobFace) => !!p.mouthOn, own = (p: MobFace) => !!p.faceOwn;
const corner = (key: string, label: string): Field => ({ key, label, kind: 'choice', default: 'none', options: [{ value: 'none', label: 'Gerade' }, { value: 'up', label: 'Nach oben' }, { value: 'down', label: 'Nach unten' }], showIf: mouth });
const color = (key: string, label: string, def: string): Field => ({ key, label, kind: 'color', default: def, showIf: own });
export const MOB_EYES: Field[] = [
  num('lookX', 'Blick seitlich', -100, 100, 25, '%'), num('lookY', 'Blick hoch/runter', -50, 50, 25, '%'), num('squint', 'Schielen', -100, 100, 25, '%'),
  num('shutR', 'Lid rechts zu', 0, 100, 25, '%'), num('shutL', 'Lid links zu', 0, 100, 25, '%'), num('eyeTall', 'Augen größer', 0, 2, 0.25, 'px'),
];
export const MOB_BROWS: Field[] = [
  { key: 'browOn', label: 'Brauen zeichnen', kind: 'bool', default: false },
  num('browR', 'Rechts hoch/runter', -1, 2, 0.25, 'px'), num('browL', 'Links hoch/runter', -1, 2, 0.25, 'px'), num('browTilt', 'Böse oder traurig', -100, 100, 25, '%'),
];
export const MOB_MOUTH: Field[] = [
  { key: 'mouthOn', label: 'Mund zeichnen', kind: 'bool', default: false },
  num('mouthWide', 'Breite', 0.5, 8, 0.5, 'px', 3, mouth), num('mouthTall', 'Höhe', 0.25, 4, 0.25, 'px', 0.5, mouth),
  num('mouthSide', 'Seitlich', -3, 3, 0.25, 'px', 0, mouth), num('mouthUp', 'Hoch/runter', -3, 3, 0.25, 'px', 0, mouth),
  { key: 'teeth', label: 'Zähne', kind: 'choice', default: 'none', options: [{ value: 'none', label: 'Keine' }, { value: 'top', label: 'Oben' }, { value: 'both', label: 'Oben und unten' }], showIf: mouth },
  corner('cornerR', 'Winkel rechts'), corner('cornerL', 'Winkel links'),
];
export const MOB_COLORS: Field[] = [
  { key: 'faceOwn', label: 'Eigene Farben', kind: 'bool', default: false },
  color('faceSkin', 'Lider und Haut', '#b57b67'), color('faceWhite', 'Augenweiß', '#ffffff'), color('faceIris', 'Augenfarbe', '#009611'), color('faceMouth', 'Mund', '#4a1d18'), color('faceHair', 'Brauen', '#2f1e12'),
];
/** Gemaltes je Ansicht, vier Felder je Pixel. Zeichen wie bei den Figuren, siehe face.ts. */
const KEY = { right: 'Right', front: 'Front', left: 'Left' } as const;
export const drawKey = (v: View) => `draw${KEY[v]}`, mapKey = (v: View) => `map${KEY[v]}`;
const EXPRESSION = [...MOB_EYES, ...MOB_BROWS, ...MOB_MOUTH], DRAWN = [...VIEWS.map(drawKey), 'drawSize', 'faceInks'];
const DEFAULTS: MobFace = { ...Object.fromEntries(EXPRESSION.map((f) => [f.key, f.default])), ...Object.fromEntries(DRAWN.map((k) => [k, ''])) };

export const mobExpression = (p: MobFace): MobFace => Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, p[k] ?? DEFAULTS[k]]));
export const faceOn = (p: MobFace | undefined): p is MobFace => !!p?.on;
/** Prüft fremde Daten. Unbekanntes fällt weg, Zahlen bleiben in ihren Grenzen. */
export function readMobFace(data: unknown): MobFace | null {
  if (typeof data !== 'object' || !data) return null;
  const from = data as Record<string, unknown>, out: MobFace = {};
  for (const f of [...EXPRESSION, ...MOB_COLORS]) {
    const v = from[f.key];
    if (f.kind === 'number' && Number.isFinite(v)) out[f.key] = Math.min(f.max, Math.max(f.min, v as number));
    else if (f.kind === 'choice' && f.options.some((o) => o.value === v)) out[f.key] = v as string;
    else if (f.kind === 'bool' && typeof v === 'boolean') out[f.key] = v;
    else if (f.kind === 'color' && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out[f.key] = v.toLowerCase();
  }
  const text = (keys: string[], ok: RegExp) => { for (const k of keys) if (typeof from[k] === 'string' && (from[k] as string).length <= 1e5 && ok.test(from[k] as string)) out[k] = from[k] as string; };
  text(VIEWS.map(drawKey), /^[.swpmhlA-Z]+$/); text(VIEWS.map(mapKey), /^[.wpmb]+$/); text(['drawSize', 'mapSize'], /^\d{1,3}(,\d{1,3}){3}$/); text(['faceInks'], /^#[0-9a-f]{6}(,#[0-9a-f]{6}){0,25}$/);
  if (from.on === true) out.on = true;
  return Object.keys(out).length ? out : null;
}
export function readMobExpressions(data: unknown): Preset<MobFace>[] {
  return (Array.isArray(data) ? data : []).flatMap((e) => { const value = typeof e?.name === 'string' && e.name.trim() ? readMobFace(e.value) : null; return value && Object.keys(value).some((k) => k in DEFAULTS) ? [{ name: e.name.trim(), value: mobExpression(value) }] : []; });
}

const face = (name: string, over: MobFace = {}): Preset<MobFace> => ({ name, value: { ...DEFAULTS, ...over } });
/** Große Augen, wandernde Brauen und viel Zahn hinter der Nase. */
export const MOB_EXPRESSIONS: Preset<MobFace>[] = [
  face('Neutral'),
  face('Nachrichten', { eyeTall: 1, browR: 0.5, browL: 0.5, mouthOn: true, mouthWide: 5, mouthTall: 1.5, teeth: 'top' }),
  face('Grinsen', { eyeTall: 0.5, mouthOn: true, mouthWide: 5, mouthTall: 1.5, teeth: 'both', cornerR: 'up', cornerL: 'up' }),
  face('Lachen', { shutR: 100, shutL: 100, browR: 0.5, browL: 0.5, mouthOn: true, mouthWide: 5, mouthTall: 2, teeth: 'top', cornerR: 'up', cornerL: 'up' }),
  face('Schock', { eyeTall: 1.5, browR: 1, browL: 1, browTilt: -50, mouthOn: true, mouthWide: 4, mouthTall: 2.5 }),
  face('Verpeilt', { eyeTall: 1, squint: -100, browR: 1, mouthOn: true, mouthWide: 3, mouthTall: 1, mouthSide: 0.5, teeth: 'top' }),
  face('Skeptisch', { eyeTall: 0.5, shutR: 50, browL: 1.25, browR: -0.25, lookX: 50, mouthOn: true, mouthWide: 3, mouthTall: 0.5, cornerL: 'down' }),
  face('Wütend', { eyeTall: 0.5, browTilt: 100, browR: -0.25, browL: -0.25, mouthOn: true, mouthWide: 5, mouthTall: 1.5, teeth: 'both', cornerR: 'down', cornerL: 'down' }),
  face('Traurig', { eyeTall: 0.5, lookY: -25, browTilt: -100, browR: 0.25, browL: 0.25, mouthOn: true, mouthWide: 3, mouthTall: 0.5, cornerR: 'down', cornerL: 'down' }),
  face('Genervt', { shutR: 50, shutL: 50, lookX: 100, mouthOn: true, mouthWide: 4, mouthTall: 0.5 }),
  face('Zwinkern', { eyeTall: 0.5, shutL: 100, browR: 0.5, mouthOn: true, mouthWide: 4, mouthTall: 1, teeth: 'top', cornerL: 'up' }),
  face('Augen zu', { shutR: 100, shutL: 100 }),
];
export function mirrorMobFace(p: MobFace): MobFace {
  const e = mobExpression(p), size = readSize(p.drawSize), flip = (v: PropValue) => -(v as number) || 0;
  const turned = (v: View) => { const t = e[drawKey(v)] as string, w = size && (v === 'front' ? size[0] : size[2]) * 4; return w ? t.replace(new RegExp(`.{${w}}`, 'g'), (row) => [...row].reverse().join('')) : ''; };
  return { ...e, lookX: flip(e.lookX), mouthSide: flip(e.mouthSide), shutR: e.shutL, shutL: e.shutR, browR: e.browL, browL: e.browR, cornerR: e.cornerL, cornerL: e.cornerR, drawFront: turned('front'), drawRight: turned('left'), drawLeft: turned('right') };
}

/* ---------- Wo Augen, Brauen und Mund sitzen ---------- */
/** Je Tier: Größe der Vorderseite, dann Felder `Art x,y,breit,hoch`. `r` davor = auf der rechten Kopfseite, `@` = Mitte des Mundes.
 *  Gilt für die Hälfte links im Bild und wird gespiegelt, außer bei `!`. Arten: w Augenweiß, p Pupille, b Braue, m Mund. */
const PLACES: Record<string, string> = Object.fromEntries(`
cow: 8x8 p0,3 w1,3 @4,6.5
mooshroom: 8x8 p0,3,2 @4,6.5
pig: 8x8 p0,3 w1,3 @4,6.5
chicken: 4x6 p0,1 @2,3
sheep: 6x6 p0,2 w1,2 @3,5
wolf: 6x6 w0,2 p1,2 @3,5
cat: 5x4 w0,1 p1,1 @2.5,3
ocelot: 5x4 w0,1 p1,1 @2.5,3
horse: 6x5 rw3,1 rp4,1 @3,4
donkey: 6x5 rw3,1 rp4,1 @3,4
mule: 6x5 rw3,1 rp4,1 @3,4
skeleton_horse: 6x5 rp3,1,2 @3,4
zombie_horse: 6x5 rp3,1,2 @3,4
camel: 7x14 rp5,1,2 p0,1 @3.5,5
camel_husk: 7x14 rp5,1,2 p0,1 @3.5,5
llama: 8x18 b1,1,2 p1,2 p2,3 @4,5
trader_llama: 8x18 b1,1,2 p1,2 p2,3 @4,5
goat: 5x7 rp3,2 @2.5,5
rabbit: 5x5 p1,1,1,2 @2.5,4
fox: 8x6 p0,3 w1,3 rw5,3 @4,5
panda: 13x10 w2,4 p3,4 @6.5,8
polar_bear: 7x7 p1,3 @3.5,6
parrot: 2x3 rp1,0
bee: 7x7 p0,3,2,3 w1,3 rp9,3,1,3 @3.5,6
bat: 4x3 p0,1 rw1,1 @2,2
armadillo: 3x5 rp1,2 @1.5,4
sniffer: 13x18 rp7,5,2 @6.5,9
allay: 5x5 p1,2,1,2 @2.5,4
axolotl: 8x5 p0,2 rp4,2 m3,2,2
dolphin: 8x7 rw2,4 rp3,4 @4,5
turtle: 6x5 rw3,2 rp4,2 @3,4
frog: 7x5 p0,1,2 w2,1 rp7,1 @3.5,3
tadpole: 3x2 p0,0 rp2,0 @1.5,1
squid: 12x16 p2,6 w3,6 w2,7,2 @6,10
glow_squid: 12x16 !p1,6,2,2 !p9,7,2,2 @6,11
cod: 2x4 rp1,1 @1,2.5
salmon: 2x4 rp1,1 @1,2.5
tropical_fish: 2x3 rp5,1 @1,2
nautilus: 10x8 rp7,2 rw8,2
zombie_nautilus: 10x8 rp7,2 rw8,2
guardian: 12x12 !w3,5,6,3 !p5,5,2,2 @6,10
elder_guardian: 12x12 !w3,5,6,3 !p5,5,2,2 @6,10
villager: 8x10 b1,5,3 w1,6 p2,6 m2,8,2
zombie_villager: 8x10 b1,5,3 w1,6 p2,6 @4,8
wandering_trader: 8x10 b1,5,3 w1,6 p2,6 @4,8
witch: 8x10 b1,5,3 w1,6 p2,6 m3,8
pillager: 8x10 b0,4,2 b0,5,3 w1,6 p2,6 @4,8
vindicator: 8x10 b0,4,2 b0,5,3 w1,6 p2,6 @4,8
evoker: 8x10 b0,4,2 b0,5,3 w1,6 p2,6 @4,8
illusioner: 8x10 b0,4,2 b0,5,3 w1,6 p2,6 @4,8
iron_golem: 8x10 b0,4,4 p1,5,2,2 @4,8
copper_golem: 8x5 p1,2,2,2 @4,4
snow_golem: 8x8 !p2,1 !p6,2 !m1,4 !m2,5 !m3,6,2 !m5,5,2
vex: 5x5 p0,3,2 @2.5,4
ravager: 16x20 b0,11,8,2 w2,13,2 p4,13,2 @8,16
zombie: 8x8 p1,4,2 @4,6
giant: 8x8 p1,4,2 @4,6
husk: 8x8 p1,4,2 @4,6
frostbite: 8x8 p1,4,2 @4,6
drowned: 8x8 p1,4,2 m2,6,2
creeper: 8x8 p1,2,2,2 m3,4 m2,5,2,2 m2,7
skeleton: 8x8 p1,4,2 m1,6,3
stray: 8x8 p1,4,2 m1,6,3
bogged: 8x8 p1,4,2 m1,6,3
parched: 8x8 p1,4,2 m1,6,3
wither_skeleton: 8x8 p1,4,2 m2,6,2
wither: 8x8 p1,4,2 m2,6,2
spider: 8x8 p0,2,1,2 p1,0 p2,1 p2,3,2,2 rp7,2,1,2 @4,6
cave_spider: 8x8 p0,2,1,2 p1,0 p2,1 p2,3,2,2 rp7,2,1,2 @4,6
enderman: 8x8 w0,4 p1,4 w2,4 @4,6
slime: 8x6 p1,1,2,2 !m4,4
sulfur_cube: 18x18 p2,10,3,3 m8,16
silverfish: 3x2 p0,0 rp1,0
phantom: 7x3 p0,1,2
breeze: 8x8 p0,4,2 p0,5,3 rp4,3,3 rp6,4,2 @4,7
creaking: 6x10 !p0,2,3 !p3,4,3 !m1,7,3
warden: 16x16 @8,12
piglin: 10x8 p2,3 @5,6.5
piglin_brute: 10x8 p2,3 @5,6.5
zombified_piglin: 10x8 !p1,3,2,2 !p7,3 @5,6.5
strider: 16x14 w1,9 p2,9 m3,11,5
blaze: 8x8 w1,3 p2,3 @4,6
ghast: 16x16 p3,5,4 m6,12,2
happy_ghast: 16x16 p3,5,4 m6,12,2
magma_cube: 8x8 p1,2,2,2 @4,5
hoglin: 14x6 @7,4
zoglin: 14x6 @7,4
endermite: 4x3 @2,2
shulker: 6x6 w0,3 p1,3 @3,5
pufferfish: 3x2 @1.5,1
villager_baby: 8x8 b1,4,3 w1,5 p2,5 @4,6.5
zombie_villager_baby: 8x8 b1,4,3 w1,5 p2,5 @4,6.5
ender_dragon: 16x16 p2,4,3 p2,5 p5,5 m4,12,4,2`.trim().split('\n').map((l) => { const i = l.indexOf(':'); return [l.slice(0, i), l.slice(i + 2)]; }));

export interface Spots { map: Record<View, string>; /** Mitte des Mundes, wenn keiner zu sehen ist */ mouth: [number, number] }
const sizes = (h: Head) => [...h.size.front, ...h.size.right].join();
const readSize = (v: unknown) => (typeof v === 'string' && v ? v.split(',').map(Number) : null);
/** Felder der drei Ansichten: selbst markiert, sonst aus der Liste, sonst gesucht. */
export function spotsIn(head: Head, kind: string, p: MobFace = {}): Spots {
  const [w, h] = head.size.front, blank = (v: View) => Array<string>(head.size[v][0] * head.size[v][1]).fill('.'), grid = { right: blank('right'), front: blank('front'), left: blank('left') };
  const list = [`${kind}_baby`, kind].map((k) => PLACES[k]?.split(' ')).find((l) => l?.[0] === `${w}x${h}`), known = !!list;
  let middle: [number, number] | null = null;
  const put = (v: View, ch: string, x: number, y: number) => { const [vw, vh] = head.size[v]; if (x >= 0 && y >= 0 && x < vw && y < vh) grid[v][y * vw + x] = ch; };
  if (known) for (const t of list.slice(1)) {
    const once = t[0] === '!', side = t[0] === 'r', u = once || side ? t.slice(1) : t, [x, y, dx = 1, dy = 1] = u.slice(1).split(',').map(Number);
    if (u[0] === '@') { middle = [x, y]; continue; }
    for (let j = y; j < y + dy; j++) for (let i = x; i < x + dx; i++) {
      put(side ? 'right' : 'front', u[0], i, j);
      if (!once) put(side ? 'left' : 'front', u[0], head.size[side ? 'left' : 'front'][0] - 1 - i, j);
    }
  } else for (const [v, cells] of Object.entries(searchEyes(head)) as [View, [number, string][]][]) for (const [i, ch] of cells) grid[v][i] = ch;
  const map = Object.fromEntries(VIEWS.map((v) => { const mine = p.mapSize === sizes(head) ? (p[mapKey(v)] as string) : ''; return [v, mine?.length === grid[v].length ? mine : grid[v].join('')]; })) as Spots['map'];
  const low = Math.max(-1, ...[...map.front].flatMap((ch, i) => (ch === 'p' || ch === 'w' ? [Math.floor(i / w)] : [])));
  return { map, mouth: middle ?? [w / 2, Math.min(h - 1, low < 0 ? h * 0.7 : low + Math.max(1.5, h * 0.2))] };
}
/** Markiert ein Feld von Hand. Ab dann gilt die eigene Karte aller drei Ansichten. */
export function markSpot(head: Head, spots: Spots, view: View, i: number, ch: string): MobFace {
  return { ...Object.fromEntries(VIEWS.map((v) => [mapKey(v), v === view ? spots.map[v].slice(0, i) + ch + spots.map[v].slice(i + 1) : spots.map[v]])), mapSize: sizes(head) };
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), luma = (c: RGB) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const isWhite = (c: RGB) => luma(c) > 175 && Math.max(...c) - Math.min(...c) < 50;
const average = (l: RGB[]) => [0, 1, 2].map((i) => l.reduce((s, c) => s + c[i], 0) / l.length);
const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const solid = (head: Head, v: View, x: number, y: number, nose = false) => stackAt(head, v, x, y).find((s) => nose || !s.face.nose);
const colorAt = (head: Head, v: View, x: number, y: number): RGB | null => { const s = solid(head, v, x, y); return s ? [...s.face.image.data.subarray(s.texel, s.texel + 3)] : null; };
/** Mittlere Farbe je Pixel, ohne die Nase davor. null = dort ist nichts. */
export function cellColors(head: Head, v: View): (RGB | null)[] {
  const [w, h] = head.size[v];
  return Array.from({ length: w * h }, (_, i) => { const l = [0.3, 0.7].flatMap((a) => [0.3, 0.7].map((b) => colorAt(head, v, (i % w) + a, Math.floor(i / w) + b))).filter((c): c is RGB => !!c); return l.length ? average(l) : null; });
}
/** Für Köpfe ohne Eintrag, etwa Jungtiere: zwei gleiche, auffällige Stellen links und rechts der Mitte. Ist vorn nichts, zählen die Seiten. */
function searchEyes(head: Head): Partial<Record<View, [number, string][]>> {
  const look = (v: View, other: View) => {
    const [w, h] = head.size[v], a = cellColors(head, v), b = v === other ? a : cellColors(head, other), at = (l: typeof a, x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? null : l[y * w + x]);
    const base = a.filter((c): c is RGB => !!c);
    let best: { cells: number[]; twin: number[]; score: number } | null = null;
    if (base.length) for (let dy = 1; dy <= 2; dy++) for (let dx = 1; dx <= 3; dx++) for (let y = 0; y + dy <= h * 0.85; y++) for (let x = 0; x + dx <= (v === other ? w / 2 : w); x++) {
      const spots = Array.from({ length: dx * dy }, (_, n) => [x + (n % dx), y + Math.floor(n / dx)]), mine = spots.map(([i, j]) => at(a, i, j)), twin = spots.map(([i, j]) => at(b, w - 1 - i, j));
      if ([...mine, ...twin].some((c) => !c)) continue;
      const ring: RGB[] = []; for (let j = y - 1; j <= y + dy; j++) for (let i = x - 1; i <= x + dx; i++) { const c = at(a, i, j); if (c && (i < x || j < y || i >= x + dx || j >= y + dy)) ring.push(c); }
      const skin = average(ring.length ? ring : base), odd = (mine as RGB[]).map((c) => Math.min(1, dist(c, skin) / 130)), whites = (mine as RGB[]).filter(isWhite).length, darks = (mine as RGB[]).filter((c) => luma(c) < 60).length;
      const uneven = (mine as RGB[]).reduce((s, c, i) => s + dist(c, twin[i]!), 0) / mine.length / 120, score = Math.min(...odd) + odd.reduce((s, o) => s + o, 0) / odd.length + (whites && darks ? 0.8 : darks === mine.length ? 0.3 : 0) + mine.length * 0.06 - uneven * 1.5 - Math.abs(y / h - 0.4) * 0.5;
      if (score > (best?.score ?? 0.85)) best = { cells: spots.map(([i, j]) => j * w + i), twin: spots.map(([i, j]) => j * w + w - 1 - i), score };
    }
    const kinds = (cells: number[], l: typeof a): [number, string][] => cells.map((i) => [i, isWhite(l[i]!) && cells.some((j) => !isWhite(l[j]!)) ? 'w' : 'p']);
    return best && { score: best.score, mine: kinds(best.cells, a), twin: kinds(best.twin, b) };
  };
  const front = look('front', 'front'), side = look('right', 'left');
  if (front && (!side || front.score + 0.25 >= side.score)) return { front: [...front.mine, ...front.twin] };
  return side ? { right: side.mine, left: side.twin } : {};
}

/* ---------- Zeichnen ---------- */
/** Gemaltes passt sich einem anderen Kopf an: mittig, und von oben gezählt. */
function fitted(text: string, from: [number, number], [w, h]: [number, number]): string {
  const [fw, fh] = from.map((n) => n * 4), tw = w * 4, th = h * 4;
  if (!text || text.length !== fw * fh) return '';
  if (fw === tw && fh === th) return text;
  const dx = Math.round((fw - tw) / 2), dy = Math.round((fh - th) / 2);
  return Array.from({ length: tw * th }, (_, i) => { const x = (i % tw) + dx, y = Math.floor(i / tw) + dy; return x < 0 || y < 0 || x >= fw || y >= fh ? '.' : text[y * fw + x]; }).join('');
}
export function drawingIn(head: Head, v: View, p: MobFace): string {
  const s = readSize(p.drawSize), text = s ? fitted((p[drawKey(v)] as string) ?? '', v === 'front' ? [s[0], s[1]] : [s[2], s[3]], head.size[v]) : '';
  return text || '.'.repeat(head.size[v][0] * head.size[v][1] * 16);
}
/** Gemaltes einer Ansicht ersetzen; die anderen gehen mit auf die Größe dieses Kopfes. */
export const withDrawing = (head: Head, p: MobFace, view: View, text: string): MobFace => ({ ...Object.fromEntries(VIEWS.map((v) => { const t = v === view ? text : drawingIn(head, v, p); return [drawKey(v), /[^.]/.test(t) ? t : '']; })), drawSize: sizes(head) });
/** Felder über den Augen einer Ansicht. `half` nimmt nur die Bildhälfte: 0 links, 1 rechts. */
export const eyeFields = (head: Head, map: string, v: View, half?: 0 | 1): number[] => { const w = head.size[v][0]; return [...map].flatMap((ch, i) => ((ch === 'w' || ch === 'p') && (half === undefined || ((i % w) + 0.5 > w / 2 ? 1 : 0) === half) ? Array.from({ length: 16 }, (_, n) => (Math.floor(i / w) * 4 + (n >> 2)) * w * 4 + (i % w) * 4 + (n % 4)) : [])); };

export interface FaceColors { skin: RGB; white: RGB; iris: RGB; mouth: RGB; hair: RGB }
/** Die am Kopf gefundenen Farben. */
export function mobColors(head: Head, { map }: Spots): FaceColors {
  const all = VIEWS.map((v) => cellColors(head, v)), of = (ch: string) => { const l = VIEWS.flatMap((v, k) => [...map[v]].flatMap((c, i) => (c === ch && all[k][i] ? [all[k][i]!] : []))); return l.length ? average(l) : null; };
  const plain = all[1].filter((c, i): c is RGB => !!c && map.front[i] === '.'), skin = plain.length ? plain.reduce((a, b) => (plain.filter((c) => dist(c, b) < 30).length > plain.filter((c) => dist(c, a) < 30).length ? b : a)) : [150, 120, 100], white = of('w');
  return { skin, white: white && luma(white) > 120 ? white : [240, 238, 236], iris: of('p') ?? [30, 28, 32], mouth: of('m') ?? skin.map((v) => v * 0.45), hair: of('b') ?? skin.map((v) => v * 0.35) };
}
export const mobColorProps = (c: FaceColors): MobFace => ({ faceSkin: hex(c.skin), faceWhite: hex(c.white), faceIris: hex(c.iris), faceMouth: hex(c.mouth), faceHair: hex(c.hair) });

/** 1 = hinter der Nase, 2 = dort, aber auf der leuchtenden Schicht, 3 = gemalt, auch auf der Nase */
type Layer = 1 | 2 | 3;
interface Canvas { w: number; h: number; rgb: Uint8ClampedArray; layer: Uint8Array }
const quarter = (v: number) => Math.round(v * 4) / 4;

function paintView(head: Head, v: View, spots: Spots, p: MobFace, colors: FaceColors): Canvas {
  const e = mobExpression(p), n = (k: string) => e[k] as number, [W, H] = head.size[v], F = head.fine, w = W * F, h = H * F, map = spots.map[v];
  const out: Canvas = { w, h, rgb: new Uint8ClampedArray(w * h * 3), layer: new Uint8Array(w * h) };
  // Große Köpfe bekommen größere Züge, kleine kleinere.
  const unit = W <= 4 ? 0.5 : W <= 6 ? 0.75 : W <= 11 ? 1 : W <= 16 ? 1.5 : 2, custom = (k: string) => (p.faceOwn && typeof p[k] === 'string' ? rgb(p[k] as string) : null);
  const white = custom('faceWhite'), iris = custom('faceIris'), hair = custom('faceHair');
  type Paint = (x: number, y: number) => { color: RGB; layer?: Layer } | null;
  const fill = (x0: number, x1: number, y0: number, y1: number, paint: Paint) => {
    const [a, b, c, d] = [x0, x1, y0, y1].map((q) => Math.round(quarter(q) * F));
    for (let j = Math.max(0, c); j < Math.min(h, d); j++) for (let i = Math.max(0, a); i < Math.min(w, b); i++) { const s = paint((i + 0.5) / F, (j + 0.5) / F); if (s) { out.rgb.set(s.color, (j * w + i) * 3); out.layer[j * w + i] = s.layer ?? 1; } }
  };
  const kind = (x: number, y: number) => map[Math.min(H - 1, Math.floor(y)) * W + Math.min(W - 1, Math.floor(x))] ?? '.';
  const gone = (ch: string) => ch === 'w' || ch === 'p' || ch === 'b' || (ch === 'm' && !!e.mouthOn);
  /** Haut unter dem, was sich bewegt: aus den Nachbarn, damit die Schattierung weiterläuft. */
  const cells = cellColors(head, v), skin = cells.map((c, i) => (map[i] === '.' ? c : null)), tone = colors.skin;
  for (let round = 0; round < W + H && skin.some((c, i) => !c && map[i] !== '.'); round++) {
    const next = [...skin];
    skin.forEach((c, i) => { if (c || map[i] === '.') return; const x = i % W, near = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i + W, i - W].map((j) => skin[j]).filter((q): q is RGB => !!q); const close = near.filter((q) => dist(q, tone) < 110); if (near.length) next[i] = average(close.length ? close : near); });
    next.forEach((c, i) => { skin[i] = c; });
  }
  const skinAt = (x: number, y: number): RGB => custom('faceSkin') ?? skin[Math.min(H - 1, Math.max(0, Math.floor(y))) * W + Math.min(W - 1, Math.max(0, Math.floor(x)))] ?? tone;
  const copy = (x: number, y: number, own: RGB | null = null) => { const s = solid(head, v, x, y); return s ? { color: own ?? [...s.face.image.data.subarray(s.texel, s.texel + 3)], layer: (s.face.lit ? 2 : 1) as Layer } : null; };
  /** Augen an eigenen Würfeln sitzen nicht genau im Raster. */
  const loose = (x: number, y: number) => [[0, 0], [-0.4, 0], [0.4, 0], [0, -0.4], [0, 0.4]].some(([a, b]) => gone(kind(Math.max(0, x + a), Math.max(0, y + b))));
  fill(0, W, 0, H, (x, y) => (gone(kind(x, y)) || (head.faces[v].some((f) => f.part && placeOn(f, x, y)) && solid(head, v, x, y)?.face.part && loose(x, y)) ? { color: skinAt(x, y) } : null));

  // Zusammenhängende Felder sind ein Auge. Spinnen haben mehrere je Seite.
  interface Box { x0: number; x1: number; y0: number; y1: number; cells: { ch: string; x: number; y: number }[] }
  const eyes: Box[] = [], seen = new Set<number>(), half = (x: number) => (v !== 'front' ? (v === 'right' ? 0 : 1) : x + 0.5 > W / 2 ? 1 : 0), lone = v === 'front' && [...map].some((ch, i) => (ch === 'w' || ch === 'p') && W % 2 === 0 && i % W === W / 2 - 1 && /[wp]/.test(map[i + 1])) && !/b/.test(map);
  for (let i = 0; i < map.length; i++) if (/[wp]/.test(map[i]) && !seen.has(i)) {
    const list: Box['cells'] = [], todo = [i]; seen.add(i);
    while (todo.length) { const c = todo.pop()!, x = c % W, y = Math.floor(c / W); list.push({ ch: map[c], x, y }); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (y + b) * W + x + a; if (x + a >= 0 && x + a < W && /[wp]/.test(map[q] ?? '') && !seen.has(q) && (lone || half(x + a) === half(x))) { seen.add(q); todo.push(q); } } }
    eyes.push({ cells: list, x0: Math.min(...list.map((c) => c.x)), x1: Math.max(...list.map((c) => c.x)) + 1, y0: Math.min(...list.map((c) => c.y)), y1: Math.max(...list.map((c) => c.y)) + 1 });
  }
  const tall = n('eyeTall') * unit;
  for (const eye of eyes) {
    const whites = eye.cells.filter((c) => c.ch === 'w'), pupils = eye.cells.filter((c) => c.ch === 'p'), clip = whites.length > 0 && pupils.length > 0, side = half((eye.x0 + eye.x1 - 1) / 2), top = eye.y0 - tall;
    // Größere Augen wachsen nach oben, die oberste Zeile wird dabei höher.
    const row = (y: number) => (y < eye.y0 ? eye.y0 + 0.5 : y);
    if (whites.length) fill(eye.x0, eye.x1, top, eye.y1, (x, y) => {
      const at = kind(x, row(y));
      if (!/[wp]/.test(at)) return null;
      const near = at === 'w' ? null : whites.reduce((a, b) => (Math.abs(b.x + 0.5 - x) + Math.abs(b.y + 0.5 - row(y)) * 1.5 < Math.abs(a.x + 0.5 - x) + Math.abs(a.y + 0.5 - row(y)) * 1.5 ? b : a));
      return near ? copy(near.x + 0.5, near.y + 0.5, white) : copy(x, row(y), white);
    });
    if (pupils.length) {
      const q = { x0: Math.min(...pupils.map((c) => c.x)), x1: Math.max(...pupils.map((c) => c.x)) + 1, y0: Math.min(...pupils.map((c) => c.y)), y1: Math.max(...pupils.map((c) => c.y)) + 1 };
      const sx = Math.min(1, Math.max(-1, n('lookX') / 100 + (lone ? 0 : (side ? -1 : 1) * n('squint') / 100))), sy = -n('lookY') / 100;
      const dx = quarter(clip ? sx * (sx > 0 ? eye.x1 - q.x1 : q.x0 - eye.x0) : sx * 0.5 * unit), dy = quarter(clip ? sy * (q.y1 - q.y0 + tall) : sy * unit), lim = clip ? { ...eye, y0: top } : { x0: 0, x1: W, y0: 0, y1: H };
      for (const c of pupils) { const first = c.y === eye.y0 ? tall : 0; fill(Math.max(lim.x0, c.x + dx), Math.min(lim.x1, c.x + 1 + dx), Math.max(lim.y0, c.y - first + dy), Math.min(lim.y1, c.y + 1 + dy), (x, y) => copy(Math.min(c.x + 0.99, Math.max(c.x + 0.01, x - dx)), Math.max(c.y + 0.01, Math.min(c.y + 0.99, y - dy)), iris)); }
    }
    const shut = n(side ? 'shutL' : 'shutR') / 100, end = shut >= 1 ? eye.y1 : top + quarter((eye.y1 - top) * shut), lash = Math.max(0.25, 0.25 * unit);
    if (shut > 0) fill(eye.x0 - (clip ? 0 : Math.abs(n('lookX')) > 0 ? 0.5 * unit : 0), eye.x1 + (clip ? 0 : Math.abs(n('lookX')) > 0 ? 0.5 * unit : 0), top - (clip ? 0 : Math.max(0, n('lookY') / 100) * unit), end, (x, y) => ({ color: lidTone(skinAt(x, Math.max(0, row(y))), y > end - lash) }));
  }

  /** Brauen wandern mit größeren Augen nach oben. Geneigt werden sie Viertelpixel für Viertelpixel. */
  const brow = [...map].flatMap((ch, i) => (ch === 'b' ? [{ x: i % W, y: Math.floor(i / W) }] : [])), lift = (x: number) => { const s = v === 'front' ? (x > W / 2 ? 1 : 0) : v === 'left' ? 1 : 0, inner = v === 'front' ? 1 - Math.abs(x - W / 2) / (W / 2) : v === 'right' ? x / W : 1 - x / W; return tall + (n(s ? 'browL' : 'browR') - (n('browTilt') / 100) * (inner - 0.5) * 1.5) * unit; };
  const strip = (x0: number, x1: number, y0: number, y1: number, paint: Paint) => { for (let x = x0; x < x1 - 1e-6; x += 0.25) { const up = quarter(lift(x + 0.125)); fill(x, x + 0.25, y0 - up, y1 - up, (a, b) => paint(a, b + up)); } };
  if (brow.length) for (const c of brow) strip(c.x, c.x + 1, c.y, c.y + 1, (x, y) => copy(Math.min(c.x + 0.99, Math.max(c.x + 0.01, x)), Math.min(c.y + 0.99, Math.max(c.y + 0.01, y)), hair));
  else if (e.browOn) for (const eye of eyes) strip(Math.max(0, eye.x0 - 0.25 * unit), Math.min(W, eye.x1 + 0.25 * unit), eye.y0 - unit, eye.y0 - 0.5 * unit, () => ({ color: hair ?? colors.hair }));

  if (v === 'front' && e.mouthOn) {
    const m = [...map].flatMap((ch, i) => (ch === 'm' ? [[i % W, Math.floor(i / W)]] : [])), wide = Math.min(W, n('mouthWide') * unit), room = Math.min(H * 0.6, n('mouthTall') * unit);
    const cx = m.length ? (Math.min(...m.map((c) => c[0])) + Math.max(...m.map((c) => c[0])) + 1) / 2 : spots.mouth[0], want = (m.length ? Math.min(...m.map((c) => c[1])) : spots.mouth[1]) - n('mouthUp') * unit;
    const x0 = quarter(cx - wide / 2 + n('mouthSide') * unit), x1 = x0 + wide;
    // Am Kinn bleibt ein Rand, ein großer Mund rückt dafür hoch, aber nie über die Augen.
    const below = Math.max(0, ...eyes.filter((q) => q.y1 <= H - 0.5 && q.x1 > x0 && q.x0 < x1).map((q) => q.y1)), y0 = quarter(Math.max(below, Math.min(want, H - 0.25 - room))), high = Math.max(0.25, Math.min(room, H - y0)), y1 = y0 + high;
    const open = high > 0.5 * unit, line = custom('faceMouth') ?? colors.mouth, inside = custom('faceMouth') ?? (luma(line) > 110 ? [70, 26, 24] : line.map((c, i) => c * 0.55 + [58, 18, 18][i] * 0.45)), bone = custom('faceWhite') ?? [244, 240, 228], lit = (x: number, y: number): Layer => (m.length && solid(head, v, m[0][0] + 0.5, m[0][1] + 0.5)?.face.lit && !open && x >= 0 && y >= 0 ? 2 : 1);
    fill(x0, x1, y0, y1, (x, y) => ({ color: open || e.teeth !== 'none' ? inside : line, layer: lit(x, y) }));
    if (e.teeth !== 'none' && high >= 0.5) {
      const both = e.teeth === 'both', size = quarter(both ? Math.max(0.25, (high - 0.25) / 2) : Math.max(0.25, Math.min(unit, high / 2))), step = Math.max(0.5, unit);
      const tooth: Paint = (x) => ((((x - x0) % step) + step) % step > step - 0.25 && x < x1 - 0.3 ? null : { color: bone });
      fill(x0 + 0.25, x1 - 0.25, y0, y0 + size, tooth);
      if (both) fill(x0 + 0.25, x1 - 0.25, y1 - size, y1, tooth);
    }
    const bit = 0.5 * unit;
    for (const [key, x] of [['cornerR', x0 - bit], ['cornerL', x1]] as const) if (e[key] !== 'none') { const y = e[key] === 'up' ? y0 - bit / 2 : y1 - bit / 2; fill(x, x + bit, y, y + bit, () => ({ color: open || e.teeth !== 'none' ? inside : line })); }
  }

  const drawing = drawingIn(head, v, p);
  if (/[^.]/.test(drawing)) {
    const inks = inksOf(p).map(rgb), dw = W * 4;
    fill(0, W, 0, H, (x, y) => {
      const i = Math.floor(y * 4) * dw + Math.floor(x * 4), ch = drawing[i];
      if (ch === '.') return null;
      const c = ch === 's' ? skinAt(x, y) : ch === 'w' ? white ?? colors.white : ch === 'p' ? iris ?? colors.iris : ch === 'm' ? custom('faceMouth') ?? colors.mouth : ch === 'h' ? hair ?? colors.hair : ch === 'l' ? lidTone(skinAt(x, y), drawing[i + dw] !== 'l') : inks[ch.charCodeAt(0) - 65];
      return c ? { color: c, layer: 3 } : null;
    });
  }
  return out;
}

export interface MobFaceArt { /** Neue Bilder der Flächen, je Würfel */ faces: Map<string, Partial<Record<Direction, PixelImage>>>; /** Ansicht mit Nase davor */ views: Record<View, PixelImage> }
/** Zeichnet den Ausdruck auf den Kopf. Jede betroffene Fläche bekommt ein eigenes Bild, die Texturen des Projekts bleiben unberührt. */
export function buildMobFace(head: Head, kind: string, p: MobFace, only?: View): MobFaceArt {
  const spots = spotsIn(head, kind, p), colors = mobColors(head, spots), F = head.fine, faces: MobFaceArt['faces'] = new Map(), views = {} as MobFaceArt['views'];
  for (const v of only ? [only] : VIEWS) {
    const art = paintView(head, v, spots, p, colors), { w, h } = art, over = new Map<HeadFace, Uint8ClampedArray>(), seen = new Uint8ClampedArray(w * h * 4);
    const put = (f: HeadFace, i: number, c: ArrayLike<number>, alpha: number) => { let o = over.get(f); if (!o) { o = new Uint8ClampedArray(w * h * 5); over.set(f, o); } o.set([c[0], c[1], c[2], alpha, 1], i * 5); };
    for (let i = 0; i < w * h; i++) {
      const x = ((i % w) + 0.5) / F, y = (Math.floor(i / w) + 0.5) / F, stack = stackAt(head, v, x, y), layer = art.layer[i], top = stack[0];
      if (top) { const d = top.face.image.data; seen.set([d[top.texel], d[top.texel + 1], d[top.texel + 2], 255], i * 4); }
      if (!layer || !top) continue;
      const c = art.rgb.subarray(i * 3, i * 3 + 3), usable = stack.filter((s) => layer === 3 || !s.face.nose), base = usable.find((s) => !s.face.lit) ?? usable[0];
      if (!base) continue;
      const glowing = layer === 2 ? head.faces[v].find((f) => f.lit && placeOn(f, x, y)) : undefined;
      for (const s of usable) if (s.face.lit && s.face !== glowing && s !== base) put(s.face, i, c, 0);
      put(glowing ?? base.face, i, c, 255);
      if (layer === 3 || !top.face.nose) seen.set([c[0], c[1], c[2], 255], i * 4);
    }
    views[v] = { width: w, height: h, data: seen };
    for (const [f, o] of over) {
      const iw = Math.max(1, Math.round(Math.hypot(...f.s) * F)), ih = Math.max(1, Math.round(Math.hypot(...f.t) * F)), data = new Uint8ClampedArray(iw * ih * 4), src = f.image;
      for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) {
        const s = (i + 0.5) / iw, t = (j + 0.5) / ih, x = Math.floor((f.at[0] + s * f.s[0] + t * f.t[0]) * F), y = Math.floor((f.at[1] + s * f.s[1] + t * f.t[1]) * F), k = (y * w + x) * 5;
        if (x >= 0 && y >= 0 && x < w && y < h && o[k + 4]) data.set(o.subarray(k, k + 4), (j * iw + i) * 4);
        else { const q = texelOf(f, [s, t]); data.set(src.data.subarray(q, q + 4), (j * iw + i) * 4); }
      }
      faces.set(f.cube, { ...faces.get(f.cube), [f.side]: { width: iw, height: ih, data } });
    }
  }
  return { faces, views };
}

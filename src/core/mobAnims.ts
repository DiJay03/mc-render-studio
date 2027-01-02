import { around, dice, P, spray, throwOne, type Puff } from './mobFx';
import type { State } from './mobModels';
import type { Mob } from './mobs';
import type { Vec3 } from './nodes';
import type { Pose } from './shapes';

/** Was zu einem Zeitpunkt einer Animation gilt. */
export interface Frame {
  /** Werte für die Bewegung, wie sie das Spiel setzt */ state?: State;
  /** Anderes Aussehen: Wesenswerte, Kleidung, Hauptbild */ v?: Mob['v']; wear?: Mob['wear']; tex?: string;
  /** Verschiebt, dreht oder staucht den ganzen Körper. Nach vorn zeigt −z. */ warp?: (p: Pose) => Pose;
  /** Rot wie bei einem Treffer */ hurt?: boolean;
  /** Weißes Aufblitzen 0–1 */ flash?: number;
  /** Anteil, der sich schon aufgelöst hat */ fade?: number;
  /** Deckkraft leuchtender Schichten nach Name */ glow?: Record<string, number>;
  /** Länge eines Wächterstrahls in Blöcken */ beam?: number;
  /** Block in der Hand */ flower?: boolean;
}
export interface Anim {
  id: string; label: string; /** Dauer in Ticks, 20 sind eine Sekunde */ length: number; loop?: boolean;
  /** Geht auch ohne die Bewegungen aus der Minecraft-Datei */ plain?: boolean;
  /** Nur für erwachsene oder junge Tiere */ age?: 'adult' | 'baby';
  /** Wirbelt Stücke vom Boden auf */ ground?: boolean;
  at: (t: number, m: Mob) => Frame; fx?: (t: number, m: Mob) => Puff[];
}

/* ---------- Maße: Breite und Höhe in Blöcken ---------- */
const SIZE: Record<string, [number, number]> = {};
for (const e of ('cow .9 1.4,mooshroom .9 1.4,pig .9 .9,chicken .4 .7,sheep .9 1.3,wolf .6 .85,cat .6 .7,ocelot .6 .7,horse 1.4 1.6,donkey 1.4 1.5,mule 1.4 1.6,skeleton_horse 1.4 1.6,zombie_horse 1.4 1.6,camel 1.7 2.375,camel_husk 1.7 2.375,llama .9 1.87,trader_llama .9 1.87,goat .9 1.3,rabbit .4 .5,fox .6 .7,panda 1.3 1.25,polar_bear 1.4 1.4,parrot .5 .9,bee .7 .6,bat .5 .9,armadillo .7 .65,sniffer 1.9 1.75,allay .35 .6,axolotl .75 .42,dolphin .9 .6,turtle 1.2 .4,frog .5 .5,tadpole .4 .3,squid .8 .8,glow_squid .8 .8,cod .5 .3,salmon .7 .4,tropical_fish .5 .4,pufferfish .7 .7,nautilus .9 .95,zombie_nautilus .9 .95,guardian .85 .85,elder_guardian 2 2,iron_golem 1.4 2.7,copper_golem .5 1,snow_golem .7 1.9,vex .4 .8,ravager 1.95 2.2,creeper .6 1.7,spider 1.4 .9,cave_spider .7 .5,enderman .6 2.9,silverfish .4 .3,endermite .4 .3,phantom .9 .5,breeze .6 1.77,creaking .9 2.7,warden .9 2.9,giant 3.6 12,hoglin 1.4 1.4,zoglin 1.4 1.4,strider .9 1.7,blaze .6 1.8,ghast 4 4,happy_ghast 4 4,wither_skeleton .7 2.4,wither .9 3.5,shulker 1 1,ender_dragon 8 4,boat 1.4 .55,end_crystal 1.5 2,tnt 1 1').split(',')) { const [id, w, h] = e.split(' '); SIZE[id] = [Number(w), Number(h)]; }
export function sizeOf(m: Mob): [number, number] {
  if (/^(slime|magma_cube|sulfur_cube)$/.test(m.id)) { const s = 0.52 * Number(m.v?.size ?? 1); return [s, s]; }
  const [w, h] = SIZE[m.id] ?? [0.6, 1.95], k = m.baby ? 0.5 : 1;
  return [w * k, h * k];
}

/* ---------- Bausteine ---------- */
const TAU = Math.PI * 2, clamp = (n: number) => Math.min(1, Math.max(0, n)), bump = (t: number, len: number) => Math.sin(clamp(t / len) * Math.PI), ease = (t: number, len: number) => { const k = clamp(t / len); return k * k * (3 - 2 * k); };
/** Nähert sich wie im Spiel jeden Tick um einen festen Schritt an. */
const ramp = (t: number, step: number, from = 0) => clamp((t - from) * step);
const GONE = (p: Pose) => p.scale(0.0001);
/** Eine fertige Bewegung aus der Minecraft-Datei. Ihre Uhr läuft ab 0. */
const key = (id: string, label: string, length: number, field: string, more: Partial<Anim> & { state?: State } = {}): Anim => { const { state, ...rest } = more; return { id, label, length, at: (t) => ({ state: { ...state, [field]: 'start', ageInTicks: t } }), ...rest }; };
/** Eine gerechnete Bewegung: `state` je Tick. */
const calc = (id: string, label: string, length: number, state: (t: number, m: Mob) => State, more: Partial<Anim> = {}): Anim => ({ id, label, length, at: (t, m) => ({ state: { ageInTicks: t, ...state(t, m) } }), ...more });
const stroll = (t: number, speed = 0.7): State => ({ walkAnimationSpeed: speed, walkAnimationPos: t * speed, ageInTicks: t });
const walk = (speed = 0.7, more: Partial<Anim> = {}, label = 'Gehen'): Anim => calc('walk', label, Math.round(18.86 / speed), (t) => stroll(t, speed), { loop: true, ...more });
const look: Anim = calc('look', 'Umsehen', 80, (t) => ({ yRot: 50 * Math.sin((t / 80) * TAU), xRot: 12 * Math.sin((t / 80) * TAU * 2) }), { loop: true });
/** Für alles, was atmet, schwebt oder zappelt */
const idle = (label: string, length: number, more: Partial<Anim> = {}): Anim => calc('idle', label, length, () => ({}), { loop: true, ...more });
const shiver = (label: string): Anim => ({ id: 'shiver', label, length: 20, loop: true, plain: true, at: (t) => ({ state: { ageInTicks: t }, warp: (p) => p.y(Math.cos(Math.floor(t) * 3.25) * Math.PI * 0.4 * 2) }) });
const swingAt = (t: number, len = 6): State => ({ swingAnimation: clamp(t / len) * 0.999, currentSwing: '%swing', ageInTicks: t });
const hit = (label = 'Zuschlagen', more: State = {}, wear?: Mob['wear']): Anim => ({ id: 'attack', label, length: 8, at: (t, m) => ({ state: { ...swingAt(t), ...more }, ...(wear && !m.wear?.main && { wear }) }) });

const flip = (id: string) => (/^(spider|cave_spider|silverfish|endermite)$/.test(id) ? 180 : 90);
const hurt: Anim = { id: 'hurt', label: 'Getroffen', length: 10, plain: true, at: (t) => ({ state: { walkAnimationSpeed: 1.5 * (1 - t / 10), walkAnimationPos: t * 1.5, ageInTicks: t }, hurt: t < 9.9 }) };
const die: Anim = {
  id: 'die', label: 'Sterben', length: 42, plain: true,
  at: (t, m) => (t >= 20 ? { warp: GONE } : { hurt: true, warp: (p) => p.z(Math.min(1, Math.sqrt(Math.max(0, ((t - 1) / 20) * 1.6))) * flip(m.id)) }),
  fx: (t, m) => { const [w, h] = sizeOf(m); return spray(t, 20, 20, 20, (r) => P.poof(r, around(r, w * 2, h)), 3); },
};
const puffs = (id: string, label: string, kind: 'heart' | 'angry' | 'happy', length = 50): Anim => ({ id, label, length, loop: true, plain: true, at: (t) => ({ state: { ageInTicks: t } }), fx: (t, m) => { const [w, h] = sizeOf(m); return spray(t + length, 0, 999, kind === 'heart' ? 0.14 : 0.25, (r) => P[kind](r, around(r, w * 2, h, kind === 'heart' ? 0.5 * h + 0.3 : h * 0.5 + 0.3)), 5); } });
const love = puffs('love', 'Verliebt', 'heart');
const notes = (t: number, m: Mob) => { const [w, h] = sizeOf(m); return spray(t + 60, 0, 999, 0.12, (r) => P.note(r, around(r, w * 1.4, 0.1, h + 0.25)), 8); };

const GROUNDS: Record<string, string> = { grass_block: 'dirt', snow_block: 'snow', podzol: 'dirt' };
const soil = (m: Mob) => { const g = String(m.v?.ground ?? 'deepslate'); return `block/${GROUNDS[g] ?? g}`; };
/** Stücke vom Boden rund um eine Stelle */
const dust = (t: number, from: number, to: number, per: number, m: Mob, w = 1.4, at: Vec3 = [0, 0.05, 0], seed = 11) => spray(t, from, to, per, (r) => { const [x, y, z] = around(r, w, 0.05); return P.block(soil(m), r, [at[0] + x, at[1] + y, at[2] + z]); }, seed, 40);
const jump = (label: string, goo?: (r: () => number, p: Vec3, m: Mob) => ReturnType<typeof P.smoke>): Anim => ({
  id: 'jump', label, length: 24, loop: true, plain: true,
  at: (t, m) => { const s = Number(m.v?.size ?? 1), squish = t < 4 ? -0.5 * bump(t, 8) : t < 18 ? bump(t - 4, 14) * 0.9 : -0.5 * bump(t - 18, 6), by = squish / (s * 0.5 + 1), w = 1 / (by + 1), lift = t > 4 && t < 18 ? Math.sin(((t - 4) / 14) * Math.PI) * (0.7 + s * 0.1) : 0; return { state: { squish: Math.max(0, squish), ageInTicks: t }, warp: (p) => p.move(0, lift, 0).scale(w, 1 / w, w) }; },
  fx: goo && ((t, m) => { const [w] = sizeOf(m); return spray(t, 18, 18, Number(m.v?.size ?? 1) * 8, (r) => { const a = r() * TAU, d = (r() * 0.5 + 0.5) * w * 0.5; return goo(r, [Math.sin(a) * d, 0.05, Math.cos(a) * d], m); }, 4); }),
});
const shoot: Anim = { id: 'shoot', label: 'Bogen spannen', length: 24, at: (t, m) => ({ state: { isAggressive: 1, isHoldingBow: 1, rightArmPose: '@BOW_AND_ARROW', isUsingItem: 1, ticksUsingItem: t, ageInTicks: t }, wear: { main: { ...(/bow$/.test(m.wear?.main?.id ?? '') ? m.wear!.main! : { id: 'bow' }), use: t } } }) };
const charge = (pose: string, extra: State = {}): Anim => ({ id: 'charge', label: 'Armbrust spannen', length: 30, at: (t) => ({ state: { [pose]: t < 25 ? '@CROSSBOW_CHARGE' : '@CROSSBOW_HOLD', maxCrossbowChargeDuration: 25, maxCrossbowChageDuration: 25, ticksUsingItem: Math.min(25, t), ageInTicks: t, ...extra }, wear: { main: { id: 'crossbow', ...(t < 25 ? { use: t } : { loaded: true }) } } }) });
const spell = (label: string, color: Vec3, more: State = {}): Anim => calc('spell', label, 60, () => ({ armPose: '@SPELLCASTING', isCastingSpell: 1, ...more }), {
  loop: true, fx: (t) => spray(t + 60, 0, 999, 2, (r, k) => { const a = Math.cos(k * 0.6662) * 0.25, side = r() < 0.5 ? -1 : 1; return P.spell(r, [side * 0.6 * Math.cos(a), 1.8, side * 0.6 * Math.sin(a)], color); }, 6),
});
const fly = (field: string, label: string, length: number, per: number): Anim => calc('fly', label, length, (t) => ({ [field]: t * per }), { loop: true });
const smoky = (t: number, m: Mob, per = 1, big = 2.5) => { const [w, h] = sizeOf(m); return spray(t + 60, 0, 999, per, (r) => P.smoke(r, around(r, w * 1.4, h), big), 7); };

/* ---------- Gruppen ---------- */
const EQUINE: Anim[] = [
  walk(0.9), look,
  calc('eat', 'Grasen', 50, (t) => ({ eatAnimation: t < 38 ? ease(t, 10) : 1 - ease(t - 38, 12), feedingAnimation: t > 8 && t < 38 ? (Math.sin(t * 1.1) + 1) / 2 : 0 })),
  calc('rear', 'Aufbäumen', 30, (t) => ({ standAnimation: t < 20 ? ease(t, 8) : 1 - ease(t - 20, 10) })),
  calc('tail', 'Mit dem Schweif schlagen', 20, () => ({ animateTail: 1 }), { loop: true }),
];
const CAMELS: Anim[] = [walk(0.9), look, key('sit', 'Hinsetzen', 40, 'sitAnimationState'), key('stand', 'Aufstehen', 52, 'sitUpAnimationState'), key('dash', 'Vorpreschen', 20, 'dashAnimationState', { loop: true }), key('idle', 'Mit den Ohren wackeln', 80, 'idleAnimationState')];
const UNDEAD: Anim[] = [idle('Stehen', 90), walk(), look, { ...hit('Zuschlagen', { isAggressive: 1 }) }, calc('chase', 'Verfolgen', 27, (t) => ({ ...stroll(t), isAggressive: 1 }), { loop: true })];
const BONES: Anim[] = [walk(), look, shoot, hit('Zuschlagen', { isAggressive: 1 }, { main: { id: 'stone_sword' } })];
const FISH = (wave: number): Anim[] => [
  { id: 'swim', label: 'Schwimmen', length: 21, loop: true, at: (t) => ({ state: { isInWater: 1, ageInTicks: t }, warp: (p) => p.y(wave * Math.sin(0.6 * t)) }) },
  { id: 'flop', label: 'An Land zappeln', length: 21, loop: true, at: (t) => ({ state: { isInWater: 0, ageInTicks: t }, warp: (p) => p.move(0, Math.abs(Math.sin((t / 21) * TAU)) * 0.25, 0).y(wave * Math.sin(1.02 * t)).move(0.1, 0.1, -0.1).z(90) }), fx: (t) => spray(t + 40, 0, 999, 0.4, (r) => P.splash(r, around(r, 0.5, 0.1, 0.1)), 9) },
];
const SQUIDS = (ink: Vec3, glow: boolean): Anim[] => {
  const wave = (t: number): State => { const k = ((t * 0.16) % TAU) / Math.PI; return { tentacleAngle: k < 1 ? Math.sin(k * k * Math.PI) * Math.PI * 0.25 : 0 }; }, tilt = (deg: number, m: Mob) => (p: Pose) => { const y = m.baby ? 0.25 : 0.5; return p.move(0, y, 0).x(deg).move(0, -y, 0); }, shine = (t: number, m: Mob) => (glow ? spray(t + 60, 0, 999, 0.7, (r) => P.glow(r, around(r, sizeOf(m)[0] * 1.6, sizeOf(m)[1])), 12) : []);
  return [
    { id: 'float', label: 'Schweben', length: 39, loop: true, at: (t) => ({ state: { ...wave(t), ageInTicks: t } }), fx: shine },
    { id: 'swim', label: 'Schwimmen', length: 39, loop: true, at: (t, m) => ({ state: { ...wave(t), ageInTicks: t }, warp: tilt(-80, m) }), fx: shine },
    { id: 'ink', label: 'Tinte verspritzen', length: 40, at: (t, m) => ({ state: { ...wave(t), ageInTicks: t }, hurt: t < 9.9, warp: tilt(-50, m) }), fx: (t, m) => [...spray(t, 0, 0, 30, (r) => { const a = r() * TAU, d = r() * 0.14; return P.ink(r, [0, 0.35, -0.35], [Math.sin(a) * d, Math.cos(a) * d - 0.1, -0.12 - r() * 0.2], ink, glow); }, 13), ...shine(t, m)] },
  ];
};
const FELINE: Anim[] = [
  walk(0.8), look,
  calc('sneak', 'Anschleichen', 42, (t) => ({ ...stroll(t, 0.45), isCrouching: 1 }), { loop: true }), calc('sprint', 'Rennen', 19, (t) => ({ ...stroll(t, 1), isSprinting: 1 }), { loop: true }),
];
const HOGS: Anim[] = [walk(0.9), look, calc('attack', 'Hochschleudern', 10, (t) => ({ attackAnimationRemainingTicks: Math.round(10 - t) })), love];
const PIGLINS: Anim[] = [walk(), look, { ...hit('Zuschlagen', { armPose: '@ATTACKING_WITH_MELEE_WEAPON', isAggressive: 1 }, { main: { id: 'golden_sword' } }) }, charge('armPose'), calc('dance', 'Tanzen', 40, () => ({ armPose: '@DANCING' }), { loop: true }), { ...calc('admire', 'Gold bestaunen', 120, () => ({ armPose: '@ADMIRING_ITEM' })), at: (t) => ({ state: { armPose: '@ADMIRING_ITEM', ageInTicks: t }, wear: { off: { id: 'gold_ingot' } } }) }, shiver('Verwandelt sich')];
const swimmer = (m: string): Anim => ({ id: 'swim', label: m, length: 30, loop: true, at: (t) => ({ state: { ...stroll(t, 0.6), swimAmount: 1, isInWater: 1, isVisuallySwimming: 1 }, warp: (p) => p.move(0, 0.97, 0).x(-10).move(0, -0.97, 0) }), fx: (t) => spray(t + 40, 0, 999, 0.5, (r) => P.bubble(r, [(r() - 0.5) * 0.8, 0.6 + r() * 0.6, r() * 2 - 1]), 14) });
const villageFx = [puffs('happy', 'Freut sich', 'happy'), puffs('angry', 'Ärgert sich', 'angry'), love];
const CART: Anim = { id: 'hit', label: 'Angestoßen', length: 10, plain: true, at: (t) => ({ warp: (p) => p.move(0, 0.375, 0).z(Math.sin(10 - t) * (10 - t) * 1.6).move(0, -0.375, 0) }) };

/** Wanderung der Panda-Rolle: vier Vierteldrehungen, jede in acht Ticks. */
const pandaRoll = (t: number, small: boolean) => (p: Pose) => {
  const step = Math.floor(Math.min(31.99, t) / 8), k = clamp((Math.min(31.99, t) - step * 8) / 7), h = small ? 0.3 : 0.8, y = [(h + 0.2) * k, h + 0.2 + (h - 0.2) * k, h * 2 * (1 - k) + h * k, h * (1 - k)][step];
  return p.move(0, y, 0).x(-(step + k) * 90);
};
const pandaSit = (k: number) => (p: Pose) => p.move(0, 0.8 * k, 0).x(90 * k).move(0, -k, 0);
const sneeze = (t: number, m: Mob) => spray(t, 20, 20, 1, (r) => ({ ...P.cloud(r, [0, sizeOf(m)[1] * 0.75, sizeOf(m)[0] * 0.75], [0, 0, 0.05], [0.22, 0.81, 0.53], 0.5), life: 30 }), 15);

/** Alle Animationen einer Art. „Getroffen“ und „Sterben“ kommen für Lebewesen dazu. */
const TABLE: Record<string, Anim[]> = {
  cow: [walk(), look, love], mooshroom: [walk(), look, love], pig: [walk(0.9), look, love],
  chicken: [walk(0.9), { ...look, age: 'adult' }, calc('flap', 'Flattern', 9, (t) => ({ flap: t * 1.4, flapSpeed: 1 }), { loop: true }), { ...calc('glide', 'Herabsegeln', 18, (t) => ({ flap: t * 1.4, flapSpeed: 1 })), at: (t) => ({ state: { flap: t * 1.4, flapSpeed: 1, ageInTicks: t }, warp: (p) => p.move(0, 1.5 * (1 - t / 18), 0) }) }, love],
  sheep: [walk(), look, { ...calc('eat', 'Gras fressen', 40, (t) => { const n = 40 - t, a = (n - 4) / 32; return { headEatPositionScale: n <= 0 ? 0 : n >= 4 && n <= 36 ? 1 : n < 4 ? n / 4 : -(n - 40) / 4, headEatAngleScale: n > 4 && n <= 36 ? 0.62831855 + 0.21991149 * Math.sin(a * 28.7) : n > 0 ? 0.62831855 * clamp(Math.min(n, 40 - n) / 4) : 0 }; }), fx: (t, m) => spray(t, 34, 36, 8, (r) => P.block('block/dirt', r, around(r, 0.5, 0.05).map((v, i) => v + (i === 2 ? (m.baby ? 0.45 : 0.9) : 0)) as Vec3), 16) }, love],
  wolf: [
    walk(0.8), look, calc('beg', 'Kopf schief legen', 40, (t) => ({ headRollAngle: bump(t, 40) ** 0.5 * 0.15 * Math.PI })),
    { ...calc('shake', 'Nass schütteln', 40, (t) => ({ shakeAnim: t * 0.05 })), fx: (t, m) => { const [w, h] = sizeOf(m); return spray(t, 8, 40, 4, (r, k) => (r() * 7 < Math.sin((k * 0.05 - 0.4) * Math.PI) * 7 ? P.splash(r, [(r() * 2 - 1) * w * 0.5, h * 0.9, (r() * 2 - 1) * w * 0.5], [(r() - 0.5) * 0.15, 0.05, (r() - 0.5) * 0.15]) : { ...P.splash(r, [0, 0, 0]), life: 0.001 }), 17); } },
    calc('run', 'Rennen', 19, (t) => stroll(t, 1), { loop: true }), love,
  ],
  cat: [...FELINE, { id: 'lie', label: 'Hinlegen', length: 20, at: (t) => { const k = ramp(t, 0.1); return { state: { isSitting: 1, lieDownAmount: k, lieDownAmountTail: ramp(t, 0.06), ageInTicks: t }, warp: (p) => p.move(0.4 * k, 0.15 * k, 0.1 * k).z(90 * k) }; } }, calc('relax', 'Kopf heben', 20, (t) => ({ isSitting: 1, relaxStateOneAmount: ramp(t, 0.1) })), love],
  ocelot: [...FELINE, love],
  horse: [...EQUINE, love], donkey: [...EQUINE, love], mule: EQUINE, skeleton_horse: EQUINE.filter((a) => a.id !== 'tail'), zombie_horse: EQUINE, camel: [...CAMELS, love], camel_husk: CAMELS,
  llama: [walk(), look, { ...calc('spit', 'Spucken', 24, () => ({})), fx: (t, m) => [...spray(t, 2, 2, 7, (r, k) => P.cloud(r, [0, sizeOf(m)[1] * 0.92, sizeOf(m)[0] * 0.9], [0, 0, 0.08 + (k + r() * 7) * 0.035], [0.9, 0.95, 0.9]), 18), ...throwOne(t, 2, 'particle/generic_5', [0, sizeOf(m)[1] * 0.92, sizeOf(m)[0] * 0.8], [0, 0.02, 0.45], { size: 0.4 })] }, love],
  goat: [walk(0.8), look, calc('ram', 'Rammen', 40, (t) => ({ ...(t > 20 ? stroll(t, 1) : {}), rammingXHeadRot: ramp(t, 1 / 20) * 30 * (Math.PI / 180) })), { id: 'leap', label: 'Hochspringen', length: 20, at: (t) => ({ state: { ageInTicks: t, walkAnimationSpeed: 0.6 * bump(t, 20), walkAnimationPos: 2 }, warp: (p) => p.move(0, bump(t, 20) * 1.8, 0).x(20 * Math.cos((t / 20) * Math.PI)) }) }, love],
  rabbit: [{ ...key('hop', 'Hoppeln', 15, 'hopAnimationState', { loop: true }) }, key('tilt', 'Kopf neigen', 80, 'idleHeadTiltAnimationState'), look, love],
  fox: [
    walk(0.8), look, calc('tilt', 'Kopf schief legen', 40, (t) => ({ headRollAngle: bump(t, 40) ** 0.5 * 0.11 * Math.PI })),
    { id: 'pounce', label: 'Anspringen', length: 46, at: (t): Frame => { const k = clamp((t - 22) / 20), air = t > 22 && t < 42, tilt = air ? -60 + k * 120 : 0; return t < 22 ? { state: { isCrouching: 1, crouchAmount: Math.min(3, t * 0.2), ageInTicks: t } } : air ? { state: { isPouncing: 1, xRot: tilt, ageInTicks: t }, warp: (p) => p.move(0, Math.sin(k * Math.PI) * 1.6, -k * 2.4).x(-tilt) } : { state: { isFaceplanted: 1, xRot: 60, ageInTicks: t }, warp: (p) => p.move(0, 0, -2.4).x(-60) }; } },
    { id: 'faceplant', label: 'Steckt im Schnee', length: 30, loop: true, at: (t) => ({ state: { ...stroll(t, 1), isFaceplanted: 1, xRot: 60 }, warp: (p) => p.x(-60) }) }, love,
  ],
  panda: [
    walk(), look, { id: 'sit', label: 'Hinsetzen', length: 20, at: (t, m) => ({ state: { isSitting: 1, sitAmount: ramp(t, 0.15), ageInTicks: t, xRot: m.baby ? 90 * ramp(t, 0.15) : 0 }, warp: pandaSit(ramp(t, 0.15)) }) }, { id: 'eat', label: 'Bambus fressen', length: 42, loop: true, at: (t) => ({ state: { isSitting: 1, sitAmount: 1, isEating: 1, ageInTicks: t }, warp: pandaSit(1) }), fx: (t, m) => spray(t + 40, 0, 999, 0.9, (r) => P.block('block/bamboo_stalk', r, [(r() - 0.5) * 0.3, sizeOf(m)[1] * 0.95, sizeOf(m)[0] * 0.45]), 19) },
    { id: 'back', label: 'Auf dem Rücken liegen', length: 42, at: (t, m) => ({ state: { lieOnBackAmount: ramp(t, 0.15), ageInTicks: t }, warp: (p) => p.move(0, (m.baby ? 0.5 : 1.3) * ramp(t, 0.15), 0).x(180 * ramp(t, 0.15)) }) }, { id: 'roll', label: 'Purzelbaum', length: 32, age: 'adult', at: (t) => ({ state: { rollAmount: ramp(Math.min(t, 32 - t), 0.15), rollTime: t, ageInTicks: t }, warp: pandaRoll(t, false) }) }, { id: 'roll', label: 'Purzelbaum', length: 32, age: 'baby', at: (t) => ({ state: { rollAmount: ramp(Math.min(t, 32 - t), 0.15), rollTime: t, ageInTicks: t }, warp: pandaRoll(t, true) }) },
    { ...calc('sneeze', 'Niesen', 30, (t) => ({ isSneezing: t < 20 ? 1 : 0, sneezeTime: Math.floor(t) })), fx: sneeze }, { id: 'scared', label: 'Hat Angst', length: 30, loop: true, at: (t, m) => ({ state: { isSitting: 1, sitAmount: 1, isScared: 1, ageInTicks: t }, warp: (p) => { const q = pandaSit(1)(p).y(Math.cos(t * 1.25) * 3); return m.baby ? q.move(0, 0.8, 0.55) : q; } }) },
    calc('no', 'Kopf schütteln', 32, () => ({ isUnhappy: 1 }), { loop: true }), love,
  ],
  polar_bear: [walk(), look, calc('rear', 'Aufrichten', 40, (t) => ({ standScale: t < 28 ? ease(t, 10) : 1 - ease(t - 28, 12) })), love],
  parrot: [walk(0.8), look, calc('fly', 'Fliegen', 12, (t) => ({ pose: '@FLYING', flapAngle: (Math.sin((t / 6) * TAU) + 1) * 1 }), { loop: true }), { ...calc('dance', 'Zur Musik tanzen', 40, () => ({ pose: '@PARTY' }), { loop: true }), fx: notes }, love],
  bee: [
    { ...idle('Fliegen', 30), fx: (t, m) => (m.v?.nectar ? spray(t + 60, 0, 999, 0.3, (r) => P.drop('particle/drip_fall', r, around(r, 0.5, 0.1, 0.1), [0.92, 0.78, 0.18]), 20) : []) }, calc('ground', 'Sitzt', 20, () => ({ isOnGround: 1 })),
    { ...calc('sting', 'Stechen', 20, (t) => ({ rollAmount: bump(t, 20), isAngry: 1 })), at: (t) => ({ state: { rollAmount: bump(t, 20), isAngry: 1, ageInTicks: t }, v: { angry: 1 }, warp: (p) => p.move(0, 0, -bump(t, 20) * 0.5) }) }, love,
  ],
  bat: [{ ...key('fly', 'Fliegen', 10, 'flyAnimationState', { loop: true }), at: (t) => ({ v: { rest: 0 }, state: { isResting: 0, flyAnimationState: 'start', ageInTicks: t } }) }, { ...key('rest', 'Kopfüber hängen', 10, 'restAnimationState', { loop: true }), at: (t) => ({ v: { rest: 1 }, state: { ageInTicks: t } }) }],
  armadillo: [
    walk(), look, { ...key('curl', 'Einrollen', 10, 'rollUpAnimationState'), at: (t) => ({ state: { rollUpAnimationState: 'start', isHidingInShell: t > 5 ? 1 : 0, ageInTicks: t } }) },
    key('peek', 'Herausschauen', 50, 'peekAnimationState', { state: { isHidingInShell: 1 } }), { ...key('uncurl', 'Ausrollen', 30, 'rollOutAnimationState'), at: (t) => ({ state: { rollOutAnimationState: 'start', isHidingInShell: t < 26 ? 1 : 0, ageInTicks: t } }) }, love,
  ],
  sniffer: [
    walk(0.25), look, calc('search', 'Beim Gehen schnüffeln', 40, (t) => ({ ...stroll(t, 0.25), isSearching: 1 }), { loop: true }), key('sniff', 'Schnüffeln', 20, 'sniffingAnimationState'),
    { ...key('dig', 'Graben', 160, 'diggingAnimationState', { ground: true }), fx: (t, m) => dust(t, 34, 120, m.baby ? 8 : 20, m, 0.9, [0, 0.1, m.baby ? 1.1 : 2.2]) }, key('rise', 'Aufstehen', 60, 'risingAnimationState'), key('joy', 'Freut sich', 40, 'feelingHappyAnimationState', { loop: true }), love,
  ],
  allay: [idle('Schweben', 40), look, calc('carry', 'Etwas halten', 20, (t) => ({ holdingAnimationProgress: ramp(t, 0.1) })), { ...calc('dance', 'Tanzen', 55, (t) => ({ isDancing: 1, isSpinning: t % 55 < 15 ? 1 : 0, spinningProgress: t % 55 < 15 ? (t % 55) / 15 : 0 }), { loop: true }), fx: notes }, calc('fly', 'Fliegen', 20, (t) => stroll(t, 1), { loop: true }), love],
  axolotl: [
    { ...calc('swim', 'Schwimmen', 20, () => ({ inWaterFactor: 1, movingFactor: 1, onGroundFactor: 0, swimAnimation: 'start' }), { loop: true }), fx: (t) => spray(t + 40, 0, 999, 0.3, (r) => P.bubble(r, around(r, 0.8, 0.4)), 21) },
    calc('hover', 'Im Wasser schweben', 104, () => ({ inWaterFactor: 1, movingFactor: 0, onGroundFactor: 0, idleUnderWaterAnimationState: 'start' }), { loop: true }), calc('crawl', 'An Land laufen', 54, () => ({ movingFactor: 1, onGroundFactor: 1, inWaterFactor: 0, walkAnimationState: 'start' }), { loop: true }),
    calc('crawl_water', 'Am Grund laufen', 41, () => ({ movingFactor: 1, onGroundFactor: 1, inWaterFactor: 1, walkUnderWaterAnimationState: 'start' }), { loop: true, age: 'adult' }), calc('rest_water', 'Am Grund liegen', 102, () => ({ movingFactor: 0, onGroundFactor: 1, inWaterFactor: 1, idleUnderWaterOnGroundAnimationState: 'start' }), { loop: true }),
    calc('rest', 'An Land liegen', 58, () => ({ movingFactor: 0, onGroundFactor: 1, inWaterFactor: 0, idleOnGroundAnimationState: 'start' }), { loop: true }), calc('dead', 'Tot stellen', 20, (t) => ({ playingDeadFactor: ramp(t, 0.1), onGroundFactor: 1, playDeadAnimationState: 'start' })), love,
  ],
  dolphin: [
    calc('swim', 'Schwimmen', 21, () => ({ isMoving: 1 }), { loop: true, fx: (t) => spray(t + 40, 0, 999, 0.6, (r) => P.bubble(r, [(r() - 0.5) * 0.9, r() * 0.6, -r() * 1.4]), 22) }), look,
    { id: 'leap', label: 'Aus dem Wasser springen', length: 30, at: (t) => ({ state: { isMoving: 1, ageInTicks: t }, warp: (p) => p.move(0, bump(t, 30) * 2.2, -(t / 30) * 3).x(50 * Math.cos((t / 30) * Math.PI)) }), fx: (t) => [...spray(t, 0, 2, 12, (r) => P.splash(r, around(r, 1, 0.1), [0, 0.12, 0.05]), 23), ...spray(t, 27, 30, 12, (r) => P.splash(r, around(r, 1, 0.1).map((v, i) => v + (i === 2 ? 2.8 : 0)) as Vec3, [0, 0.12, 0]), 24)] },
  ],
  turtle: [walk(0.5), look, { ...calc('swim', 'Schwimmen', 38, (t) => ({ ...stroll(t, 0.5), isOnLand: 0 }), { loop: true }), fx: (t) => spray(t + 40, 0, 999, 0.3, (r) => P.bubble(r, around(r, 1.3, 0.5)), 25) }, { ...calc('lay', 'Eier legen', 40, (t) => ({ isLayingEgg: 1, isOnLand: 1, walkAnimationPos: t * 0.5, walkAnimationSpeed: 0.3 }), { loop: true, ground: true }), fx: (t, m) => dust(t + 40, 0, 999, 3, m, 1, [0, 0.05, -0.5]) }, love],
  frog: [walk(0.5), { ...key('jump', 'Springen', 14, 'jumpAnimationState'), at: (t) => ({ state: { jumpAnimationState: 'start', ageInTicks: t }, warp: (p) => p.move(0, bump(t, 14) * 1.1, -(t / 14) * 1.6) }) }, key('croak', 'Quaken', 60, 'croakAnimationState'), key('tongue', 'Zunge herausschnellen', 10, 'tongueAnimationState'), key('float', 'Im Wasser treiben', 60, 'swimIdleAnimationState', { loop: true }), calc('swim', 'Schwimmen', 42, (t) => ({ ...stroll(t, 0.5), isSwimming: 1 }), { loop: true }), love],
  tadpole: FISH(0).slice(0, 1), cod: FISH(4.3), salmon: FISH(4.3), tropical_fish: FISH(4.3),
  pufferfish: [{ ...FISH(0)[0], warp: undefined, at: (t) => ({ state: { ageInTicks: t }, warp: (p: Pose) => p.move(0, Math.cos(t * 0.3) * 0.08, 0) }) } as Anim, { id: 'puff', label: 'Aufblähen', length: 40, plain: true, at: (t) => ({ state: { ageInTicks: t }, v: { size: t < 8 ? 0 : t < 16 ? 1 : 2 } }), fx: (t) => spray(t, 8, 18, 1, (r) => P.bubble(r, around(r, 0.7, 0.6)), 26) }],
  squid: SQUIDS([0, 0, 0], false), glow_squid: SQUIDS([0.2, 0.8, 0.6], true), nautilus: [], zombie_nautilus: [], guardian: [], elder_guardian: [],
  villager: [walk(0.6), look, calc('no', 'Kopf schütteln', 40, () => ({ isUnhappy: 1 }), { loop: true }), ...villageFx, { id: 'sweat', label: 'Hat Angst', length: 40, loop: true, plain: true, at: (t) => ({ state: { ageInTicks: t } }), fx: (t) => spray(t + 40, 0, 999, 0.6, (r) => P.splash(r, around(r, 0.7, 0.4, 1.7)), 27) }],
  wandering_trader: [walk(0.6), look, calc('no', 'Kopf schütteln', 40, () => ({ isUnhappy: 1 }), { loop: true }), puffs('happy', 'Freut sich', 'happy')],
  iron_golem: [
    { ...walk(0.6), at: (t) => ({ state: stroll(t, 0.6), warp: (p) => p.z(6.5 * ((Math.abs(((t * 0.6 + 6) % 13) - 6.5) - 3.25) / 3.25)) }) }, look, calc('attack', 'Zuschlagen', 10, (t) => ({ attackTicksRemaining: 10 - t })),
    { ...calc('flower', 'Blume schenken', 60, (t) => ({ offerFlowerTick: Math.round(400 - t) })), at: (t) => ({ state: { offerFlowerTick: Math.round(400 - t), ageInTicks: t }, flower: true }) },
  ],
  copper_golem: [walk(0.8), look, key('idle', 'Kopf drehen', 70, 'idleAnimationState'), key('get', 'Aus Kiste nehmen', 60, 'interactionGetItem'), key('get_none', 'In leere Kiste schauen', 60, 'interactionGetNoItem'), key('drop', 'In Kiste legen', 60, 'interactionDropItem'), key('drop_none', 'Kiste ist voll', 60, 'interactionDropNoItem')],
  snow_golem: [look, { ...calc('throw', 'Schneeball werfen', 24, () => ({})), fx: (t) => throwOne(t, 2, 'item/snowball', [0, 1.6, 0.4], [0, 0.12, 0.6], { size: 0.5, g: 0.03 }) }, { id: 'melt', label: 'Schmelzen', length: 40, loop: true, plain: true, at: (t) => ({ state: { ageInTicks: t } }), fx: (t) => spray(t + 40, 0, 999, 0.8, (r) => P.drop('particle/drip_fall', r, around(r, 0.8, 1.5, 0.2), [0.2, 0.45, 1]), 28) }],
  witch: [
    walk(0.7), look, calc('idle', 'Nase wackeln', 60, () => ({ entityId: 5 }), { loop: true }), { ...calc('drink', 'Trank trinken', 32, () => ({})), at: (t) => ({ state: { isHoldingItem: 1, isHoldingPotion: 1, ageInTicks: t } }), fx: (t, m) => [...spray(t + 60, 0, 999, 0.7, (r) => P.spell(r, around(r, 0.9, sizeOf(m)[1]), [0.6 + r() * 0.3, 0, 0.6 + r() * 0.3], 'spell'), 29), ...throwOne(0, 0, 'item/potion', [0, 1.45, 0.6], [0, 0, 0], { size: 0.5 })] },
    { ...calc('throw', 'Trank werfen', 24, () => ({})), fx: (t) => [...throwOne(t, 2, 'item/splash_potion', [0, 1.6, 0.5], [0, 0.2, 0.35], { size: 0.5, g: 0.05, life: 14 }), ...spray(t, 16, 16, 60, (r) => { const a = r() * TAU, d = r() * 0.16; return { ...P.spell(r, [0, 0.3, 4.9], [0.4, 0.55, 0.15], 'spell'), v: [Math.sin(a) * d, 0.02 + r() * 0.08, Math.cos(a) * d] as Vec3 }; }, 30)] },
  ],
  pillager: [walk(), look, charge('armPose'), calc('aim', 'Zielen', 20, () => ({ armPose: '@CROSSBOW_HOLD' }), { at: (t) => ({ state: { armPose: '@CROSSBOW_HOLD', ageInTicks: t }, wear: { main: { id: 'crossbow', loaded: true } } }) }), calc('cheer', 'Jubeln', 20, () => ({ armPose: '@CELEBRATING' }), { loop: true })],
  vindicator: [walk(), look, { ...hit('Axt schwingen', { armPose: '@ATTACKING', isAggressive: 1 }, { main: { id: 'iron_axe' } }) }, calc('cheer', 'Jubeln', 20, () => ({ armPose: '@CELEBRATING' }), { loop: true })],
  evoker: [walk(), look, spell('Plagegeister rufen', [0.7, 0.7, 0.8]), { ...spell('Fangzähne rufen', [0.4, 0.3, 0.35]), id: 'fangs' }, { ...spell('Schafe färben', [0.7, 0.5, 0.2]), id: 'wololo' }, calc('cheer', 'Jubeln', 20, () => ({ armPose: '@CELEBRATING' }), { loop: true })],
  illusioner: [walk(), look, spell('Unsichtbar zaubern', [0.3, 0.3, 0.8]), { ...shoot, at: (t) => ({ state: { armPose: '@BOW_AND_ARROW', isAggressive: 1, ageInTicks: t }, wear: { main: { id: 'bow', use: t } } }) }],
  vex: [idle('Schweben', 40), look, { ...calc('charge', 'Angreifen', 40, () => ({ isCharging: 1 }), { loop: true }), at: (t) => ({ state: { isCharging: 1, ageInTicks: t }, tex: 'entity/illager/vex_charging' }) }],
  ravager: [
    walk(0.7), look, calc('attack', 'Zubeißen', 10, (t) => ({ attackTicksRemaining: 10 - t })), { ...calc('stun', 'Betäubt', 40, (t) => ({ stunnedTicksRemaining: 40 - t })), fx: (t) => spray(t + 20, 0, 999, 0.35, (r) => P.spell(r, [(r() - 0.5) * 0.6, 2.3, 1.2 + (r() - 0.5) * 0.3], [0.498, 0.513, 0.572]), 31) },
    { ...calc('roar', 'Brüllen', 30, (t) => ({ roarAnimation: clamp(t / 20) })), fx: (t) => spray(t, 10, 10, 40, (r) => { const p = [r() - 0.5, r() - 0.5, r() - 0.5]; return P.poof(r, [0, 1.1, 0], p.map((v) => v * 1) as Vec3); }, 32) },
  ],
  zombie: [...UNDEAD, shiver('Wird zum Ertrunkenen')], husk: [...UNDEAD, shiver('Wird zum Zombie')], drowned: [...UNDEAD, swimmer('Schwimmen'), { id: 'throw', label: 'Dreizack werfen', length: 20, at: (t) => ({ state: { rightArmPose: '@THROW_TRIDENT', isAggressive: 1, ageInTicks: t }, wear: { main: { id: 'trident' } } }) }], frostbite: UNDEAD, giant: UNDEAD,
  zombie_villager: [...UNDEAD, { ...shiver('Wird geheilt'), fx: (t) => spray(t + 60, 0, 999, 0.5, (r) => P.spell(r, around(r, 0.8, 1.9), [0.8, 0.15, 0.13]), 33) }],
  creeper: [
    walk(0.7), look,
    { id: 'explode', label: 'Explodieren', length: 46, plain: true, at: (t) => { if (t >= 30) return { warp: GONE }; const s = t / 28, k = Math.min(1, s), w = 1 + Math.sin(s * 100) * s * 0.01, q = k ** 4, x = (1 + q * 0.4) * w, y = (1 + q * 0.1) / w; return { warp: (p) => p.scale(x, y, x), flash: Math.floor(s * 10) % 2 ? Math.min(1, Math.max(0.5, s)) : 0 }; }, fx: (t) => blast(t, 30, [0, 0.9, 0], 3) },
  ],
  skeleton: [...BONES, shiver('Wird zum Eiswanderer')], stray: BONES, bogged: BONES, parched: BONES, wither_skeleton: [walk(), look, hit('Zuschlagen', { isAggressive: 1 }, { main: { id: 'stone_sword' } }), { ...shoot }],
  spider: [walk(0.9), look], cave_spider: [walk(0.9), look],
  enderman: [
    { ...idle('Stehen', 60), fx: (t) => ender(t, 2) }, { ...walk(0.7), fx: (t) => ender(t, 2) }, look, hit('Zuschlagen', { isCreepy: 1 }),
    { ...calc('scream', 'Wütend schreien', 20, () => ({ isCreepy: 1 }), { loop: true }), at: (t) => { const r = dice(Math.floor(t)); return { state: { isCreepy: 1, ageInTicks: t }, warp: (p) => p.move((r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06) }; }, fx: (t) => ender(t, 2) },
    { id: 'teleport', label: 'Teleportieren', length: 50, plain: true, at: (t) => (t > 4 ? { warp: GONE } : { state: { isCreepy: 1 } }), fx: (t) => spray(t, 4, 4, 128, (r) => ({ ...P.portal(r, around(r, 0.8, 2.9), [(r() - 0.5) * 1.2, (r() - 0.5) * 0.6, (r() - 0.5) * 1.2]), life: 20 + r() * 26 }), 34) },
  ],
  slime: [jump('Hüpfen', (r, p) => ({ ...P.block('item/slime_ball', r, p), color: [1, 1, 1], crop: [5, 6, 9, 10][Math.floor(r() * 4)] }))], magma_cube: [jump('Hüpfen', (r, p) => P.flame(r, p))], sulfur_cube: [jump('Hüpfen', (r, p) => ({ ...P.dot(r, p, [1, 1, 1], 0.18, [0, 0.1, 0]), tex: 'particle/sulfur_cube_goo', g: 0.03, life: 14 }))],
  silverfish: [{ ...idle('Kriechen', 14), at: (t) => ({ state: { ageInTicks: t } }) }], endermite: [{ ...idle('Kriechen', 14), fx: (t) => ender(t, 2, 0.4, 0.3) }],
  phantom: [
    { ...fly('flapTime', 'Fliegen', 24, 1), fx: (t) => spray(t + 40, 0, 999, 0.6, (r) => P.dot(r, [(r() < 0.5 ? -1 : 1) * (1 + r() * 0.4), 0.3 + r() * 0.1, r() * 0.4 - 0.2], [0.4, 0.4, 0.5]), 35) },
    { id: 'swoop', label: 'Herabstürzen', length: 40, at: (t) => { const k = t / 40, tilt = -50 * Math.cos(k * Math.PI); return { state: { flapTime: t, ageInTicks: t }, warp: (p) => p.move(0, 3 * (1 - Math.sin(k * Math.PI)), 5 * (0.5 - k)).x(tilt) }; } },
  ],
  breeze: [
    { ...key('idle', 'Schweben', 40, 'idle', { loop: true, ground: true }), fx: (t, m) => dust(t + 40, 0, 999, 1, m, 0.7) },
    { ...key('shoot', 'Windkugel schießen', 30, 'shoot'), fx: (t) => [...spray(t, 15, 30, 1, (r, k) => P.gust(r, [0, 1.3, 0.8 + (t - 15) * 0.55 - (t - k) * 0.55], 0.8), 36, 14), ...throwOne(t, 15, 'particle/gust_6', [0, 1.3, 0.8], [0, 0, 0.55], { size: 1, g: 0, lit: true })] },
    { ...key('inhale', 'Luft holen', 40, 'inhale', { ground: true }), fx: (t, m) => dust(t, 0, 40, 4, m, 1.2) }, { ...key('jump', 'Weitsprung', 20, 'longJump', { ground: true }), at: (t) => ({ state: { longJump: 'start', ageInTicks: t }, warp: (p) => p.move(0, t > 4 ? bump(t - 4, 32) * 3 : 0, t > 4 ? -(t - 4) * 0.2 : 0) }), fx: (t, m) => dust(t, 3, 8, 12, m, 1) },
    { ...key('slide', 'Losrutschen', 4, 'slide', { ground: true }), fx: (t, m) => dust(t + 20, 0, 999, 20, m, 1) }, { ...key('slide_back', 'Abbremsen', 4, 'slideBack', { ground: true }), fx: (t, m) => dust(t + 20, 0, 999, 20, m, 1) },
  ],
  creaking: [
    calc('walk', 'Gehen', 36, (t) => ({ ...stroll(t, 0.6), canMove: 1 }), { loop: true }), look, { ...key('attack', 'Zuschlagen', 15, 'attackAnimationState'), at: (t) => ({ state: { attackAnimationState: 'start', ageInTicks: t }, glow: { glow: 1 } }) }, { ...key('shield', 'Unverwundbar', 6, 'invulnerabilityAnimationState'), at: (t) => ({ state: { invulnerabilityAnimationState: 'start', ageInTicks: t }, glow: { glow: 1 } }) },
    { ...key('crumble', 'Zerfallen', 60, 'deathAnimationState'), at: (t) => (t >= 45 ? { warp: GONE } : { state: { deathAnimationState: 'start', ageInTicks: t }, glow: { glow: Math.floor(t / 2) % 2 } }), fx: (t) => [...spray(t, 45, 45, 100, (r) => ({ ...P.block('block/pale_oak_log', r, around(r, 0.8, 2.6)), color: [0.9, 0.9, 0.9] }), 37), ...spray(t, 45, 45, 10, (r) => P.block('block/creaking_heart', r, around(r, 0.8, 2.6)), 38)] },
  ],
  warden: [
    idle('Atmen', 80), walk(0.6), look,
    { ...key('emerge', 'Aus dem Boden steigen', 134, 'emergeAnimationState', { ground: true }), fx: (t, m) => dust(t, 0, 90, 30, m) }, { ...key('dig', 'In den Boden graben', 100, 'diggingAnimationState', { ground: true }), fx: (t, m) => dust(t, 0, 90, 30, m) },
    key('roar', 'Brüllen', 84, 'roarAnimationState'), key('sniff', 'Schnüffeln', 83, 'sniffAnimationState'), key('attack', 'Zuschlagen', 7, 'attackAnimationState'), { ...key('boom', 'Überschall-Schrei', 60, 'sonicBoomAnimationState'), fx: (t) => Array.from({ length: 12 }, (_, i) => i + 1).flatMap((i) => spray(t, 34, 34, 1, () => P.boom([0, 1.6, i]), i)) },
    { ...calc('tendrils', 'Hört ein Geräusch', 20, (t) => ({ tendrilAnimation: 1 - t / 20 })), fx: (t) => spray(t, 0, 0, 1, () => ({ tex: 'particle/vibration', p: [0, 1, 4], life: 14, size: 0.6, lit: true, path: (k) => [0, 1 + k * 1.6, 4 - k * 3.6] }), 39) },
    { id: 'heart', label: 'Herzschlag', length: 40, loop: true, at: (t) => ({ state: { ageInTicks: t }, glow: { heart: clamp(1 - (t % 40) / 10), pulsating_spots_1: Math.max(0, Math.cos(t * 0.157) ), pulsating_spots_2: Math.max(0, Math.cos(t * 0.157 + Math.PI)) } }) },
  ],
  piglin: PIGLINS, piglin_brute: PIGLINS.filter((a) => !/dance|admire|charge/.test(a.id)).map((a) => (a.id === 'attack' ? { ...a, ...hit('Axt schwingen', { armPose: '@ATTACKING_WITH_MELEE_WEAPON', isAggressive: 1 }, { main: { id: 'golden_axe' } }) } : a)), zombified_piglin: [walk(), look, hit('Zuschlagen', { isAggressive: 1 }, { main: { id: 'golden_sword' } })],
  hoglin: [...HOGS, shiver('Wird zum Zoglin')], zoglin: HOGS.slice(0, 3),
  strider: [walk(0.6), look, { ...shiver('Friert an Land'), at: (t) => ({ state: { ageInTicks: t }, v: { cold: 1 }, warp: (p) => p.y(Math.cos(Math.floor(t) * 3.25) * 2.5) }) }, love],
  blaze: [
    { ...idle('Schweben', 40), fx: (t, m) => smoky(t, m) }, look,
    { ...calc('shoot', 'Feuerkugeln schießen', 60, () => ({})), fx: (t, m) => [...smoky(t, m), ...spray(t + 60, 0, 999, 3, (r) => P.flame(r, around(r, 0.9, 1.8)), 40), ...[20, 26, 32].flatMap((k) => throwOne(t, k, 'item/fire_charge', [0, 1.4, 0.5], [0, 0, 0.5], { size: 0.5, g: 0, life: 24, lit: true }))] },
  ],
  ghast: [idle('Schweben', 42), { ...idle('Feuerball schießen', 40), loop: false, id: 'shoot', at: (t) => ({ state: { ageInTicks: t }, ...(t > 8 && t < 24 && { tex: 'entity/ghast/ghast_shooting' }) }), fx: (t) => [...throwOne(t, 20, 'item/fire_charge', [0, 2, 2.4], [0, 0, 0.5], { size: 1.6, g: 0, life: 24, lit: true }), ...spray(t, 20, 40, 1, (r, k) => P.smoke(r, [0, 2, 2.4 + (k - 20) * 0.5], 2), 41)] }],
  happy_ghast: [idle('Schweben', 42), love],
  wither: [
    { ...idle('Schweben', 63), fx: (t, m) => smoky(t, m, 1.5, 1.2) }, look,
    { id: 'spawn', label: 'Entstehen', length: 224, at: (t) => { const n = Math.max(0, 220 - t), k = (2 - n / 440) / 2; return { state: { invulnerableTicks: n, ageInTicks: t }, warp: (p) => p.scale(k), ...(n > 0 && (n > 80 || Math.floor(n / 5) % 2 !== 1) && { tex: 'entity/wither/wither_invulnerable' }) }; }, fx: (t, m) => [...smoky(t, m, 1.5, 1.2), ...spray(t, 0, 219, 3, (r) => P.spell(r, around(r, 1.8, 3.2), [0.7, 0.7, 0.9]), 42), ...blast(t, 220, [0, 2, 0], 6)] },
    { ...idle('Schädel verschießen', 40), loop: false, id: 'shoot', fx: (t, m) => [...smoky(t, m, 1.5, 1.2), ...spray(t, 6, 36, 1, (r, k) => P.smoke(r, [0, 3, 0.6 + (k - 6) * 0.35], 1.4), 43)] },
  ],
  shulker: [
    calc('open', 'Öffnen und schließen', 60, (t) => ({ peekAmount: t < 35 ? ease(t, 12) : 1 - ease(t - 35, 15) })), calc('peek', 'Herausschauen', 40, (t) => ({ peekAmount: 0.3 * bump(t, 40) ** 0.5 })),
    { ...calc('shoot', 'Geschoss abfeuern', 50, (t) => ({ peekAmount: ease(t, 10) })), fx: (t) => [...spray(t, 20, 50, 1, (r, k) => P.spark(r, [Math.sin(k * 0.4) * 0.4, 0.8 + (k - 20) * 0.06, 0.7 + (k - 20) * 0.18]), 44)] },
  ],
  ender_dragon: [
    fly('flapTime', 'Fliegen', 20, 1 / 20), calc('sit', 'Auf dem Portal sitzen', 20, (t) => ({ isSitting: 1, flapTime: t / 20 }), { loop: true }),
    { ...calc('breath', 'Drachenatem', 60, (t) => ({ isSitting: 1, flapTime: t / 60 })), fx: (t) => spray(t, 4, 50, 14, (r) => P.dragon(r, [(r() - 0.5) * 0.5, 2.6, 8], [(r() - 0.5) * 0.14, -0.05 - r() * 0.12, 0.12 + r() * 0.25]), 45) },
    { id: 'die', label: 'Sterben', length: 200, at: (t) => ({ state: { flapTime: (t / 40) % 1, ageInTicks: t }, hurt: t < 10, fade: t / 200, warp: (p) => p.move(0, t * 0.03, 0) }), fx: (t) => [...spray(t, 2, 180, 0.25, (r, k) => ({ ...P.blast(r, [(r() - 0.5) * 8, 1 + r() * 4 + k * 0.03, (r() - 0.5) * 8], 2) }), 46), ...spray(t, 180, 199, 1, (r) => P.blast(r, [(r() - 0.5) * 6, 4 + r() * 5, (r() - 0.5) * 6], 5), 47), ...spray(t, 0, 200, 6, (r, k) => P.dragon(r, [(r() - 0.5) * 2, 2.5 + k * 0.03, (r() - 0.5) * 3], [(r() - 0.5) * 0.9, (r() - 0.3) * 0.5, (r() - 0.5) * 0.9]), 48)] },
  ],
  boat: [{ ...calc('row', 'Rudern', 32, (t) => ({ rowingTimeLeft: (t * Math.PI) / 8, rowingTimeRight: (t * Math.PI) / 8 }), { loop: true }), fx: (t) => spray(t + 40, 0, 999, 1, (r, k) => (k % 16 < 7 ? P.splash(r, [(r() < 0.5 ? -1 : 1) * (1 + r() * 0.5), 0.05, r() * 0.6 - 0.3]) : { ...P.splash(r, [0, 0, 0]), life: 0.001 }), 49) }, CART],
  end_crystal: [idle('Drehen und schweben', 120)],
  tnt: [{ id: 'fuse', label: 'Zünden', length: 96, plain: true, at: (t) => { const left = 80 - t; if (left <= 0) return { warp: GONE }; const k = left < 10 ? 1 + (1 - left / 10) ** 4 * 0.3 : 1; return { flash: Math.floor(left / 5) % 2 === 0 ? 1 : 0, warp: (p) => p.move(0, 0.5, 0).scale(k).move(0, -0.5, 0) }; }, fx: (t) => [...spray(t, 0, 79, 1, (r) => P.smoke(r, [0, 1.05, 0]), 50), ...blast(t, 80, [0, 0.5, 0], 4)] }],
  arrow: [calc('hit', 'Einschlag', 7, (t) => ({ shake: 7 - t }))], spectral_arrow: [calc('hit', 'Einschlag', 7, (t) => ({ shake: 7 - t })), { id: 'fly', label: 'Fliegen', length: 20, loop: true, plain: true, at: () => ({}), fx: (t) => spray(t + 40, 0, 999, 1, (r, k) => P.spell(r, [0, 0.1, -((t + 40 - k) * 0.25)], [1, 0.9, 0.4]), 51) }],
  evoker_fangs: [calc('bite', 'Zuschnappen', 22, (t) => ({ biteProgress: clamp((t + 2) / 22) }), { fx: (t) => spray(t, 8, 8, 12, (r) => P.crit(r, [(r() * 2 - 1) * 0.25, 0.05 + r(), (r() * 2 - 1) * 0.25], [(r() * 2 - 1) * 0.3, 0.3 + r() * 0.3, (r() * 2 - 1) * 0.3]), 52) })],
};
function ender(t: number, per: number, w = 0.6, h = 2.9): Puff[] { return spray(t + 60, 0, 999, per, (r) => P.portal(r, [(r() - 0.5) * w, r() * h - 0.25, (r() - 0.5) * w], [(r() - 0.5) * 2, -r(), (r() - 0.5) * 2]), 53); }
/** Der Knall: viele Explosionswolken und Rauch */
function blast(t: number, at: number, p: Vec3, power: number): Puff[] {
  return [...spray(t, at, at + 7, 6, (r) => P.blast(r, p.map((v) => v + (r() - r()) * power) as Vec3, 2 + power * 0.25), 60), ...spray(t, at, at, power * 20, (r) => { const d = [r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...d) || 1, k = (0.25 + r() * 0.5) / l; return P.poof(r, p.map((v, i) => v + (d[i] / l) * r() * power * 0.5) as Vec3, d.map((v) => v * k) as Vec3); }, 61)];
}
for (const id of ['nautilus', 'zombie_nautilus']) TABLE[id] = [calc('swim', 'Schwimmen', 20, (t) => stroll(t, 1), { loop: true, fx: (t) => spray(t + 40, 0, 999, 0.6, (r) => P.bubble(r, [(r() - 0.5) * 0.6, r() * 0.8, -0.6]), 54) }), idle('Schweben', 40), look, { id: 'dash', label: 'Vorpreschen', length: 20, at: (t) => ({ state: stroll(t, 1), warp: (p) => p.move(0, 0, -ease(t, 20) * 3) }), fx: (t) => spray(t, 0, 12, 8, (r) => P.bubble(r, [(r() - 0.5) * 0.8, r() * 0.9, ease(t, 20) * 3 - 0.8 - r()]), 55) }, ...(id === 'nautilus' ? [love] : [])];
for (const id of ['guardian', 'elder_guardian']) { const k = id === 'guardian' ? 1 : 2.35; TABLE[id] = [
  { ...calc('swim', 'Schwimmen', 50, (t) => ({ tailAnimation: t * 0.25, spikesAnimation: 0 }), { loop: true }), fx: (t) => spray(t + 40, 0, 999, 2, (r) => P.bubble(r, [(r() - 0.5) * k, r() * k, -r() * k]), 56) }, calc('spikes', 'Stacheln ausfahren', 30, (t) => ({ spikesAnimation: 1 - bump(t, 30), tailAnimation: t * 0.1 })), look,
  { ...calc('beam', 'Laserstrahl', 80, () => ({})), at: (t) => ({ state: { ageInTicks: t, tailAnimation: t * 0.1, spikesAnimation: 1 }, beam: t > 2 ? 8 : 0, v: { charge: t / 80 } }), fx: (t) => spray(t + 40, 0, 999, 1, (r) => P.bubble(r, [(r() - 0.5) * 0.2, 0.43 * k, 1 + r() * 7]), 57) },
]; }
TABLE.trader_llama = TABLE.llama;
for (const id of ['minecart', 'chest_minecart', 'furnace_minecart', 'tnt_minecart', 'hopper_minecart', 'spawner_minecart', 'command_block_minecart']) TABLE[id] = [CART];
TABLE.furnace_minecart = [CART, { id: 'steam', label: 'Dampfen', length: 40, loop: true, plain: true, at: () => ({}), fx: (t) => spray(t + 60, 0, 999, 0.3, (r) => P.smoke(r, [0, 1, 0], 2.5), 58) }];

/** Was lebt, kann auch getroffen werden. */
const DEAD = /^(boat|.*minecart|end_crystal|tnt|trident|arrow|spectral_arrow|leash_knot|cushion|evoker_fangs)$/;
/** Die Animationen eines Wesens. `named` = die Datei verrät seine Bewegungen (ab Minecraft 26). */
export function animsOf(m: Pick<Mob, 'id' | 'baby'>, named: boolean): Anim[] {
  const own = TABLE[m.id] ?? [], all = DEAD.test(m.id) ? own : [...own, hurt, ...(own.some((a) => a.id === 'die') ? [] : [die])];
  return all.filter((a) => (named || a.plain) && (!a.age || (a.age === 'baby') === !!m.baby));
}
export const animOf = (m: Mob, named: boolean): Anim | undefined => (m.v?.anim ? animsOf(m, named).find((a) => a.id === m.v!.anim) : undefined);
/** Zeitpunkt in Ticks. Gespeichert sind Sekunden. */
export const tickOf = (m: Mob, a: Anim) => Math.min(a.length, Math.max(0, Number(m.v?.frame ?? 0) * 20));

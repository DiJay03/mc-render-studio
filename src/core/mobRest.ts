import type { Part } from './mobModels';

/**
 * Haltungen für ältere Versionen: Dort sind die Namen im Programmcode unkenntlich, die eigene Berechnung des Spiels lässt sich
 * also nicht aufrufen. Je Teil: Drehung [x, y, z] und, wo nötig, der Ort. „L“ gilt links, rechts wird gespiegelt.
 */
type Turn = [x: number, y: number, z: number];
type Rest = Record<string, { rot?: Turn; at?: Turn; hidden?: true }>;
const r = (x: number, y = 0, z = 0) => ({ rot: [x, y, z] as Turn }), p = (at: Turn, rot?: Turn) => ({ at, ...(rot && { rot }) }), off = { hidden: true as const };
/** Beide Seiten; das rechte Teil bekommt die gespiegelten Werte. */
const pair = (name: string, v: { rot?: Turn; at?: Turn; hidden?: true }): Rest => ({ [`left_${name}`]: v, [`right_${name}`]: { ...(v.rot && { rot: [v.rot[0], -v.rot[1] || 0, -v.rot[2] || 0] as Turn }), ...(v.at && { at: [-v.at[0], v.at[1], v.at[2]] as Turn }), ...(v.hidden && off) } });
const arms = (x: number, y = 0, z = -0.1) => pair('arm', r(x, y, z)), ears = pair('ear', r(0, 0, -0.6)), legs = pair('hind_leg', off), front = pair('front_leg', off);
const undead = arms(-1.4, 0.1), idle = arms(0), crossed: Rest = { hat: off, ...pair('arm', off) };

const REST: Record<string, Rest> = {
  zombie: undead, husk: undead, drowned: undead, giant: undead, zombie_villager: undead, zombified_piglin: { ...undead, ...ears }, piglin: { ...idle, ...ears }, piglin_brute: { ...idle, ...ears },
  skeleton: idle, stray: idle, bogged: idle, parched: idle, wither_skeleton: idle, mannequin: idle,
  evoker: crossed, vindicator: crossed, illusioner: crossed, pillager: { hat: off, arms: off },
  allay: { ...arms(0, 0, -0.4), ...pair('wing', r(0.44, 0.34)) }, vex: { body: r(0.16), ...arms(0, 0, -0.73), ...pair('wing', r(0.47, 1.3, -0.47)) },
  bee: { bone: p([0, 18.1, 0], [0.18, 0, 0]), ...pair('wing', r(0, 0, 0.24)), middle_legs: r(0.79), back_legs: r(0.63) },
  parrot: { body: r(0.49), tail: r(1.01), feather: r(-0.22), ...pair('wing', { rot: [-0.7, -3.14, -0.09] }), ...pair('leg', r(0.67)) },
  phantom: { tail_base: r(-0.17), tail_tip: r(-0.17), ...pair('wing_base', r(0, 0, 0.28)), ...pair('wing_tip', r(0, 0, 0.28)) },
  strider: { left_top_bristle: r(0, 0, 0.91), right_top_bristle: r(0, 0, -0.83) }, wither: { ribcage: r(0.36), tail: p([-2, 16.3, 3], [1.15, 0, 0]) },
  spider: { ...pair('hind_leg', r(0, -0.79, 0.79)), ...pair('middle_hind_leg', r(0, -0.39, 0.58)), ...pair('middle_front_leg', r(0, 0.39, 0.58)), ...pair('front_leg', r(0, 0.79, 0.79)) },
  ghast: Object.fromEntries([0.46, 0.59, 0.55, 0.37, 0.22, 0.23, 0.4, 0.57, 0.58].map((x, i) => [`tentacle${i}`, r(x)])), frog: { croaking_body: off }, shulker: { head: r(0, 3.14) },
  boat: { left_paddle: r(-0.65, 0.66, 0.2), right_paddle: r(-0.65, 2.48, 0.2), water_patch: off },
  ender_dragon: {
    head: p([0, 23.8, -61.7]), jaw: r(0.2), body: p([0, 20, 8]), ...pair('wing', { at: [12, -15, -6], rot: [-0.08, -0.25, -0.1] }), ...pair('wing_tip', r(0, 0, 1.06)),
    ...pair('front_leg', { at: [12, 0, -6], rot: [1.3, 0, 0] }), ...pair('front_leg_tip', r(-0.5)), ...pair('front_foot', r(0.75)), ...pair('hind_leg', { at: [16, -4, 34], rot: [1, 0, 0] }), ...pair('hind_leg_tip', r(0.5)), ...pair('hind_foot', r(0.75)),
    ...Object.fromEntries([[20, -12, 0.15], [21.5, -21.9, 0.14], [22.8, -31.8, 0.09], [23.8, -41.8, 0.03], [24.1, -51.7, -0.03]].map(([y, z, x], i) => [`neck${i}`, p([0, y, z], [x, 0, 0])])),
    ...Object.fromEntries([[10, 60, 0], [10, 70, 0.02], [10.2, 80, 0.06], [10.8, 90, 0.11], [11.9, 99.9, 0.16], [13.5, 109.8, 0.2], [15.5, 119.6, 0.22], [17.6, 129.4, 0.22], [19.8, 139.1, 0.2], [21.7, 148.9, 0.16], [23.3, 158.8, 0.11], [24.4, 168.8, 0.06]].map(([y, z, x], i) => [`tail${i}`, p([0, y, z], [x, 3.14, 0])])),
  },
};
REST.cave_spider = REST.spider;
const SIT: Record<string, Rest> = {
  wolf: { body: p([0, 18, 0], [0.79, 0, 0]), upper_body: p([-1, 16, -3], [1.26, 0, 0]), right_hind_leg: p([-2.5, 22.7, 2], [-1.57, 0, 0]), left_hind_leg: p([0.5, 22.7, 2], [-1.57, 0, 0]), right_front_leg: p([-2.5, 17, -4], [-0.47, 0, 0]), left_front_leg: p([0.5, 17, -4], [-0.47, 0, 0]), tail: p([-1, 21, 6]) },
  cat: { head: p([0, 11.7, -8]), body: p([0, 8, -5], [0.79, 0, 0]), tail1: p([0, 23, 6], [1.73, 0, 0]), tail2: p([0, 22, 13.2], [2.67, 0, 0]), ...pair('hind_leg', p([1.1, 21, 1], [-1.57, 0, 0])), ...pair('front_leg', p([1.2, 16.1, -7], [-0.16, 0, 0])) },
  fox: { head: p([-1, 10, -0.3]), body: p([0, 9, -3], [0.52, 0, 0]), tail: p([-4, 15, -2], [0.79, 0, 0]), right_hind_leg: p([-5, 21.5, 6.8], [-1.31, 0, 0]), left_hind_leg: p([-1, 21.5, 6.8], [-1.31, 0, 0]), ...pair('front_leg', r(-0.26)) },
  camel: { body: p([0, 23.9, 9.5]), tail: r(0.87), ...pair('hind_leg', p([5.9, 21.5, 14.5], [-1.57, -0.26, 0])), ...pair('front_leg', p([4.9, 21.6, 1.5], [-1.57, -0.17, 0])) },
};
SIT.camel_husk = SIT.camel;
const SLEEP: Record<string, Rest> = { fox: { head: p([1, 19.5, -3], [0, -2.09, 0.05]), body: p([0, 21, -6], [1.57, 0, -1.57]), tail: r(-2.62), ...legs, ...front } };
const HANG: Record<string, Rest> = { bat: { body: p([0, 16.5, 0], [3.14, 0, 0]), head: p([0, 16.5, 0], [3.14, 0, 0]), ...pair('wing', p([1.5, 0, 1], [0, 0.17, 0])), ...pair('wing_tip', r(0, 2.09)) } };

/** Richtet das Grundmodell aus; `own` = eigene Form für Jungtiere, deren Orte nicht zu den Werten hier passen. */
export function restPose(id: string, root: Part, v: Record<string, number | string>, own: boolean) {
  // Bis 1.21.1 zeichnete das Spiel Hals und Schweif des Drachen aus einem einzigen Teil.
  const neck = id === 'ender_dragon' && root.kids.neck;
  if (neck) { for (const [n, count] of [['neck', 5], ['tail', 12]] as const) for (let i = 0; i < count; i++) root.kids[`${n}${i}`] = { ...neck }; delete root.kids.neck; }
  const table = (!own && ((v.sleep && SLEEP[id]) || (v.sit && SIT[id]) || (v.rest && HANG[id]))) || REST[id];
  const walk = (part: Part) => { for (const [name, kid] of Object.entries(part.kids)) {
    const t = table?.[name], rod = id === 'blaze' && name.match(/^part(\d+)$/);
    if (t) { if (t.rot) kid.rot = [...t.rot]; if (t.at && !own) kid.at = [...t.at]; if (t.hidden) kid.hidden = true; }
    if (rod) { const i = Number(rod[1]), ring = i >> 2, a = [0, Math.PI / 4, 0.47][ring] + (i % 4) * Math.PI / 2, far = [9, 7, 5][ring]; kid.at = [Math.cos(a) * far, [-2, 2, 11][ring] + Math.cos(i * (ring === 2 ? 0.75 : 0.5)), Math.sin(a) * far]; }
    walk(kid);
  } };
  walk(root);
}

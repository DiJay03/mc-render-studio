import { Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCube } from '../src/core/cubeGeometry';
import { defaultDoc } from '../src/core/hero';
import { flight } from '../src/core/fly';
import { animsOf } from '../src/core/mobAnims';
import { MOBS } from '../src/core/mobNames';
import { kindsOf, newMob } from '../src/core/mobOptions';
import { buildRig, putMob } from '../src/core/mobRig';
import { blankImage } from '../src/core/pixels';
import { openPanels } from '../src/core/panels';
import { parseProject, serialize } from '../src/core/project';
import { box, Pose } from '../src/core/shapes';
import { readSettings, STANDARD } from '../src/core/settings';
import { ACTIONS, actionFor, bindKey, comboOf, keysFor, moveFor, readKeys } from '../src/core/shortcuts';

const press = (key: string, code: string, mods: Partial<KeyboardEvent> = {}) => comboOf({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

describe('Tasten', () => {
  it('jede Standardtaste gehört genau einer Aktion', () => { const all = ACTIONS.flatMap((a) => a.keys); expect(new Set(all).size).toBe(all.length); });
  it('erkennt Kombinationen auf jeder Tastatur', () => {
    expect(press('s', 'KeyS', { ctrlKey: true })).toBe('Ctrl+S'); expect(press('S', 'KeyS', { metaKey: true, shiftKey: true })).toBe('Ctrl+Shift+S');
    expect(press('?', 'Minus', { shiftKey: true })).toBe('?'); expect(press('End', 'Numpad1')).toBe('Numpad1'); expect(press('z', 'KeyY')).toBe('Z'); expect(press('ы', 'KeyS')).toBe('S'); expect(press(' ', 'Space')).toBe('Space');
  });
  it('nimmt eine vergebene Taste der alten Aktion weg und merkt sich nur Abweichungen', () => {
    const { map, taken } = bindKey({}, 'tool.scale', 0, 'S');
    expect(taken).toEqual(['fly.back']); expect(actionFor(map, 'S')).toBe('tool.scale'); expect(moveFor(map, 'S')).toBeUndefined(); expect(actionFor(map, 'E')).toBeUndefined();
    const back = bindKey(bindKey(map, 'tool.scale', 0, 'E').map, 'fly.back', 0, 'S').map;
    expect(back).toEqual({});
    expect(keysFor(bindKey({}, 'delete', 2, null).map, 'delete')).toEqual(['Delete', 'Backspace']);
  });
  it('verwirft kaputte Einstellungen', () => {
    expect(readKeys({ 'tool.scale': ['Escape'], 'fly.up': ['Ctrl+A'], quatsch: ['A'], hide: ['J'] })).toEqual({ hide: ['J'] });
    expect(readSettings({ fly: 'x', speed: 9999, look: 'a' })).toEqual({ ...STANDARD, speed: 60 }); expect(readSettings(null)).toEqual(STANDARD);
  });
});
describe('Fliegen', () => {
  const down = new Quaternion().setFromAxisAngle({ x: 1, y: 0, z: 0 } as never, -0.9);
  it('bleibt ohne Blickrichtung auf gleicher Höhe', () => { const v = flight(['fly.forward'], down, 8, 0.5, false); expect(v.toArray().map((n) => Math.round(n * 1e6) / 1e6 || 0)).toEqual([0, 0, -4]); });
  it('folgt auf Wunsch dem Blick und wird schräg nicht schneller', () => { expect(flight(['fly.forward'], down, 1, 1, true).y).toBeLessThan(-0.7); expect(flight(['fly.forward', 'fly.right'], new Quaternion(), 1, 1, false).length()).toBeCloseTo(1); });
  it('gegensätzliche Tasten heben sich auf', () => expect(flight(['fly.up', 'fly.down', 'fly.left', 'fly.right'], down, 8, 1, false).length()).toBeCloseTo(0));
});
describe('Animationen', () => {
  it('jedes Wesen hat eindeutige Animationen mit Dauer', () => { for (const m of MOBS) for (const baby of [false, true]) { const all = animsOf({ id: m.id, baby }, true); expect(new Set(all.map((a) => a.id)).size, m.id).toBe(all.length); for (const a of all) expect(a.length, `${m.id} ${a.id}`).toBeGreaterThan(0); } });
  it('Arten nach Biom', () => { expect(kindsOf('chicken')!.options.map((o) => o.value)).toEqual(['temperate', 'warm', 'cold']); expect(kindsOf('sheep')!.key).toBe('color'); expect(kindsOf('creeper')).toBeUndefined(); });
  it('Partikel überstehen Speichern und Laden', () => {
    const rig = buildRig({ root: new Pose(), body: { at: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], cubes: [], kids: {} }, shapes: [], solids: [] });
    const dots = [{ at: [1, 2, 3], width: 0.5, height: 0.25, roll: 1, frame: 1, color: [1, 0.5, 0, 1] }] as never;
    const { doc, id } = putMob(defaultDoc(), newMob('warden'), '', rig, () => 'data:image/png;base64,AAAA', {}, [{ image: blankImage(4, 2), count: 2, lit: true, dots }]);
    const text = serialize(doc), back = parseProject(text).nodes[id].mob!;
    expect(back.fx).toEqual(doc.nodes[id].mob!.fx); expect(back.fx![0].dots).toEqual(dots);
    const bad = JSON.parse(text); bad.nodes[id].mob.fx[0].dots = '1,2,3,1,1,0,7,1,1,1,1 quatsch'; expect(parseProject(JSON.stringify(bad)).nodes[id].mob!.fx).toBeUndefined();
  });
});
describe('Rückseiten', () => {
  const face = { asset: 'a', uv: [0, 0, 1, 1] as [number, number, number, number], turn: 0 };
  const count = (cube: Parameters<typeof buildCube>[0], open: boolean) => buildCube(cube, 'a', open).getAttribute('position').count / 6;
  it('offene Quader sind auch von innen zu sehen', () => {
    const cube = { min: [0, 0, 0] as never, max: [3, 5, 3] as never, faces: { south: face, up: face } };
    expect(count(cube, false)).toBe(2); expect(count(cube, true)).toBe(4);
    const g = buildCube(cube, 'a', true), n = g.getAttribute('normal'), z = Array.from({ length: n.count }, (_, i) => n.getZ(i)); expect(z).toContain(-1); expect(z).toContain(1);
  });
  it('flache Teile bekommen nur die fehlende Seite', () => { const flat = { min: [0, 0, 1] as never, max: [3, 5, 1] as never }; expect(count({ ...flat, faces: { south: face, north: face } }, true)).toBe(2); expect(count({ ...flat, faces: { south: face } }, true)).toBe(2); });
  it('geschlossene Kisten in Maps bleiben einfach', () => {
    const solid = blankImage(64, 64); solid.data.fill(255); const holes = { ...solid, data: new Uint8ClampedArray(solid.data) }; holes.data[(20 * 64 + 20) * 4 + 3] = 0;
    expect(openPanels(box(solid, [0, 0], [0, 0, 0, 16, 16, 16]))).toHaveLength(6); expect(openPanels(box(holes, [0, 0], [0, 0, 0, 16, 16, 16]))).toHaveLength(12); expect(openPanels(box(blankImage(64, 64), [0, 0], [0, 0, 0, 16, 16, 16]))).toHaveLength(0);
  });
});

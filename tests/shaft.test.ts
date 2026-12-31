import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { boundsOf, emptyDoc, insertNode } from '../src/core/doc';
import { DEFAULT_LOOK, readLook, WALL_PRESETS, wallColors, wallsOf } from '../src/core/look';
import { createNode } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';
import { buildMoon } from '../src/core/scenery';
import { buildShaft } from '../src/core/shaft';
import { sliderScale } from '../src/ui/FieldRow';

const shaft = (more = {}) => createNode('shaft', { id: 's', props: more });
describe('Lichtsäule', () => {
  it('ist unten hell, läuft nach oben aus und bleibt in ihrer Hülle', () => {
    for (const form of ['box', 'round']) for (const steps of [0, 6]) for (const rays of [0, 100]) {
      const g = buildShaft(shaft({ form, steps, rays, flare: 0 }).props), p = g.getAttribute('position'), c = g.getAttribute('color');
      let low = 0, high = 0;
      for (let i = 0; i < p.count; i++) {
        expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i)))).toBeLessThanOrEqual(0.5001);
        if (p.getY(i) === 0) low = Math.max(low, c.getW(i));
        if (p.getY(i) > 0.95) high = Math.max(high, c.getW(i));
      }
      expect(low).toBeGreaterThan(0.6);
      expect(high).toBeLessThan(0.25);
    }
  });
  it('steht im Projekt und hat eine Hülle', () => {
    const doc = insertNode(emptyDoc(), shaft());
    expect(boundsOf(doc, ['s'], new Matrix4())!.max.y).toBeCloseTo(2.42);
    expect(parseProject(serialize(doc))).toEqual(doc);
  });
});
describe('Nebelwände, Linien und Sonne', () => {
  it('sind im Standard aus und haben bis zu fünf Stufen', () => {
    expect(wallsOf(DEFAULT_LOOK)).toEqual([]);
    expect(DEFAULT_LOOK).toMatchObject({ outlineTint: 0, outlineLight: 1, highlightTint: 0, highlightLight: 1, sunEdges: false });
    expect(readLook({ sunEdges: true }).sunEdges).toBe(true);
    for (const p of WALL_PRESETS) { const l = readLook({ ...DEFAULT_LOOK, ...p.value }); expect(l).toEqual({ ...DEFAULT_LOOK, ...p.value }); const at = wallsOf(l).map((w) => w.at); expect(at).toEqual([...at].sort((a, b) => a - b)); }
    expect(readLook({ walls: 99 }).walls).toBe(5);
    expect(wallColors('#c0d0e0', 3).wall3Color).toBe('#c0d0e0');
  });
  it('jeder Sonnenring hat seine Farbe und macht die Sonne größer', () => {
    const sun = (more = {}) => buildMoon(createNode('moon', { props: { phase: 'sun', ...more } }).props), wide = (g: ReturnType<typeof sun>) => { g.computeBoundingBox(); return g.boundingBox!.max.x; };
    expect(wide(sun({ ring1Width: 0, ring2Width: 0, ring3Width: 0 }))).toBeCloseTo(5 / 16);
    expect(wide(sun({ ring1Width: 2, ring2Width: 3, ring3Width: 1 }))).toBeCloseTo(11 / 16);
    const colors = (g: ReturnType<typeof sun>) => { const c = g.getAttribute('color'), s = new Set<string>(); for (let i = 0; i < c.count; i++) s.add([c.getX(i), c.getY(i), c.getZ(i)].map((v) => v.toFixed(2)).join()); return s; };
    expect(colors(sun({ color: '#ffffff', ring1Color: '#ff0000', ring2Color: '#00ff00', ring3Color: '#0000ff', ring2Alpha: 100, ring3Alpha: 100 }))).toEqual(new Set(['1.00,1.00,1.00', '1.00,0.00,0.00', '0.00,1.00,0.00', '0.00,0.00,1.00']));
  });
});
describe('Regler', () => {
  it('trifft Grenzen und Werte, große Bereiche haben unten mehr Weg', () => {
    for (const [min, max, def, step] of [[0, 1, 0.5, 0.01], [-135, 135, 0, 0.5], [0, 1000, 15, 0.1], [1, 3000, 60, 1], [0, 1000, 0, 0.2], [0.05, 60, 1, 0.05]]) {
      const s = sliderScale(min, max, def, step);
      expect([s.toValue(0), s.toValue(1000)]).toEqual([min, max]);
      expect(Math.abs(s.toValue(s.toSlider(def)) - def)).toBeLessThanOrEqual(Math.max(step, def * 0.02) + 1e-6);
    }
    expect(sliderScale(0, 1000, 15, 0.1).toValue(500)).toBeLessThan(100);
  });
});

import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { boundsOf, emptyDoc, insertNode } from '../src/core/doc';
import { changeEffect } from '../src/core/kinds';
import { buildEffect, effectBox, effectSprites, EFFECTS, type EffectKind } from '../src/core/effects';
import { createNode } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';

const ALL = Object.keys(EFFECTS) as EffectKind[], KINDS = ALL.filter((k) => 'solid' in EFFECTS[k]);
const propsOf = (kind: EffectKind, more = {}) => ({ ...createNode('effect').props, kind, ...EFFECTS[kind].props, ...more });
/** Jede Fläche zeigt nach außen, und zusammen schließen sie einen Rauminhalt ein. */
const volume = (g: BufferGeometry) => {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = (i: number) => new Vector3().fromBufferAttribute(p, i);
  let v = 0, wrong = 0;
  for (let i = 0; i < p.count; i += 3) {
    const a = at(i), cross = at(i + 1).sub(a).cross(at(i + 2).sub(a));
    if (cross.dot(new Vector3().fromBufferAttribute(n, i)) <= 0) wrong++;
    v += a.dot(cross) / 6;
  }
  expect(wrong).toBe(0);
  return v;
};

describe('Effekte', () => {
  it('jede Art ist geschlossen, bleibt ungefähr in ihrer Hülle und sieht immer gleich aus', () => {
    for (const kind of KINDS) for (const more of [{}, { count: 1 }, { spread: 4, height: 0.5, seed: 7 }]) {
      const p = propsOf(kind, more), g = buildEffect(p), b = effectBox(p);
      expect(volume(g), kind).toBeGreaterThan(0);
      g.computeBoundingBox();
      const slack = Math.max(0.35, (p.spread as number) * 0.3);
      g.boundingBox!.min.toArray().forEach((v, i) => expect(v, `${kind} min ${i}`).toBeGreaterThan(b.min[i] - slack));
      g.boundingBox!.max.toArray().forEach((v, i) => expect(v, `${kind} max ${i}`).toBeLessThan(b.max[i] + slack));
      expect([...buildEffect(p).getAttribute('position').array]).toEqual([...g.getAttribute('position').array]);
    }
  });
  it('mehr Anzahl füllt mehr, andere Verteilung ändert das Bild', () => {
    for (const kind of KINDS) {
      const count = EFFECTS[kind].props.count;
      expect(volume(buildEffect(propsOf(kind, { count: count * 3 }))), kind).toBeGreaterThan(volume(buildEffect(propsOf(kind))));
      expect([...buildEffect(propsOf(kind, { seed: 5 })).getAttribute('position').array.slice(0, 900)]).not.toEqual([...buildEffect(propsOf(kind)).getAttribute('position').array.slice(0, 900)]);
    }
  });
  it('flache Teilchen: jede Art ist da, bleibt in ihrer Hülle und hört auf Häufigkeit und Dichte', () => {
    for (const kind of ALL.filter((k) => k !== 'streaks')) {
      const p = propsOf(kind), { dots, frames, geometry } = effectSprites(p, null), b = effectBox(p);
      expect(frames.length, kind).toBeGreaterThan(0);
      expect(dots.length, kind).toBe(p.count);
      expect(geometry.getAttribute('position').count).toBe(dots.length * 4);
      expect(geometry.getAttribute('position').array.every(Number.isFinite) && geometry.getAttribute('corner').array.every(Number.isFinite), kind).toBe(true);
      for (const d of dots) d.at.forEach((v, i) => { expect(v, `${kind} ${i}`).toBeGreaterThan(b.min[i] - 0.6); expect(v, `${kind} ${i}`).toBeLessThan(b.max[i] + 0.6); });
      expect(effectSprites(p, null).dots).toEqual(dots);
      expect(effectSprites({ ...p, count: 200 }, null).dots.length).toBe(200);
    }
    const reach = (density: number) => { const { dots } = effectSprites(propsOf('leaves', { density, count: 300 }), null); return dots.reduce((s, d) => s + Math.hypot(d.at[0], d.at[2]), 0) / dots.length; };
    expect(reach(90)).toBeLessThan(reach(50) * 0.7);
    expect(reach(10)).toBeGreaterThan(reach(50) * 1.2);
  });
  it('alte Projekte behalten Würfel und die alte Sonne', () => {
    const doc = insertNode(insertNode(emptyDoc(), createNode('effect', { id: 'e' })), createNode('moon', { id: 'm', props: { phase: 'sun', color: '#ffffff' } }));
    const old = JSON.parse(serialize(doc));
    old.version = 14;
    for (const k of ['ring1Width', 'ring1Color', 'ring2Width', 'ring3Width']) delete old.nodes.m.props[k];
    delete old.nodes.e.props.style;
    const now = parseProject(JSON.stringify(old));
    expect(now.nodes.e.props.style).toBe('3d');
    expect(now.nodes.m.props).toMatchObject({ ring1Width: 2, ring1Color: '#eff1f5', ring2Width: 1, ring2Color: '#d8dce6', ring3Width: 0 });
  });
  it('Deckkraft landet im durchscheinenden Teil, Streifen verblassen nach hinten', () => {
    expect(buildEffect(propsOf('smoke')).groups.map((g) => g.materialIndex)).toEqual([0]);
    expect(buildEffect(propsOf('smoke', { opacity: 50 })).groups.map((g) => g.materialIndex)).toEqual([1]);
    const g = buildEffect(propsOf('streaks', { count: 1 })), p = g.getAttribute('position'), c = g.getAttribute('color');
    const alphas = Array.from({ length: p.count }, (_, i) => [p.getZ(i), c.getW(i)]).sort((a, b) => b[0] - a[0]);
    expect(alphas[0][1]).toBeGreaterThan(alphas[alphas.length - 1][1] * 3);
  });
  it('sehr feine und große Felder bleiben beherrschbar', () => {
    for (const kind of ['smoke', 'fire'] as const) expect(buildEffect(propsOf(kind, { size: 0.1, spread: 40, height: 40 })).getAttribute('position').count).toBeLessThan(4e6);
  });
  it('Wechsel der Art, Hülle und Projektdatei', () => {
    let doc = insertNode(emptyDoc(), createNode('effect', { id: 'e' }));
    doc = changeEffect(doc, 'e', 'fire');
    expect(doc.nodes.e.props).toMatchObject({ kind: 'fire', light: 8, color2: '#ee4a0c' });
    expect(boundsOf(doc, ['e'], new Matrix4())!.max.y).toBeCloseTo(1.76);
    expect(parseProject(serialize(doc))).toEqual(doc);
  });
});

import { describe, expect, it } from 'vitest';
import { defaultDoc } from '../src/core/hero';
import { applyLookPreset, BUILTIN_LOOKS, DEFAULT_LOOK, getLookPreset, readLook, readLookPreset } from '../src/core/look';
import { parseProject, serialize } from '../src/core/project';
import { halton } from '../src/render/Pipeline';

describe('Look', () => {
  it('Presets lassen sich anwenden, auslesen und als JSON weitergeben', () => {
    for (const { value } of BUILTIN_LOOKS) {
      expect(getLookPreset(applyLookPreset(defaultDoc(), value))).toEqual(value);
      expect(readLookPreset(JSON.parse(JSON.stringify(value)))).toEqual(value);
    }
  });
  it('lässt die Sonnenrichtung in Ruhe', () => {
    const doc = defaultDoc();
    const sun = Object.values(doc.nodes).find((n) => n.type === 'sun')!;
    const after = applyLookPreset(doc, BUILTIN_LOOKS.find((l) => l.name === 'Weich')!.value).nodes[sun.id];
    expect(after.rotation).toEqual(sun.rotation);
    expect(after.props.softness).toBe(5);
  });
  it('steht in der Projektdatei; alte Projekte bekommen den Standard', () => {
    const doc = applyLookPreset(defaultDoc(), BUILTIN_LOOKS[1].value);
    expect(parseProject(serialize(doc))).toEqual(doc);
    const { look: _, ...old } = JSON.parse(serialize(doc));
    expect(parseProject(JSON.stringify({ ...old, version: 3 })).look).toEqual(DEFAULT_LOOK);
  });
  it('begrenzt unsinnige Werte', () => {
    expect(readLook({ outline: 99, gradient: 'x', exposure: null })).toMatchObject({ outline: 1, gradient: DEFAULT_LOOK.gradient, exposure: 1 });
    expect(readLookPreset({ look: {}, ambient: { skyColor: 'rot' } })).toBeNull();
  });
  it('Versatz der Teilbilder ist im Mittel null', () => {
    for (const base of [2, 3, 5, 7]) {
      const mean = Array.from({ length: 64 }, (_, i) => halton(i + 1, base)).reduce((a, b) => a + b) / 64;
      expect(mean).toBeCloseTo(0.5, 1);
    }
  });
});

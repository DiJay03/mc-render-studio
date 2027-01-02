import { describe, expect, it } from 'vitest';
import { bonesOf } from '../src/core/character';
import { emptyDoc, flatten, type Doc } from '../src/core/doc';
import { defaultDoc, HERO, insertHero, wearSkin } from '../src/core/hero';
import { parseProject, serialize } from '../src/core/project';
import { proofBox } from '../src/viewport/frame';

const gear = (d: Doc) => Object.values(d.nodes).filter((n) => n.gear);
const figure = (d: Doc) => Object.values(d.nodes).find((n) => n.type === 'character')!;

describe('Blockbound', () => {
  it('neue Projekte beginnen mit Skin und Ausrüstung an den richtigen Körperteilen', () => {
    const d = defaultDoc(), f = figure(d), bones = bonesOf(d, f.id);
    expect(d.assets[f.props.skin as string].data).toMatch(/^data:image\/png;base64,/);
    expect(f.props.overlay).toBe('flat');
    expect(gear(d).map((n) => [n.name, n.parent])).toEqual([
      ['Abenteurer-Hut', bones.head], ['Halstuch', bones.body], ['Gürtel', bones.body], ['Rucksack', bones.body], ['Beintasche', bones.legR], ['Messer', bones.legL],
    ]);
    for (const n of Object.values(d.nodes)) for (const face of Object.values(n.cube?.faces ?? {})) expect(d.assets[face.asset].kind).toBe('texture');
  });
  it('zwei Figuren teilen sich die Bilder', () => {
    const one = insertHero(emptyDoc()), two = insertHero(one.doc);
    expect(Object.keys(two.doc.assets)).toHaveLength(Object.keys(one.doc.assets).length);
    expect(gear(two.doc)).toHaveLength(12);
  });
  it('ein eigener Skin blendet die Ausrüstung aus, zurück zu Blockbound wieder ein', () => {
    let d = defaultDoc();
    const { id } = figure(d);
    d = wearSkin(d, id, { name: 'Eigener', data: 'data:image/png;base64,AA' }, 'slim');
    expect(gear(d).some((n) => n.visible)).toBe(false);
    expect(d.nodes[id].props).toMatchObject({ overlay: '3d', model: 'slim' });
    // Was danach von Hand eingeblendet wird, bleibt beim nächsten Skin, wie es ist.
    d = { ...d, nodes: { ...d.nodes, [gear(d)[0].id]: { ...gear(d)[0], visible: true } } };
    d = wearSkin(d, id, null);
    expect(gear(d).filter((n) => n.visible)).toHaveLength(1);
    d = wearSkin(d, id, HERO, 'classic');
    expect(gear(d).every((n) => n.visible)).toBe(true);
    expect(d.nodes[id].props.overlay).toBe('flat');
  });
  it('übersteht Speichern und Laden', () => {
    const d = defaultDoc(), back = parseProject(serialize(d));
    expect(flatten(back)).toEqual(flatten(d));
    expect(gear(back)).toHaveLength(6);
  });
});

describe('Render-Vorschau', () => {
  const size = (width: number, height: number) => ({ width, height }) as Parameters<typeof proofBox>[3];
  it('passt ins Fenster und bleibt im Seitenverhältnis', () => {
    expect(proofBox(1000, 800, 0.5, size(3840, 2160))).toEqual({ x: 145, y: 200, width: 711, height: 400 });
  });
  it('wird nicht größer als das fertige Bild', () => {
    expect(proofBox(1000, 800, 0.9, size(256, 256))).toEqual({ x: 372, y: 272, width: 256, height: 256 });
  });
});

import { describe, expect, it } from 'vitest';
import { Box3 } from 'three';
import { insertNode } from '../src/core/doc';
import { defaultDoc } from '../src/core/hero';
import { readLook, readLookPreset, BUILTIN_LOOKS, DEFAULT_LOOK } from '../src/core/look';
import { createNode } from '../src/core/nodes';
import { buildPart } from '../src/core/partGeometry';
import { buildParticles } from '../src/core/particles';
import { parseProject, serialize } from '../src/core/project';
import { defaultSkin, pixelAt, PART_DEFS } from '../src/core/skin';

describe('Effekte', () => {
  it('Projekte und Presets ohne die neuen Werte sehen aus wie vorher', () => {
    const raw = JSON.parse(serialize(defaultDoc()));
    raw.version = 6;
    for (const k of ['ao', 'bloom', 'haze', 'vignette', 'toneMap', 'temperature', 'gradeAll', 'hazeColor', 'faceGradient', 'contourLight', 'fill', 'fog']) delete raw.look[k];
    for (const n of Object.values(raw.nodes) as { props: Record<string, unknown> }[]) { delete n.props.beam; delete n.props.glow; }
    const d = parseProject(JSON.stringify(raw));
    expect(d.look).toEqual(DEFAULT_LOOK);
    expect([d.look.ao, d.look.bloom, d.look.haze, d.look.vignette, d.look.toneMap]).toEqual([0, 0, 0, 0, 'none']);
    expect([d.look.faceGradient, d.look.contourLight, d.look.fill, d.look.fog]).toEqual([0, 0, 0, 0]);
    const old = JSON.parse(JSON.stringify(BUILTIN_LOOKS[0].value));
    delete old.sun.beam;
    expect(readLookPreset(old)!.sun!.beam).toBe(0);
    expect(readLook({ toneMap: 'x', hazeColor: 'rot', gradeAll: 1 })).toEqual(DEFAULT_LOOK);
  });
  it('Leucht-Skin färbt genau die passenden Pixel, auch in anderer Auflösung', () => {
    const glow = { size: 128, data: new Uint8ClampedArray(128 * 128 * 4) };
    // Pixel in der Mitte des Gesichts
    const [x, y] = pixelAt({ axis: 2, dir: 1 } as never, [2, 4, 7], [8, 8, 8], PART_DEFS.head.uv);
    for (let i = 0; i < 4; i++) glow.data.set([255, 0, 0, 255], ((y * 2 + (i >> 1)) * 128 + x * 2 + (i & 1)) * 4);
    const g = buildPart('head', false, 'off', defaultSkin(), glow).getAttribute('glow');
    let lit = 0;
    for (let i = 0; i < g.count; i++) if (g.getX(i) > 0.99 && g.getY(i) === 0) lit++;
    expect(lit).toBe(6);
    expect(buildPart('head', false, 'off', defaultSkin()).getAttribute('glow')).toBeUndefined();
  });
  it('Partikel bleiben im Raum und sind wiederholbar', () => {
    const make = (seed: number) => buildParticles(50, 0.05, [4, 2, 6], seed);
    const a = make(3), box = new Box3().setFromBufferAttribute(a.getAttribute('position') as never);
    expect(a.getAttribute('position').count).toBe(50 * 36);
    expect([box.max.x, box.max.y, box.max.z].every((v, i) => v < [2.05, 1.05, 3.05][i])).toBe(true);
    expect(make(3).getAttribute('position').array).toEqual(a.getAttribute('position').array);
    expect(make(4).getAttribute('position').array).not.toEqual(a.getAttribute('position').array);
    const d = insertNode(defaultDoc(), createNode('particles'));
    expect(parseProject(serialize(d))).toEqual(d);
  });
});

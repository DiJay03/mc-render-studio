import { describe, expect, it } from 'vitest';
import { builtinItem } from '../src/core/items';
import { DEFAULT_LOOK, readLook } from '../src/core/look';
import { createNode, NODE_DEFS, readField, type NodeType } from '../src/core/nodes';

const shown = (type: NodeType, props = {}) => NODE_DEFS[type].fields.filter((f) => !f.showIf || f.showIf({ ...createNode(type).props, ...props })).map((f) => f.key);

describe('Leuchtrand, flache Farben, Flecken', () => {
  it('sind in alten Projekten aus', () => {
    for (const [type, key, off] of [['character', 'halo', 0], ['text', 'flat', false], ['item', 'flat', false], ['box', 'flat', false], ['plane', 'flecks', 0]] as const)
      expect(readField(NODE_DEFS[type].fields.find((f) => f.key === key)!, undefined)).toBe(off);
    const { haloSize, ...old } = DEFAULT_LOOK;
    expect(readLook(old).haloSize).toBe(haloSize);
  });
  it('zeigen ihre Felder nur, wenn sie wirken', () => {
    expect(shown('character')).not.toContain('haloColor');
    expect(shown('character', { halo: 1 })).toContain('haloColor');
    expect(shown('text', { glow: 1 })).toContain('glowRange');
    expect(shown('text', { glow: 1, flat: true })).not.toContain('glowRange');
    expect(shown('plane')).not.toContain('fleckSize');
    expect(shown('plane', { flecks: 10, catcher: true })).toEqual(expect.arrayContaining(['fleckColor', 'fleckColor2', 'fleckSize', 'seed']));
  });
  it('die Schaufel hat ein breites Blatt am durchgehenden Stiel', () => {
    const { data, width } = builtinItem('shovel', '#ffd93b'), on = (x: number, y: number) => data[((15 - y) * width + x) * 4 + 3] > 0;
    for (let i = 0; i < 15; i++) expect(on(i, i), `Diagonale ${i}`).toBe(true);
    const across = (a: number) => Array.from({ length: 16 }, (_, x) => x).filter((x) => a - x >= 0 && a - x < 16 && on(x, a - x)).length;
    expect(Math.max(...[22, 23, 24, 25, 26].map(across))).toBeGreaterThanOrEqual(4);
    expect(across(10)).toBeLessThanOrEqual(3);
  });
});

import { describe, expect, it } from 'vitest';
import { BoxGeometry, type BufferGeometry } from 'three';
import { originOfCell } from '../src/core/blocks';
import { buildItem, builtinItem } from '../src/core/items';
import { blockFlames, blockLight, blockPoints, detectGlow, flickerAt, gatherLights, LIGHT_PRESETS, MAX_LIGHTS, pointsOf, presetProps, spotsOf, type Source } from '../src/core/lights';
import { createNode, NODE_DEFS } from '../src/core/nodes';
import { blankImage, rgb } from '../src/core/pixels';

const torch = () => spotsOf(buildItem(builtinItem('torch', '#ffffff'), 'straight', 1), null);
const source = (more: Partial<Source> = {}): Source => ({ owner: 'a', points: [{ at: [0, 0, 0], color: [1, 0.5, 0.1], weight: 2 }], shine: 10, aura: 1, size: 2, color: null, ...more });
/** Bild, das links dunkel und rechts gelb ist */
const half = () => { const i = blankImage(8, 8); for (let n = 0; n < 64; n++) i.data.set([...(n % 8 < 4 ? [60, 62, 70] : [255, 220, 90]), 255], n * 4); return i; };

describe('Leuchtende Stellen lesen', () => {
  it('an der Fackel leuchtet der Kopf, nicht der Stiel', () => {
    const spots = torch(), { glowColor, glowRange } = detectGlow(spots), points = pointsOf(spots, glowColor, glowRange), sum = points.reduce((s, p) => s + p.weight, 0);
    expect(rgb(glowColor)[0]).toBeGreaterThan(230);
    const y = points.reduce((s, p) => s + p.at[1] * p.weight, 0) / sum, top = Math.max(...spots.map((s) => s.at[1])), low = Math.min(...spots.map((s) => s.at[1]));
    expect(y).toBeGreaterThan(low + (top - low) * 0.7);
  });
  it('liest Texturen von Modellen', () => {
    const spots = spotsOf(new BoxGeometry(1, 1, 1) as BufferGeometry, half()), found = detectGlow(spots);
    expect(spots.reduce((s, q) => s + q.area, 0)).toBeCloseTo(6);
    expect(found.glowColor).toBe('#ffdc5a');
    expect(found.glowRange).toBeLessThan(40);
    // Auf der Vorderseite liegt die gelbe Hälfte rechts.
    const front = pointsOf(spots.filter((s) => s.at[2] > 0.49), found.glowColor, found.glowRange);
    expect(Math.min(...front.map((p) => p.at[0]))).toBeGreaterThan(0);
  });
  it('bei nur einer Farbe leuchtet alles', () => expect(detectGlow(spotsOf(new BoxGeometry(1, 1, 1), null, [0.5, 0.5, 0.5])).glowRange).toBe(100));
});

describe('Lichter verteilen', () => {
  it('ein Objekt gibt zusammen immer seine eingestellte Stärke ab', () => {
    const points = Array.from({ length: 30 }, (_, n) => ({ at: [n / 5, 0, 0] as [number, number, number], color: [1, 1, 1] as [number, number, number], weight: 1 + n % 3 }));
    const out = gatherLights([source({ points: points.slice(0, 12) }), source({ points: points.slice(12) })], [0, 0, 5]);
    expect(out.length).toBeLessThanOrEqual(4);
    expect(out.reduce((s, l) => s + l.shine, 0)).toBeCloseTo(10);
  });
  it('Docht geht vor Pixel, die Farbe bleibt die der Pixel; der Ersatz gilt nur ohne Pixel', () => {
    const wick = source({ anchor: true, points: [{ at: [0, 3, 0], color: [1, 1, 1], weight: 1 }] }), spare = source({ spare: true, points: [{ at: [0, 9, 0], color: [1, 1, 1], weight: 1 }] });
    const [a] = gatherLights([source(), wick], [0, 0, 0]);
    expect(a.at.y).toBe(3);
    expect(a.color[2]).toBeLessThan(0.2);
    expect(gatherLights([source(), spare], [0, 0, 0])[0].at.y).toBe(0);
    expect(gatherLights([spare], [0, 0, 0])[0].at.y).toBe(9);
    expect(gatherLights([source({ shine: 0, aura: 0 })], [0, 0, 0])).toEqual([]);
  });
  it('bei zu vielen bleiben die nächsten', () => {
    const many = Array.from({ length: 60 }, (_, n) => source({ owner: `${n}`, points: [{ at: [n, 0, 0], color: [1, 1, 1], weight: 1 }] })), out = gatherLights(many, [0, 0, 0]);
    expect(out).toHaveLength(MAX_LIGHTS);
    expect(Math.max(...out.map((l) => l.at.x))).toBe(MAX_LIGHTS - 1);
  });
  it('Flackern schließt sich ohne Sprung und bleibt hell', () => {
    expect(flickerAt(100, 100, 3)).toBeCloseTo(flickerAt(100, 0, 3));
    for (let n = 0; n < 100; n++) { expect(flickerAt(100, n)).toBeGreaterThan(0.25); expect(flickerAt(100, n)).toBeLessThanOrEqual(1); }
    expect(flickerAt(0, 37)).toBe(1);
  });
});

describe('Blöcke', () => {
  const light = (name: string) => blockLight(`stone||${name}`, name);
  it('kennt Zustand und Docht', () => {
    expect(light('stone')).toBeNull();
    expect(light('candle[candles=2,lit=false]')).toBeNull();
    expect(light('redstone_lamp[lit=false]')).toBeNull();
    expect(light('redstone_lamp[lit=true]')).not.toBeNull();
    expect(light('campfire[lit=false]')).toBeNull();
    expect(light('red_candle[candles=4,lit=true]')!.flames).toHaveLength(4);
    expect(light('soul_torch')!.soul).toBe(true);
    expect(light('soul_lantern[hanging=true]')!.color).not.toBe(light('lantern[hanging=true]')!.color);
    expect(light('lantern[hanging=false]')!.flames).toEqual([]);
    // Eine Fackel an der Nordwand neigt sich nach Süden ... und sitzt deshalb auf der Nordhälfte des Blocks.
    expect(light('wall_torch[facing=south]')!.at[2]).toBeLessThan(0.5);
    expect(blockLight('lava', null)).not.toBeNull();
  });
  it('fasst einen Lavasee zusammen, Fackeln bleiben einzeln', () => {
    const cells = Object.fromEntries(Array.from({ length: 81 }, (_, n) => [`${n % 9},0,${Math.floor(n / 9)}`, 'lava']));
    expect(blockPoints(cells, originOfCell, 0, 0)).toHaveLength(9);
    const torches = { '0,0,0': 'stone||torch', '1,0,0': 'stone||torch', '2,0,0': 'stone||soul_torch' };
    expect(blockPoints(torches, originOfCell, 0, 0)).toHaveLength(3);
    expect(blockFlames(torches, originOfCell).map((f) => f.soul)).toEqual([false, false, true]);
  });
});

describe('Voreinstellungen', () => {
  it('benutzen nur vorhandene Felder mit gültigen Werten und lassen sich ausschalten', () => {
    for (const type of ['item', 'model', 'box', 'character', 'text', 'plant'] as const) for (const name of Object.keys(LIGHT_PRESETS)) {
      const { props } = createNode(type), set = presetProps(name, props, { glowColor: '#ffcc00', glowRange: 20 });
      for (const [k, v] of Object.entries(set)) {
        const f = NODE_DEFS[type].fields.find((q) => q.key === k)!;
        expect(f, `${type}.${k}`).toBeDefined();
        if (f.kind === 'number') { expect(v).toBeGreaterThanOrEqual(f.min); expect(v).toBeLessThanOrEqual(f.max); }
      }
      const off = { ...props, ...set };
      expect({ ...off, ...presetProps('off', off, null), haloColor: props.haloColor }).toEqual(props);
    }
  });
  it('eine eigene Verzauberung bleibt', () => {
    const props = { ...createNode('item').props, enchanted: true, glintColor: '#ff0000' };
    expect(presetProps('lantern', props, null).enchanted).toBeUndefined();
  });
});

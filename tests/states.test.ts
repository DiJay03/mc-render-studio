import { describe, expect, it } from 'vitest';
import { addHidden, changeState } from '../src/core/blockStates';
import { buildAtlas, buildBlocks } from '../src/core/blocks';
import { crackImage, crackPanels, readCracks, setCrack } from '../src/core/cracks';
import { insertNode, updateNode, withImage } from '../src/core/doc';
import { defaultDoc } from '../src/core/hero';
import { galleryOf } from '../src/core/gallery';
import { gripOf, holdFor } from '../src/core/items';
import { statesOf } from '../src/core/itemStates';
import { ModelBook } from '../src/core/models';
import { createNode } from '../src/core/nodes';
import { blankImage } from '../src/core/pixels';
import { parseProject, serialize } from '../src/core/project';
import { activeCell, useStore } from '../src/core/store';

const items = ['bow', 'bow_pulling_0', 'bow_pulling_1', 'bow_pulling_2', 'crossbow_standby', 'crossbow_pulling_0', 'crossbow_arrow', 'crossbow_firework', 'tipped_arrow', 'spectral_arrow', 'arrow', 'elytra', 'elytra_broken', 'clock_00', 'clock_01', 'clock_02', 'bundle', 'bundle_open_back', 'bundle_open_front', 'disc_fragment_5', 'leather_boots', 'leather_boots_overlay', 'fishing_rod', 'fishing_rod_cast'].map((n) => `item/${n}`);
const has = (t: string) => items.includes(t);

describe('Zustände von Items', () => {
  it('findet sie an den Namen der Bilder', () => {
    expect(statesOf('bow', has).map((s) => s.label)).toEqual(['Normal', 'Leicht gespannt', 'Halb gespannt', 'Voll gespannt']);
    expect(statesOf('crossbow', has).map((s) => s.key)).toEqual(['item/crossbow_standby', 'item/crossbow_pulling_0', 'item/crossbow_arrow', 'item/crossbow_firework']);
    expect(statesOf('bundle', has)[1]).toMatchObject({ label: 'Offen', textures: ['item/bundle_open_back', 'item/bundle_open_front'] });
    expect(statesOf('clock', has)).toHaveLength(3);
    expect(statesOf('tipped', has)).toEqual([]);
  });
  it('zeigt jeden Gegenstand nur einmal in der Auswahl', () => {
    const ids = galleryOf(items).filter((e) => e.shelf === 'item').map((e) => e.id.slice(5)).sort();
    expect(ids).toEqual(['arrow', 'bow', 'bundle', 'clock', 'crossbow', 'disc_fragment_5', 'elytra', 'fishing_rod', 'leather_boots', 'spectral_arrow', 'tipped_arrow']);
  });
  it('hält den Bogen beim Spannen an derselben Stelle', () => {
    const a = blankImage(16, 16), b = blankImage(16, 16);
    b.data.fill(255);
    expect(holdFor('item/bow', a)).toBe('bow');
    expect(holdFor('item/crossbow', a)).toBe('crossbow');
    expect(gripOf(a, 'bow')).toEqual(gripOf(b, 'bow'));
  });
  it('merkt sich die Herkunft eines Bildes im Projekt', () => {
    const from = { entry: 'item/bow', state: 'item/bow_pulling_2', pack: 'none' }, item = createNode('item');
    let [doc, image] = withImage(insertNode(defaultDoc(), item), { name: 'Bogen', data: 'data:image/png;base64,AAAA', kind: 'item', from });
    doc = updateNode(doc, item.id, { props: { ...item.props, image, hold: 'bow' } });
    expect(withImage(doc, doc.assets[image])[1]).toBe(image);
    expect(withImage(doc, { ...doc.assets[image], from: { ...from, state: '' } })[1]).not.toBe(image);
    const back = parseProject(serialize(doc));
    expect(back.assets[image].from).toEqual(from);
    expect(back.nodes[item.id].props.hold).toBe('bow');
    const bad = parseProject(serialize({ ...doc, assets: { [image]: { ...doc.assets[image], from: { ...from, pack: 'x' } } } }));
    expect(bad.assets[image].from).toBeUndefined();
  });
});

describe('Zustände von Blöcken', () => {
  it('liest die Eigenschaften aus der Blockstate-Datei', async () => {
    const files: Record<string, unknown> = {
      'minecraft/blockstates/furnace.json': { variants: { 'facing=north,lit=false': {}, 'facing=south,lit=true': {} } },
      'minecraft/blockstates/wall.json': { multipart: [{ when: { up: 'true' }, apply: {} }, { when: { OR: [{ north: 'low|tall' }] }, apply: {} }, { apply: {} }] },
      'minecraft/blockstates/stone.json': { variants: { '': {} } },
    };
    const book = new ModelBook({ has: () => true, json: async (p) => (files[p] ? [files[p]] : []) });
    expect(await book.options('furnace')).toEqual({ facing: ['north', 'south'], lit: ['false', 'true'] });
    expect(await book.options('wall')).toEqual({ up: ['false', 'true'], north: ['none', 'low', 'tall'] });
    expect(await book.options('stone')).toEqual({});
    expect(addHidden('chest', {}, {})).toMatchObject({ facing: expect.any(Array), type: ['single', 'left', 'right'] });
    expect(addHidden('oak_sign', {}, {}).rotation).toHaveLength(16);
    expect(addHidden('stone', {}, {})).toEqual({});
  });
  it('öffnet beide Hälften einer Tür', () => {
    const door = (half: string) => `planks||oak_door[facing=north,half=${half},open=false]`, cells = changeState({ '0,0,0': door('lower'), '0,1,0': door('upper'), '0,2,0': door('lower') }, '0,1,0', 'open', 'true');
    expect(cells['0,0,0']).toContain('open=true');
    expect(cells['0,1,0']).toContain('open=true');
    expect(cells['0,2,0']).toContain('open=false');
  });
  it('gibt auch eingebauten Blöcken einen Zustand', () => {
    expect(changeState({ '0,0,0': 'log' }, '0,0,0', 'axis', 'x')['0,0,0']).toBe('log|ax|oak_log[axis=x]');
  });
});

describe('Risse vom Abbauen', () => {
  it('liegen auf allen sechs Seiten, auch ohne Pack', () => {
    const cells = { '2,3,4': 'stone' }, image = crackImage(null, 9), panels = crackPanels('2,3,4', buildBlocks(cells, buildAtlas(['stone'], {}), 0), [], image);
    expect(panels).toHaveLength(6);
    for (const p of panels) { expect(Math.min(...p.uv)).toBe(0); expect(Math.max(...p.uv)).toBe(1); }
    const count = (n: number) => crackImage(null, n).data.filter((v, i) => i % 4 === 3 && v > 0).length;
    expect(count(0)).toBeGreaterThan(0);
    for (let n = 1; n < 10; n++) expect(count(n)).toBeGreaterThan(count(n - 1));
  });
  it('bleiben im Projekt und verschwinden mit dem Block', () => {
    expect(setCrack({ a: 1 }, 'a', null)).toBeUndefined();
    expect(readCracks({ '0,0,0': 3, '1,0,0': 4, '0,0,1': 99 }, { '0,0,0': 'stone', '0,0,1': 'stone' })).toEqual({ '0,0,0': 3 });
    const node = createNode('blocks', { cells: { '0,0,0': 'stone', '1,0,0': 'dirt' }, cracks: { '0,0,0': 5 } }), s = useStore.getState();
    s.load(insertNode(defaultDoc(), node));
    expect(parseProject(serialize(useStore.getState().doc)).nodes[node.id].cracks).toEqual({ '0,0,0': 5 });
    s.select([node.id]);
    s.set({ cell: { node: node.id, key: '0,0,0' } });
    expect(activeCell(useStore.getState())).toBe('0,0,0');
    s.removeSelected();
    const left = useStore.getState().doc.nodes[node.id];
    expect(left.cells).toEqual({ '1,0,0': 'dirt' });
    expect(left.cracks).toBeUndefined();
  });
});

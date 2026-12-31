import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { applyStroke, blockFaces, BLOCKS, buildAtlas, buildBlocks, cellBox, LANDS, MAX_CELLS, strokeCells, type Cells } from '../src/core/blocks';
import { boundsOf, emptyDoc, insertNode, updateNode } from '../src/core/doc';
import { createNode } from '../src/core/nodes';
import { changePlant } from '../src/core/kinds';
import { parseProject, serialize } from '../src/core/project';
import { buildClouds, buildMoon, buildPlants, buildWater, PHASES, plantBox, PLANTS } from '../src/core/scenery';

const atlasOf = (c: Cells) => buildAtlas([...new Set(Object.values(c))].sort(), {});
const faces = (c: Cells) => (buildBlocks(c, atlasOf(c), 0.2).getIndex()?.count ?? 0) / 6;
/** Rauminhalt über den Satz von Gauß: stimmt nur, wenn alles geschlossen ist und nach außen zeigt. */
const volume = (g: BufferGeometry) => {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), index = g.getIndex(), at = (i: number) => new Vector3().fromBufferAttribute(p, index ? index.getX(i) : i);
  let v = 0;
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)], cross = b.clone().sub(a).cross(c.clone().sub(a));
    expect(cross.dot(new Vector3().fromBufferAttribute(n, index ? index.getX(i) : i))).toBeGreaterThan(0);
    v += a.dot(cross) / 6;
  }
  return v;
};
const finite = (g: BufferGeometry) => [...g.getAttribute('position').array].every(Number.isFinite);

describe('Blöcke', () => {
  it('zeigt nur sichtbare Seiten, geschlossen und nach außen', () => {
    expect(faces({ '0,0,0': 'stone' })).toBe(6);
    expect(faces({ '0,0,0': 'stone', '1,0,0': 'dirt' })).toBe(10);
    // Durch Glas sieht man den Stein, aber nicht die Seite des Glases.
    expect(faces({ '0,0,0': 'stone', '1,0,0': 'glass' })).toBe(11);
    expect(faces({ '0,0,0': 'water', '1,0,0': 'water' })).toBe(10);
    const l = { '0,0,0': 'stone', '1,0,0': 'dirt', '0,1,0': 'grass', '-3,2,5': 'lava' };
    expect(volume(buildBlocks(l, atlasOf(l), 0))).toBeCloseTo(4);
    expect(cellBox(l)).toEqual({ min: [-3, 0, 0], max: [2, 3, 6] });
  });
  it('jede Seite zeigt ihr eigenes Bild richtig herum', () => {
    const c = { '0,0,0': 'grass' }, atlas = atlasOf(c), g = buildBlocks(c, atlas, 0), data = atlas.texture.image.data as Uint8Array, w = atlas.cols * atlas.size;
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
    for (let q = 0; q < 6; q++) {
      const face = n.getY(q * 4) > 0 ? 0 : n.getY(q * 4) < 0 ? 2 : 1, image = blockFaces('grass')[face];
      const colors = new Set<string>();
      for (let i = 0; i < 4; i++) {
        const x = Math.floor(uv.getX(q * 4 + i) * w), y = Math.floor(uv.getY(q * 4 + i) * atlas.rows * atlas.size), got = [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 3)].join();
        const corner = (cx: number, cy: number) => [...image.data.slice((cy * 16 + cx) * 4, (cy * 16 + cx) * 4 + 3)].join();
        // Oben an der Seite liegt Gras, unten Erde.
        if (face === 1) expect([corner(0, p.getY(q * 4 + i) ? 0 : 15), corner(15, p.getY(q * 4 + i) ? 0 : 15)]).toContain(got);
        else colors.add(got), expect([corner(0, 0), corner(15, 0), corner(0, 15), corner(15, 15)]).toContain(got);
      }
    }
  });
  it('Setzen, Ersetzen und Entfernen', () => {
    const land = LANDS[0].build(), at = [2, 0, 3] as [number, number, number];
    const plate = applyStroke(land, 'add', strokeCells(3, 'add', at, 1, 'gold'));
    expect(Object.values(plate).filter((m) => m === 'gold')).toHaveLength(9);
    expect(applyStroke(plate, 'add', strokeCells(1, 'add', at, 1, 'lava'))).toBe(plate);
    expect(applyStroke(plate, 'paint', strokeCells(1, 'paint', at, 1, 'lava'))['2,0,3']).toBe('lava');
    expect(applyStroke(land, 'paint', strokeCells(1, 'paint', at, 1, 'lava'))).toBe(land);
    expect(applyStroke(plate, 'remove', strokeCells(3, 'remove', at, 1, ''))).toEqual(land);
    // Seitlich angeklickt liegt die 3×3-Fläche in der Wand.
    expect(new Set(strokeCells(3, 'add', at, 0, 'x').map(([c]) => c[0]))).toEqual(new Set([2]));
    for (const kind of ['tree', 'fir'] as const) {
      const cells = applyStroke({}, 'add', strokeCells(kind, 'add', [5, 0, -4], 1, ''));
      expect(cells['5,0,-4']).toBe('log');
      expect(cellBox(cells)!.min[1]).toBe(0);
      expect(Object.keys(cells).length).toBeGreaterThan(20);
    }
    const full = Object.fromEntries(Array.from({ length: MAX_CELLS }, (_, i) => [`${i % 200},${Math.floor(i / 200)},0`, 'dirt']));
    expect(applyStroke(full, 'add', [[[0, 0, 9], 'dirt']])).toBe(full);
    expect(applyStroke({}, 'add', [[[0, 257, 0], 'dirt']])).toEqual({});
  });
  it('Grundlagen sind gültig, und in der Mitte steht man auf Höhe 0', () => {
    for (const { name, build } of LANDS) {
      const cells = build();
      for (const m of new Set(Object.values(cells))) expect(BLOCKS[m], name).toBeDefined();
      for (const x of [-1, 0]) for (const z of [-1, 0]) { expect(cells[`${x},-1,${z}`], name).toBeDefined(); expect(cells[`${x},0,${z}`], name).toBeUndefined(); }
    }
  });
  it('überstehen Speichern und Laden, Fremdes wird aussortiert', () => {
    let doc = insertNode(emptyDoc(), createNode('blocks', { id: 'b', cells: { ...LANDS[4].build(), '3,9,3': 'mine' } }));
    doc = { ...doc, assets: { mine: { name: 'Eigen', data: 'data:image/png;base64,AAAA', kind: 'block' }, weg: { name: 'x', data: 'data:image/png;base64,BBBB', kind: 'block' } } };
    const text = serialize(doc), back = parseProject(text);
    expect(back.nodes.b).toEqual(doc.nodes.b);
    expect(Object.keys(back.assets)).toEqual(['mine']);
    expect(back.assets.mine.kind).toBe('block');
    const raw = JSON.parse(text);
    raw.nodes.b.cells = { stone: '1,2,3 böse 4,5 9999,0,0', constructor: '0,0,0', dirt: 7 };
    expect(parseProject(JSON.stringify(raw)).nodes.b.cells).toEqual({ '1,2,3': 'stone', '0,0,0': 'stone' });
  });
});

describe('Landschaft', () => {
  it('Wolken, Wasser und Mond: sauber geschlossen, gleiche Zahl gleiches Bild, Regler wirken', () => {
    const c = createNode('clouds').props, area: [number, number, number] = [48, 0.8, 30];
    const cover = (p: typeof c) => volume(buildClouds(p, area)) / (48 * 0.8 * 30);
    expect(cover(c)).toBeCloseTo(0.3, 1);
    expect(cover({ ...c, amount: 70 })).toBeCloseTo(0.7, 1);
    expect(cover({ ...c, amount: 0 })).toBe(0);
    expect(cover({ ...c, style: 'puffy' })).toBeGreaterThan(0.1);
    expect([...buildClouds(c, area).getAttribute('position').array]).toEqual([...buildClouds(c, area).getAttribute('position').array]);
    const w = createNode('water').props, sea = buildWater(w, [14, 0.6, 14]);
    sea.computeBoundingBox();
    expect(sea.boundingBox!.max.y).toBe(0);
    expect(sea.boundingBox!.min.y).toBeCloseTo(-0.6);
    expect(finite(buildWater({ ...w, waves: 8 }, [0.1, 0.05, 300]))).toBe(true);
    for (const phase of Object.keys(PHASES)) expect(volume(buildMoon({ ...createNode('moon').props, phase }))).toBeGreaterThan(0);
  });
  it('Pflanzen bleiben in ihrer Hülle, Ranken hängen', () => {
    for (const plant of Object.keys(PLANTS)) for (const count of [1, 12]) {
      const p = { ...createNode('plant').props, plant, count, color: PLANTS[plant].tint! }, g = buildPlants(p), b = plantBox(p);
      g.computeBoundingBox();
      expect(finite(g) && g.getAttribute('position').count > 0, plant).toBe(true);
      const slack = 0.3;
      g.boundingBox!.min.toArray().forEach((v, i) => expect(v, `${plant} ${count}`).toBeGreaterThan(b.min[i] - slack));
      g.boundingBox!.max.toArray().forEach((v, i) => expect(v, `${plant} ${count}`).toBeLessThan(b.max[i] + slack));
      if (count === 1) expect(PLANTS[plant].hangs ? g.boundingBox!.max.y : g.boundingBox!.min.y, plant).toBeCloseTo(0);
    }
    let doc = insertNode(emptyDoc(), createNode('plant', { id: 'p' }));
    doc = changePlant(doc, 'p', 'vine');
    expect(boundsOf(doc, ['p'], new Matrix4())!.min.y).toBeCloseTo(0.01);
    expect(changePlant(doc, 'p', 'fern').nodes.p.position[1]).toBeCloseTo(0.01);
    expect(boundsOf(updateNode(insertNode(doc, createNode('blocks', { id: 'e' })), 'e', {}), ['e'], new Matrix4())).toBeNull();
  });
});

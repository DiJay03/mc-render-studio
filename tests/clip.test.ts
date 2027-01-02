import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { bonesOf, insertCharacter } from '../src/core/character';
import { copyNodes, movable, pasteNodes, turnTo, ungroup } from '../src/core/clip';
import { boundsOf, emptyDoc, flatten, groupNodes, insertNode, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { defaultDoc, insertHero } from '../src/core/hero';
import { createNode } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';
import { Matrix4 } from 'three';

const named = (d: Doc, name: string) => Object.values(d.nodes).find((n) => n.name === name)!;
const at = (d: Doc, id: string) => new Vector3().setFromMatrixPosition(worldMatrix(d, id)).toArray().map((v) => Math.round(v * 1e4) / 1e4);

describe('Kopieren und Einfügen', () => {
  it('bringt Objekte samt Bildern in ein anderes Projekt, an dieselbe Stelle', () => {
    const d = defaultDoc(), figure = named(d, 'Figur'), clip = copyNodes(d, [figure.id])!;
    const next = pasteNodes(emptyDoc(), clip);
    expect(next.doc.roots).toEqual(next.ids);
    expect(flatten(next.doc)).toHaveLength(flatten(d, [figure.id]).length);
    expect(Object.values(next.doc.nodes).filter((n) => n.gear)).toHaveLength(6);
    for (const n of Object.values(next.doc.nodes)) for (const f of Object.values(n.cube?.faces ?? {})) expect(next.doc.assets[f.asset]).toBeDefined();
    expect(parseProject(serialize(next.doc)).roots).toHaveLength(1);
  });
  it('ein Hut kommt auf den Kopf der ausgewählten Figur', () => {
    const d = defaultDoc(), other = insertCharacter(d, { position: [3, 0, 0] }), hat = named(d, 'Abenteurer-Hut');
    const next = pasteNodes(other.doc, copyNodes(d, [hat.id])!, other.id), copy = next.doc.nodes[next.ids[0]];
    expect(copy.parent).toBe(bonesOf(other.doc, other.id).head);
    expect(copy.position).toEqual(hat.position);
    // Auf einer anderen Figur ist er kein Teil von Blockbounds Ausrüstung mehr.
    expect(copy.gear).toBeUndefined();
  });
  it('ohne Ziel landet er frei an seiner Stelle, mit Punkt auf dem Punkt', () => {
    const d = insertHero(emptyDoc(), { position: [2, 1, 0] }).doc, hat = named(d, 'Abenteurer-Hut'), clip = copyNodes(d, [hat.id])!;
    const free = pasteNodes(emptyDoc(), clip);
    expect(at(free.doc, free.ids[0])).toEqual(at(d, hat.id));
    const put = pasteNodes(d, clip, null, new Vector3(5, 2, -3)), box = boundsOf(put.doc, put.ids, new Matrix4())!;
    expect(put.doc.nodes[put.ids[0]].parent).toBeNull();
    expect([box.min.y, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2].map((v) => Math.round(v * 1e3) / 1e3)).toEqual([2, 5, -3]);
  });
  it('Körperteile lassen sich nicht einzeln kopieren', () => {
    const { doc, id } = insertCharacter(emptyDoc()), { head } = bonesOf(doc, id);
    expect(movable(doc, [head!])).toEqual([]);
    expect(copyNodes(doc, [head!])).toBeNull();
  });
});

describe('Gruppen und Drehen', () => {
  it('Auflösen lässt alles an seinem Platz', () => {
    let d = insertNode(insertNode(emptyDoc(), createNode('box', { id: 'a', position: [1, 2, 3] })), createNode('box', { id: 'b', position: [4, 0, 0] }));
    const g = groupNodes(d, ['a', 'b']);
    d = updateNode(g.doc, g.group!, { rotation: [0, 90, 0], position: [1, 1, 1] });
    const before = [at(d, 'a'), at(d, 'b')], next = ungroup(d, g.group!);
    expect(next.doc.roots).toEqual(['a', 'b']);
    expect([at(next.doc, 'a'), at(next.doc, 'b')]).toEqual(before);
  });
  it('zur Kamera drehen gilt auch in gedrehten Gruppen', () => {
    let d = insertNode(emptyDoc(), createNode('group', { id: 'g', rotation: [0, 40, 0] }));
    d = turnTo(insertNode(d, createNode('box', { id: 'a', position: [1, 0, 0] }), 'g'), 'a', new Vector3(5, 3, 2));
    const from = new Vector3().setFromMatrixPosition(worldMatrix(d, 'a')), ahead = new Vector3(0, 0, 1).transformDirection(worldMatrix(d, 'a')), want = new Vector3(5, 0, 2).sub(from.setY(0)).normalize();
    expect(ahead.distanceTo(want)).toBeLessThan(1e-3);
  });
});

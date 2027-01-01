import { describe, expect, it } from 'vitest';
import { insertCharacter } from '../src/core/character';
import { attachTo } from '../src/core/attach';
import { emptyDoc, insertNode, updateNode } from '../src/core/doc';
import { changeLines } from '../src/core/kinds';
import { LINE_GROUPS, lineKey, lineOwner, lineReach, linesOf } from '../src/core/lines';
import { DEFAULT_LOOK } from '../src/core/look';
import { createNode } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';

const scene = () => {
  const { doc, id } = insertCharacter(emptyDoc()), item = createNode('item'), build = createNode('blocks');
  return { doc: insertNode(attachTo(insertNode(doc, item), item.id, id, 'handR'), build), figure: id, item: item.id, build: build.id };
};
describe('Linien je Objekt', () => {
  it('ohne eigene Einstellung gilt der Look', () => {
    const { doc, figure, item, build } = scene();
    for (const id of [figure, item, build]) expect(linesOf(lineOwner(doc.nodes, id))).toBeNull();
  });
  it('beginnt mit dem, was gerade gilt, und lässt den Rest in Ruhe', () => {
    const { doc, build, figure } = scene(), look = { ...DEFAULT_LOOK, outline: 0.31, highlightColor: '#ff8800', sunEdges: true }, next = changeLines({ ...doc, look }, build, 'own');
    const own = linesOf(lineOwner(next.nodes, build))!;
    for (const g of LINE_GROUPS) for (const f of g.fields) expect(own[f.key], f.key).toBe(look[f.key]);
    expect(linesOf(lineOwner(next.nodes, figure))).toBeNull();
    expect(next.look).toBe(look);
  });
  it('was die Figur trägt, folgt ihr, bis es eigene Linien hat', () => {
    const { doc, figure, item } = scene();
    let d = changeLines(doc, figure, 'own');
    d = updateNode(d, figure, { props: { ...d.nodes[figure].props, [lineKey('outlineWidth')]: 4 } });
    expect(linesOf(lineOwner(d.nodes, item))!.outlineWidth).toBe(4);
    d = changeLines(d, item, 'own');
    expect(d.nodes[item].props[lineKey('outlineWidth')]).toBe(4);
    expect(lineOwner(d.nodes, item)!.id).toBe(item);
    d = changeLines(d, item, 'none');
    expect(linesOf(lineOwner(d.nodes, item))).toMatchObject({ outline: 0, highlight: 0, seam: 0 });
    expect(linesOf(lineOwner(changeLines(d, item, 'own').nodes, item))!.outline).toBe(DEFAULT_LOOK.outline);
  });
  it('Speichern, Laden und Reichweite für den Export', () => {
    const { doc, build } = scene();
    let d = changeLines(doc, build, 'own');
    d = updateNode(d, build, { props: { ...d.nodes[build].props, [lineKey('highlightWidth')]: 9, [lineKey('sunEdges')]: true } });
    expect(parseProject(serialize(d))).toEqual(d);
    expect(lineReach(d.look, d.nodes)).toEqual({ width: 9, sunEdges: true });
    expect(lineReach(doc.look, doc.nodes).sunEdges).toBe(DEFAULT_LOOK.sunEdges);
  });
});

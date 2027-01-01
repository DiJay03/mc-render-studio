import { updateNode, type Doc } from './doc';
import { PLANTS } from './scenery';
import { effectOf } from './effects';
import { lineOwner, linesOf, toObject } from './lines';

/** Wechselt die Pflanzenart samt passender Farbe. Ranken hängen, deshalb kommen sie so hoch, dass sie nicht im Boden stecken. */
export function changePlant(doc: Doc, id: string, plant: string): Doc {
  const n = doc.nodes[id], was = !!PLANTS[n.props.plant as string].hangs, hangs = !!PLANTS[plant].hangs, by = n.props.length as number;
  return updateNode(doc, id, {
    props: { ...n.props, image: '', plant, color: PLANTS[plant].tint! },
    ...(was !== hangs && { position: [n.position[0], hangs ? n.position[1] + by * n.scale[1] : Math.max(0.01, n.position[1] - by * n.scale[1]), n.position[2]] }),
  });
}

/** Zwischen Sonne und Mond wechseln, die Farbe der Mitte wechselt mit, solange sie noch die vorgegebene ist. */
export function changeBody(doc: Doc, id: string, phase: string): Doc {
  const n = doc.nodes[id], sun = '#fffdf0', moon = '#e8efff', c = n.props.color;
  return updateNode(doc, id, { props: { ...n.props, phase, color: phase === 'sun' && c === moon ? sun : phase !== 'sun' && c === sun ? moon : c } });
}

/** Wechselt die Art samt passenden Farben und Größen. */
export const changeEffect = (doc: Doc, id: string, kind: string): Doc =>
  updateNode(doc, id, { props: { ...doc.nodes[id].props, kind, image: '', tint: false, ...effectOf(kind).props } });

/** Schaltet um. Eigene Linien beginnen so, wie das Objekt gerade aussieht. */
export function changeLines(doc: Doc, id: string, mode: string): Doc {
  const n = doc.nodes[id], from = n.props.lines === 'look' && mode !== 'look' ? toObject(linesOf(lineOwner(doc.nodes, id)) ?? doc.look) : {};
  return updateNode(doc, id, { props: { ...n.props, ...from, lines: mode } });
}

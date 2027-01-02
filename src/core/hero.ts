import { bonesOf, characterOf, insertCharacter } from './character';
import { parseBbmodel, insertModel } from './bbmodel';
import { emptyDoc, flatten, insertNode, moveNodes, updateNode, withImage, type Doc } from './doc';
import { createNode, type SceneNode, type Vec3 } from './nodes';
import type { Part } from './skin';
import skin from './hero/skin.png?inline';
import hut from './hero/hut.bbmodel?raw';
import halstuch from './hero/halstuch.bbmodel?raw';
import guertel from './hero/guertel.bbmodel?raw';
import rucksack from './hero/rucksack.bbmodel?raw';
import beintasche from './hero/beintasche.bbmodel?raw';
import messer from './hero/messer.bbmodel?raw';

/** Die Figur, mit der neue Projekte beginnen: der Skin „Blockbound“ samt Ausrüstung. */
export const HERO = { name: 'Blockbound', data: skin, kind: 'skin' } as const;

/** Die Modelle sind in Pixeln des Körperteils gebaut, an dem sie hängen. Nur der Hut wird noch gesetzt und gekippt. */
const GEAR: { file: string; part: Part; at?: Vec3; turn?: Vec3 }[] = [
  { file: hut, part: 'head', at: [0, 6.3, 0], turn: [-7, 0, 0] },
  { file: halstuch, part: 'body' }, { file: guertel, part: 'body' }, { file: rucksack, part: 'body' },
  { file: beintasche, part: 'legR' }, { file: messer, part: 'legL' },
];

const NONE: Vec3 = [0, 0, 0];
export function insertHero(doc: Doc, over: Partial<SceneNode> = {}): { doc: Doc; id: string } {
  const made = insertCharacter(doc, over), { id } = made, bones = bonesOf(made.doc, id);
  doc = made.doc;
  for (const { file, part, at = NONE, turn = NONE } of GEAR) {
    const model = parseBbmodel(file, '');
    if (model.kind !== 'model') continue;
    // Alle Figuren im Projekt teilen sich die Texturen.
    const ids: Record<string, string> = {};
    for (const [old, asset] of Object.entries(model.assets)) [doc, ids[old]] = withImage(doc, asset);
    const added = insertModel({ ...doc }, { ...model, assets: {} }), root = added.doc.nodes[added.id];
    doc = added.doc;
    for (const n of flatten(doc, [added.id])) {
      const { cube } = doc.nodes[n];
      if (cube) doc = updateNode(doc, n, { cube: { ...cube, faces: Object.fromEntries(Object.entries(cube.faces).map(([d, f]) => [d, { ...f, asset: ids[f.asset] ?? '' }])) } });
    }
    // Beim Einfügen wandert der Drehpunkt in die Mitte der Unterseite; hier zählt die Lage aus der Datei.
    const first = doc.nodes[root.children[0]].position, origin = model.tree[0].origin;
    doc = moveNodes(doc, [added.id], bones[part]!);
    doc = updateNode(doc, added.id, { name: model.name, gear: true, position: at.map((n: number, i) => (n + origin[i]) / 16 - first[i]) as Vec3, rotation: turn });
  }
  return { doc: wearSkin(doc, id, HERO, 'classic'), id };
}

const wearsHero = (doc: Doc, id: string) => doc.assets[doc.nodes[id].props.skin as string]?.data === HERO.data;

/** Ausrüstung an einer Figur, die gerade Blockbound trägt */
export const isHeroGear = (doc: Doc, id: string) => { const up = doc.nodes[id].parent, figure = up && characterOf(doc, up); return !!figure && wearsHero(doc, figure.id); };

/** Zieht einer Figur einen Skin an; `skin` null = der schlichte eingebaute.
 *  Hut und Rucksack gehören zu Blockbound: Bei anderen Skins sind sie ausgeblendet. */
export function wearSkin(doc: Doc, id: string, skin: { name: string; data: string } | null, model?: 'classic' | 'slim'): Doc {
  const before = wearsHero(doc, id);
  let asset = '';
  if (skin) {
    asset = Object.keys(doc.assets).find((a) => doc.assets[a].data === skin.data && doc.assets[a].kind === 'skin') ?? '';
    if (!asset) [doc, asset] = withImage(doc, { name: skin.name, data: skin.data, kind: 'skin' });
  }
  const { props } = doc.nodes[id];
  doc = updateNode(doc, id, { props: { ...props, skin: asset, ...(model && { model }) } });
  const after = wearsHero(doc, id);
  if (before === after) return doc;
  // Blockbounds zweite Schicht ist für flach gemalt, andere Skins zeigen ihre in 3D.
  const { overlay } = props;
  if (overlay === (after ? '3d' : 'flat')) doc = updateNode(doc, id, { props: { ...doc.nodes[id].props, overlay: after ? 'flat' : '3d' } });
  for (const n of flatten(doc, [id])) if (doc.nodes[n].gear) doc = updateNode(doc, n, { visible: after });
  return doc;
}

/** Womit ein neues Projekt beginnt. */
export function defaultDoc(): Doc {
  let { doc } = insertHero(emptyDoc());
  for (const n of [
    createNode('plane', { scale: [12, 1, 12] }),
    createNode('sun'),
    createNode('camera', { position: [2.86, 2.06, 4.58], rotation: [-10, 32, 0], props: { fov: 30 } }),
  ]) doc = insertNode(doc, n);
  return doc;
}

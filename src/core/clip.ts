import { Matrix4, Vector3 } from 'three';
import { bonesOf, characterOf } from './character';
import { boundsOf, flatten, frameMatrix, insertNode, localPoint, localTransform, moveNodes, removeNodes, topLevel, uniqueName, updateNode, worldMatrix, type Asset, type Doc } from './doc';
import { newId, type SceneNode, type Vec3 } from './nodes';
import { tidyVec } from './math';
import { usedAssets } from './project';
import type { Part } from './skin';

/** Kopierte Objekte samt ihren Bildern. Gilt auch für andere Projekte. */
export interface Clip {
  items: { root: string; world: Matrix4; /** Körperteil, an dem es hing */ part: Part | null }[];
  nodes: Record<string, SceneNode>;
  assets: Record<string, Asset>;
}

/** Körperteile gehören fest zu ihrer Figur und lassen sich nicht einzeln kopieren oder entfernen. */
export const movable = (doc: Doc, ids: string[]) => topLevel(doc, ids).filter((id) => doc.nodes[id].type !== 'bone');

export function copyNodes(doc: Doc, ids: string[]): Clip | null {
  const roots = movable(doc, ids);
  if (!roots.length) return null;
  const nodes = Object.fromEntries(flatten(doc, roots).map((id) => [id, doc.nodes[id]])), used = usedAssets(Object.values(nodes));
  return {
    items: roots.map((root) => { const up = doc.nodes[root].parent, bone = up && doc.nodes[up].type === 'bone' ? doc.nodes[up] : null; return { root, world: worldMatrix(doc, root), part: bone ? bone.props.part as Part : null }; }),
    nodes, assets: Object.fromEntries(Object.entries(doc.assets).filter(([id]) => used.has(id))),
  };
}

/** Fügt Kopiertes ein. Was an einem Körperteil hing, kommt an dasselbe Körperteil der Figur, zu der `target` gehört.
 *  Sonst landet es neben dem Original oder, wenn `at` angegeben ist, mit der Unterseite an diesem Punkt. */
export function pasteNodes(doc: Doc, clip: Clip, target: string | null = null, at: Vector3 | null = null): { doc: Doc; ids: string[] } {
  const figure = target && doc.nodes[target] ? characterOf(doc, target) : null, bones = figure ? bonesOf(doc, figure.id) : {};
  doc = { ...doc, assets: { ...clip.assets, ...doc.assets } };
  const ids: string[] = [], loose: string[] = [];
  for (const { root, world, part } of clip.items) {
    const map = new Map<string, string>(), collect = (id: string) => { map.set(id, newId()); clip.nodes[id].children.forEach(collect); };
    collect(root);
    const source = clip.nodes[root], bone = (part && bones[part]) ?? null;
    const near = source.parent && doc.nodes[source.parent] && !at ? source.parent : null, parent = bone ?? near;
    const top = map.get(root)!;
    for (const [old, id] of map) {
      // Ein einzelnes Tierteil ist nach dem Kopieren kein Teil des Tieres mehr, Ausrüstung gehört nur zur ganzen Figur.
      const { rig, gear, ...plain } = clip.nodes[old];
      const node: SceneNode = { ...plain, ...(rig && !source.rig && { rig }), ...(gear && old !== root && { gear }), id, props: { ...plain.props }, parent: old === root ? null : map.get(plain.parent!)!, children: plain.children.map((c) => map.get(c)!) };
      if (old === root) {
        node.name = uniqueName(doc, source.name);
        if (!parent) Object.assign(node, localTransform(doc, null, world, source.rotation));
        doc = insertNode(doc, node, parent);
        doc = updateNode(doc, id, { children: node.children });
      } else doc = { ...doc, nodes: { ...doc.nodes, [id]: node } };
    }
    ids.push(top);
    if (!bone) loose.push(top);
  }
  const box = at && loose.length ? boundsOf(doc, loose, new Matrix4()) : null;
  if (at && box) { const c = box.getCenter(new Vector3()); doc = shift(doc, loose, at.clone().sub(new Vector3(c.x, box.min.y, c.z))); }
  return { doc, ids };
}

/** Verschiebt Objekte um einen Weg in der Welt. */
export function shift(doc: Doc, ids: string[], by: Vector3): Doc {
  for (const id of ids) {
    const from = new Vector3().setFromMatrixPosition(worldMatrix(doc, id));
    doc = updateNode(doc, id, { position: tidyVec(localPoint(doc, doc.nodes[id].parent, from.add(by))) });
  }
  return doc;
}

/** Löst eine Gruppe auf. Der Inhalt bleibt, wo er ist. */
export function ungroup(doc: Doc, id: string): { doc: Doc; ids: string[] } {
  const { parent, children } = doc.nodes[id];
  return { doc: removeNodes(moveNodes(doc, children, parent, id), [id]), ids: children };
}

/** Dreht ein Objekt um die senkrechte Achse, bis seine Vorderseite zum Punkt `to` zeigt. */
export function turnTo(doc: Doc, id: string, to: Vector3): Doc {
  const { parent, rotation } = doc.nodes[id], from = new Vector3().setFromMatrixPosition(worldMatrix(doc, id));
  const dir = to.clone().sub(from).applyMatrix4(new Matrix4().extractRotation(frameMatrix(doc, parent)).invert());
  return Math.hypot(dir.x, dir.z) < 1e-6 ? doc : updateNode(doc, id, { rotation: tidyVec([rotation[0], (Math.atan2(dir.x, dir.z) * 180) / Math.PI, rotation[2]] as Vec3) });
}

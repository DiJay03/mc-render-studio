import { Matrix4, Vector3 } from 'three';
import { cellAt, formOf, isCross, isPart, type Cells } from './blocks';
import { boundsOf, insertNode, updateNode, worldMatrix, type Doc } from './doc';
import type { SceneNode, Vec3 } from './nodes';

const passable = (cell: string) => isCross(cell) || formOf(cell) === 'n' || /^water/.test(cell);
/** Oberkante eines Blocks: 1, bei Stufen und Schnee weniger. */
const topOf = (cell: string) => {
  const boxes = isPart(cell) ? formOf(cell).slice(1).match(/.{6}/g) : null;
  return boxes ? Math.max(...boxes.map((b) => parseInt(b[4], 17))) / 16 : 1;
};

/** Freier, ebener Platz unter offenem Himmel: möglichst in der Mitte, auf der häufigsten Höhe des Geländes, also nicht auf einem Dach. */
export function flatSpot(cells: Cells): Vec3 {
  const tops = new Map<number, number>(), id = (x: number, z: number) => (x + 1024) * 4096 + z + 1024;
  for (const key in cells) {
    if (isCross(cells[key]) || formOf(cells[key]) === 'n') continue;
    const [x, y, z] = cellAt(key), k = id(x, z);
    // Wasser und angeschnittene Blöcke zählen als belegt.
    const top = y + 1 + (isPart(cells[key]) || passable(cells[key]) ? 0.5 : 0);
    if (!(tops.get(k)! >= top)) tops.set(k, top);
  }
  const count = new Map<number, number>();
  for (const top of tops.values()) if (Number.isInteger(top)) count.set(top, (count.get(top) ?? 0) + 1);
  const common = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  let best: Vec3 = [0, tops.get(id(0, 0)) ?? 0, 0], score = Infinity;
  for (const [k, top] of tops) {
    const x = Math.floor(k / 4096) - 1024, z = (k % 4096) - 1024;
    let uneven = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (tops.get(id(x + dx, z + dz)) !== top) uneven++;
    const s = Math.hypot(x, z) + Math.abs(top - (common ?? top)) * 12 + uneven * 6;
    if (s < score) { score = s; best = [x, top, z]; }
  }
  return best;
}

/** Füße der ersten sichtbaren Figur, sonst die Mitte der Szene. */
function feet(doc: Doc): Vector3 {
  const figure = Object.values(doc.nodes).find((n) => n.type === 'character' && n.visible), box = figure && boundsOf(doc, [figure.id], new Matrix4());
  if (!box) return new Vector3();
  const at = new Vector3().setFromMatrixPosition(worldMatrix(doc, figure.id));
  return at.setY(box.min.y);
}

/** Fügt eine Landschaft so ein, dass die Figur auf einem freien Platz steht. Der flache Boden würde sie durchschneiden und wird ausgeblendet. */
export function insertTerrain(doc: Doc, node: SceneNode): Doc {
  const [x, y, z] = flatSpot(node.cells!), at = feet(doc);
  let d = insertNode(doc, { ...node, position: [at.x - x - 0.5, at.y - y, at.z - z - 0.5] });
  for (const n of Object.values(doc.nodes)) if (n.type === 'plane' && n.visible && !n.props.catcher) d = updateNode(d, n.id, { visible: false });
  return d;
}

/** Hebt oder senkt die Landschaft, bis die Figur auf ihr steht. null = unter der Figur ist kein Block. */
export function putUnderFigure(doc: Doc, id: string): Doc | null {
  const n = doc.nodes[id], world = worldMatrix(doc, id), at = feet(doc), local = at.clone().applyMatrix4(world.clone().invert());
  const x = Math.floor(local.x), z = Math.floor(local.z), cells = n.cells!;
  let best: number | null = null;
  for (const key in cells) {
    const [cx, y, cz] = cellAt(key);
    if (cx !== x || cz !== z || passable(cells[key])) continue;
    const free = [1, 2].every((up) => { const above = cells[`${x},${y + up},${z}`]; return !above || passable(above); }), top = y + topOf(cells[key]);
    if (free && (best === null || Math.abs(top - local.y) < Math.abs(best - local.y))) best = top;
  }
  if (best === null) return null;
  const move = at.clone().sub(new Vector3(local.x, best, local.z).applyMatrix4(world)), parent = worldMatrix(doc, n.parent);
  const position = new Vector3(...n.position).applyMatrix4(parent).add(move).applyMatrix4(parent.invert());
  return updateNode(doc, id, { position: position.toArray().map((v) => Math.round(v * 1e4) / 1e4) as Vec3 });
}

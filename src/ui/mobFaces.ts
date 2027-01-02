import type { Direction } from '../core/bbmodel';
import type { Doc } from '../core/doc';
import { buildMobFace, faceOn, type MobFace } from '../core/mobFace';
import { headJoint, readHead, type Head } from '../core/mobHead';
import { ownerOf } from '../core/mobRig';
import type { CubeData, SceneNode } from '../core/nodes';
import { useStore } from '../core/store';
import { pixelsOf, textureFrom, useLoads, type LoadedTexture } from './textures';

/** Alles, woraus der Kopf gelesen wird. Ist jedes Teil noch dasselbe Objekt, hat sich nichts geändert. */
function signOf(doc: Doc, mob: string): unknown[] {
  const root = doc.nodes[mob], joint = headJoint(doc, mob), out: unknown[] = [root.mob!.unit, root.mob!.look.id];
  const walk = (n: SceneNode) => { out.push(n.visible, n.cube, n.rig?.key, n.rig?.rest.join()); for (const f of Object.values(n.cube?.faces ?? {})) out.push(pixelsOf(doc.assets[f.asset]?.data)); for (const c of n.children) if (doc.nodes[c]?.rig) walk(doc.nodes[c]); };
  // Bei Schleimen sitzen die Augen neben dem Körper, deshalb ab dem Elternteil.
  if (joint) walk(doc.nodes[joint.parent!].mob ? joint : doc.nodes[joint.parent!]);
  return out;
}
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const heads = new Map<string, { doc: Doc; loads: number; sign: unknown[]; head: Head | null }>();
export function headOf(doc: Doc, mob: string): Head | null {
  const old = heads.get(mob), loads = useLoads.getState().n;
  if (old?.doc === doc && old.loads === loads) return old.head;
  const sign = signOf(doc, mob);
  if (old && same(old.sign, sign)) { Object.assign(old, { doc, loads }); return old.head; }
  const made = { doc, loads, sign, head: readHead(doc, mob, (a) => pixelsOf(doc.assets[a]?.data)) };
  heads.set(mob, made);
  if (heads.size > 60) heads.delete(heads.keys().next().value!);
  return made.head;
}
/** Der Kopf für die Bedienung; null, solange Bilder laden. */
export const useHead = (mob: string): Head | null => { useLoads((s) => s.n); return useStore((s) => (s.doc.nodes[mob]?.mob ? headOf(s.doc, mob) : null)); };

export interface FaceSkin { /** Der Würfel, dessen Gesichtsflächen auf eigene Bilder zeigen */ cube: CubeData; textures: Record<string, LoadedTexture> }
const arts = new Map<string, { head: Head; face: MobFace; skins: Map<string, FaceSkin>; cubes: Map<string, CubeData> }>();
let count = 0;
function skinOf(doc: Doc, id: string): FaceSkin | null {
  const node = doc.nodes[id], mob = node?.rig ? ownerOf(doc, id) : null, face = mob ? doc.nodes[mob].mob!.face : undefined;
  if (!mob || !faceOn(face)) return null;
  const head = headOf(doc, mob);
  if (!head) return null;
  let art = arts.get(mob);
  if (!art || art.head !== head || art.face !== face) {
    const old = art, skins = new Map<string, FaceSkin>(), cubes = new Map<string, CubeData>();
    for (const [cubeId, sides] of buildMobFace(head, doc.nodes[mob].mob!.look.id, face).faces) {
      const cube = doc.nodes[cubeId].cube!, textures: FaceSkin['textures'] = {}, faces = { ...cube.faces };
      for (const [side, image] of Object.entries(sides) as [Direction, NonNullable<(typeof sides)[Direction]>][]) { const key = `face:${++count}`; textures[key] = textureFrom(image); faces[side] = { asset: key, uv: [0, 0, 1, 1], turn: 0 }; }
      skins.set(cubeId, { cube: { ...cube, faces }, textures }); cubes.set(cubeId, cube);
    }
    art = { head, face, skins, cubes };
    arts.set(mob, art);
    // Erst freigeben, wenn sicher niemand mehr damit zeichnet.
    if (old) setTimeout(() => { for (const s of old.skins.values()) for (const t of Object.values(s.textures)) t.texture.dispose(); }, 2000);
  }
  return art.cubes.get(id) === node.cube ? art.skins.get(id) ?? null : null;
}
/** Neue Flächen eines Würfels, wenn auf ihm gerade ein Gesichtsausdruck liegt. */
export const useFaceSkin = (id: string): FaceSkin | null => { useLoads((s) => s.n); return useStore((s) => skinOf(s.doc, id)); };

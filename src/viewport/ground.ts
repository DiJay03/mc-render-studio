import { Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { CONTENT } from '../render/layers';
import { stage } from '../render/stage';
import { sceneObjects } from './shared';

/** Höhe der nächsten Fläche unter einem Punkt, ohne die Objekte `skip`. Ohne Treffer gilt die Höhe 0. */
export function surfaceBelow(x: number, z: number, from: number, skip: string[]): number {
  const ray = new Raycaster(new Vector3(x, from, z), new Vector3(0, -1, 0)), targets: Mesh[] = [], not = new Set<Object3D | undefined>(skip.map((id) => sceneObjects.get(id)));
  ray.layers.set(CONTENT);
  const scan = (o: Object3D) => {
    if (!o.visible || not.has(o)) return;
    if (o instanceof Mesh && o.userData.buildOn) targets.push(o);
    o.children.forEach(scan);
  };
  if (stage.current) scan(stage.current.scene);
  return ray.intersectObjects(targets, false)[0]?.point.y ?? 0;
}

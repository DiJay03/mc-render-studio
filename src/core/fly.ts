import { Quaternion, Vector3 } from 'three';
import { forwardOf } from './camera';
import type { Move } from './shortcuts';
import type { Vec3 } from './nodes';

const AXES: Record<Move, Vec3> = { 'fly.forward': [0, 0, 1], 'fly.back': [0, 0, -1], 'fly.left': [-1, 0, 0], 'fly.right': [1, 0, 0], 'fly.up': [0, 1, 0], 'fly.down': [0, -1, 0] };
/** Flug in Blöcken für `seconds`. Ohne `dive` bleibt die Höhe gleich, egal wohin man schaut, wie im Kreativmodus. */
export function flight(moves: Iterable<Move>, view: Quaternion, speed: number, seconds: number, dive: boolean): Vector3 {
  const want = new Vector3();
  for (const m of moves) want.add(new Vector3(...AXES[m]));
  const ahead = forwardOf(view), side = new Vector3(1, 0, 0).applyQuaternion(view), y = new Vector3(0, 1, 0);
  if (!dive) {
    // Wer senkrecht nach unten schaut, fliegt zum oberen Bildrand hin.
    if (Math.hypot(ahead.x, ahead.z) < 0.02) ahead.copy(y).applyQuaternion(view).multiplyScalar(ahead.y > 0 ? -1 : 1);
    ahead.setY(0).normalize();
  }
  side.setY(0);
  if (side.lengthSq() < 1e-6) side.crossVectors(ahead, y);
  side.normalize();
  const out = side.multiplyScalar(want.x).addScaledVector(ahead, want.z);
  if (out.lengthSq() > 1) out.normalize();
  return out.addScaledVector(y, want.y).multiplyScalar(speed * seconds);
}

import { invalidate } from '@react-three/fiber';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

/** Zugriff des Exports auf die laufende 3D-Ansicht. */
export const stage: {
  current: { gl: WebGLRenderer; scene: Scene; camera: PerspectiveCamera } | null;
  exporting: boolean;
  /** Bricht den laufenden Export nach dem nächsten Teilbild ab. */
  cancelled: boolean;
  /** Kleines Bild der Ansicht ohne Hilfslinien, null, wenn gerade keines möglich ist. */
  thumbnail: () => Promise<string | null>;
} = { current: null, exporting: false, cancelled: false, thumbnail: async () => null };

export const content = { version: 0 };
/** Aufrufen, wenn sich das Bild ohne Projektänderung ändert, z. B. weil eine Textur fertig geladen ist. */
export function contentChanged() {
  content.version++;
  invalidate();
}

import type { Object3D, Quaternion, Vector3 } from 'three';

/** Die freie Ansicht, während durch eine Kamera geschaut wird. Beim Verlassen kommt sie zurück. */
export const waiting: { free: { position: Vector3; quaternion: Quaternion; fov: number } | null } = { free: null };

/** Verbindung zwischen Szenenknoten und ihren Three.js-Objekten (z. B. für „Auf Auswahl fokussieren“). */
export const sceneObjects = new Map<string, Object3D>();

/** Beim Fliegen gehört die Maus dem Umsehen. */
export const looking = { on: false };

/** Der Gizmo liegt über der Szene: Solange die Maus ihn trifft, darf kein Klick zur Szene durchgehen. */
export const gizmo = {
  controls: null as { axis: string | null; dragging: boolean } | null,
  get hovered() { return !!(this.controls?.axis || this.controls?.dragging); },
};

import type { Object3D } from 'three';

/** Verbindung zwischen Szenenknoten und ihren Three.js-Objekten (z. B. für „Auf Auswahl fokussieren“). */
export const sceneObjects = new Map<string, Object3D>();

/** Der Gizmo liegt über der Szene: Solange die Maus ihn trifft, darf kein Klick zur Szene durchgehen. */
export const gizmo = {
  controls: null as { axis: string | null; dragging: boolean } | null,
  get hovered() { return !!(this.controls?.axis || this.controls?.dragging); },
};

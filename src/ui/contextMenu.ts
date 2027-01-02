import { create } from 'zustand';
import type { Vector3 } from 'three';

/** Wo das Rechtsklick-Menü offen ist. `point` = getroffene Stelle in der 3D-Ansicht, `block` = getroffener Block eines Baus. */
export interface MenuAt { x: number; y: number; id: string | null; point: Vector3 | null; block: string | null }
export const useMenu = create<{ at: MenuAt | null }>()(() => ({ at: null }));
export const openMenu = (at: MenuAt) => useMenu.setState({ at });
export const closeMenu = () => useMenu.setState({ at: null });

import type { Output } from '../core/output';

/** Anteil der Ansicht, den der Bildrahmen in der Kamera-Ansicht höchstens einnimmt. */
export const FRAME = 0.92;
export const INSET_MARGIN = 12;

/** Höhe des Bildrahmens als Anteil der Ansichtshöhe. */
export const framePart = (viewAspect: number, aspect: number) => FRAME * Math.min(1, viewAspect / aspect);

/** Größe des kleinen Kamerabilds in CSS-Pixeln. */
export function insetSize({ width, height }: Output, scale: number) {
  const s = Math.min((240 * scale) / width, (190 * scale) / height);
  return { width: Math.max(24, Math.round(width * s)), height: Math.max(24, Math.round(height * s)) };
}

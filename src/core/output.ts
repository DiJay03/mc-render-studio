/** Bildformat des Renders. Gehört zum Projekt; `camera` '' = erste Kamera der Szene. */
export interface Output { width: number; height: number; camera: string }

export const MIN_SIDE = 16;
export const MAX_SIDE = 16384;
export const DEFAULT_OUTPUT: Output = { width: 1920, height: 1080, camera: '' };

export const ASPECTS: { name: string; ratio: number }[] = [
  { name: '16:9', ratio: 16 / 9 }, { name: '4:3', ratio: 4 / 3 }, { name: '1:1', ratio: 1 }, { name: '4:5', ratio: 4 / 5 }, { name: '9:16', ratio: 9 / 16 },
];
/** Benannt nach der kurzen Bildseite, damit 4K auch im Hochformat 4K ist. */
export const SIZES: { name: string; short: number }[] = [
  { name: '1080p', short: 1080 }, { name: '2K', short: 1440 }, { name: '4K', short: 2160 },
];

type Size = Pick<Output, 'width' | 'height'>;
export const clampSide = (n: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(n)));

export function sizeFor(ratio: number, short: number): Size {
  return ratio >= 1 ? { width: clampSide(short * ratio), height: clampSide(short) } : { width: clampSide(short), height: clampSide(short / ratio) };
}
export const withAspect = (s: Size, ratio: number) => sizeFor(ratio, Math.min(s.width, s.height));
export const withShortSide = (s: Size, short: number) => sizeFor(s.width / s.height, short);
export const hasAspect = (s: Size, ratio: number) => { const t = withAspect(s, ratio); return t.width === s.width && t.height === s.height; };

export function readOutput(v: unknown, isCamera: (id: string) => boolean): Output {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const side = (x: unknown, def: number) => (typeof x === 'number' && Number.isFinite(x) ? clampSide(x) : def);
  return {
    width: side(o.width, DEFAULT_OUTPUT.width), height: side(o.height, DEFAULT_OUTPUT.height),
    camera: typeof o.camera === 'string' && isCamera(o.camera) ? o.camera : '',
  };
}

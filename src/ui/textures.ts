import { useEffect, useState } from 'react';
import { holeAt } from '../core/panels';
import { contentChanged } from '../render/stage';
import type { PixelImage } from '../core/pixels';
import { create } from 'zustand';
import { DataTexture, NearestFilter, SRGBColorSpace, Texture } from 'three';

export interface LoadedTexture { texture: Texture; image: PixelImage; translucent: boolean; /** Sieht man durch diesen Ausschnitt hindurch? */ hole: (uv: number[]) => boolean }
const cache = new Map<string, Promise<void>>();
const ready = new Map<string, LoadedTexture>();

async function load(data: string) {
  const img = new Image();
  img.src = data;
  await img.decode();
  const texture = new Texture(img);
  Object.assign(texture, { magFilter: NearestFilter, minFilter: NearestFilter, generateMipmaps: false, flipY: false, colorSpace: SRGBColorSpace, needsUpdate: true });
  const ctx = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data;
  let translucent = false;
  for (let i = 3; i < px.length && !translucent; i += 4) translucent = px[i] > 12 && px[i] < 250;
  const image = { width: img.naturalWidth, height: img.naturalHeight, data: px }, known = new Map<string, boolean>();
  // Die Suche nach leuchtenden Stellen liest sie von hier.
  texture.userData.image = image;
  ready.set(data, { texture, image, translucent, hole: (uv) => { const key = uv.join(); let h = known.get(key); if (h === undefined) known.set(key, (h = holeAt(image, uv))); return h; } });
  useLoads.setState((s) => ({ n: s.n + 1 }));
  contentChanged();
}
/** Zählt fertig geladene Bilder. Wer `pixelsOf` benutzt, schaut danach noch einmal nach. */
export const useLoads = create<{ n: number }>()(() => ({ n: 0 }));
/** Bildpunkte einer Data-URL; null, solange sie lädt. */
export function pixelsOf(data: string | undefined): PixelImage | null {
  if (!data) return null;
  if (!cache.has(data)) { cache.set(data, load(data)); cache.get(data)!.catch(() => {}); }
  return ready.get(data)?.image ?? null;
}

/** Textur aus fertigen Bildpunkten. Bilder mit Löchern stanzt das Material aus. */
export function textureFrom(image: PixelImage): LoadedTexture {
  const texture = new DataTexture(new Uint8Array(image.data), image.width, image.height);
  Object.assign(texture, { magFilter: NearestFilter, minFilter: NearestFilter, generateMipmaps: false, flipY: false, colorSpace: SRGBColorSpace, needsUpdate: true });
  texture.userData.image = image;
  return { texture, image, translucent: false, hole: (uv) => holeAt(image, uv) };
}

/** Pixelgenaue Textur aus einer Data-URL; null, solange sie lädt. */
export function usePixelTexture(data: string | undefined): LoadedTexture | null {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!data || ready.has(data)) return;
    let alive = true;
    if (!cache.has(data)) cache.set(data, load(data));
    cache.get(data)!.then(() => { if (alive) { refresh((n) => n + 1); contentChanged(); } }, () => {});
    return () => { alive = false; };
  }, [data]);
  return (data && ready.get(data)) || null;
}

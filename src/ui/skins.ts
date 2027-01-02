import { useEffect, useState } from 'react';
import { defaultSkin, isSlimSkin, isValidSkinSize, normalizeSkin, type SkinPixels } from '../core/skin';
import { contentChanged } from '../render/stage';
import { updateNode } from '../core/doc';
import { HERO } from '../core/hero';
import { newId } from '../core/nodes';
import { useStore } from '../core/store';

/** Schlichter Skin, solange ein anderer lädt, und für ältere Projekte ohne eigenen. */
export const DEFAULT_SKIN = defaultSkin();
const cache = new Map<string, Promise<SkinPixels>>();
const ready = new Map<string, SkinPixels>();

async function decode(data: string): Promise<SkinPixels> {
  const img = new Image();
  img.src = data;
  await img.decode().catch(() => { throw new Error('Die Datei ist kein lesbares PNG-Bild.'); });
  const { naturalWidth: w, naturalHeight: h } = img;
  if (!isValidSkinSize(w, h)) throw new Error(`Das Bild ist ${w} × ${h} Pixel groß. Ein Skin hat 64 × 64 Pixel (auch 64 × 32 oder HD bis 512 × 512).`);
  const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return normalizeSkin(w, h, ctx.getImageData(0, 0, w, h).data);
}

export function loadSkin(data: string): Promise<SkinPixels> {
  let p = cache.get(data);
  if (!p) {
    p = decode(data);
    cache.set(data, p);
    p.then((s) => ready.set(data, s), () => cache.delete(data));
  }
  return p;
}

// Die Standardfigur soll nicht erst kurz anders aussehen.
if (typeof Image !== 'undefined') void loadSkin(HERO.data).then(contentChanged, () => {});

/** Pixel eines Skins; bis er geladen ist (oder wenn er defekt ist) der Standard-Skin. */
export function useSkin(data: string | undefined): SkinPixels {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!data || ready.has(data)) return;
    let alive = true;
    loadSkin(data).then(() => { if (alive) { refresh((n) => n + 1); contentChanged(); } }, () => {});
    return () => { alive = false; };
  }, [data]);
  return (data && ready.get(data)) || DEFAULT_SKIN;
}

export async function importSkinData(data: string, name: string, characterId: string | null, slim?: boolean) {
  const skin = await loadSkin(data);
  const { doc, applySkin } = useStore.getState();
  applySkin(characterId && doc.nodes[characterId] ? characterId : null, name, data, slim ?? isSlimSkin(skin));
}

/** Liest eine PNG-Datei als Data-URL. */
export async function readPng(file: File): Promise<{ data: string; name: string }> {
  // Nicht auf file.type verlassen: Der hängt nur an der Dateiendung.
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (String.fromCharCode(...head.slice(1)) !== 'PNG') throw new Error('Bitte eine PNG-Datei wählen.');
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  return { data: `data:image/png;base64,${raw.slice(raw.indexOf(',') + 1)}`, name: file.name.replace(/\.png$/i, '') };
}
const failed = (file: File, e: unknown) => alert(`„${file.name}“ konnte nicht als Skin geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`);

export async function importSkin(file: File, characterId: string | null) {
  try {
    const { data, name } = await readPng(file);
    await importSkinData(data, name, characterId);
  } catch (e) { failed(file, e); }
}

export async function importGlowSkin(file: File, characterId: string) {
  try {
    const { data, name } = await readPng(file);
    await loadSkin(data);
    useStore.getState().apply((d) => {
      const n = d.nodes[characterId];
      if (!n) return d;
      const id = newId();
      return updateNode({ ...d, assets: { ...d.assets, [id]: { name, data, kind: 'glow' } } }, characterId, { props: { ...n.props, glowSkin: id } });
    });
  } catch (e) { failed(file, e); }
}

/** Unterscheidet einen Skin von einem gleich großen Item: Beim Skin sind Gesicht und Bauch lückenlos. */
export async function looksLikeSkin(file: File) {
  const { data } = await readPng(file);
  const s = await loadSkin(data).catch(() => null);
  if (!s) return false;
  const k = s.size / 64;
  const filled = (x0: number, y0: number, x1: number, y1: number) => {
    let n = 0;
    for (let y = y0 * k; y < y1 * k; y++) for (let x = x0 * k; x < x1 * k; x++) if (s.data[(y * s.size + x) * 4 + 3] > 0) n++;
    return n / ((x1 - x0) * (y1 - y0) * k * k);
  };
  return filled(8, 8, 16, 16) > 0.95 && filled(20, 20, 28, 32) > 0.95;
}

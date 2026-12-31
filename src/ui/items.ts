import { useEffect, useState } from 'react';
import { placeItem, regrip } from '../core/attach';
import { updateNode, type Doc } from '../core/doc';
import { BUILTIN_ITEMS, guessHold, MAX_ITEM, normalizeItem, type Hold } from '../core/items';
import { createNode, newId, type PropValue } from '../core/nodes';
import type { PixelImage } from '../core/pixels';
import { useStore } from '../core/store';
import { contentChanged } from '../render/stage';
import { readPng } from './skins';

const cache = new Map<string, Promise<PixelImage>>();
const ready = new Map<string, PixelImage>();
const MAX_FILE = 4096;

async function decode(data: string): Promise<PixelImage> {
  const img = new Image();
  img.src = data;
  await img.decode().catch(() => { throw new Error('Die Datei ist kein lesbares PNG-Bild.'); });
  const { naturalWidth: width, naturalHeight: height } = img;
  const tooBig = () => new Error(`Das Bild ist ${width} × ${height} Pixel groß. Ein Item darf höchstens ${MAX_ITEM} × ${MAX_ITEM} echte Pixel haben. Ist es ein vergrößertes Pixelbild, bitte das Original verwenden.`);
  if (Math.max(width, height) > MAX_FILE) throw tooBig();
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const image = normalizeItem({ width, height, data: ctx.getImageData(0, 0, width, height).data });
  if (Math.max(image.width, image.height) > MAX_ITEM) throw tooBig();
  if (!image.data.some((v, i) => i % 4 === 3 && v > 12)) throw new Error('Das Bild ist vollständig durchsichtig.');
  return image;
}

export function loadItem(data: string): Promise<PixelImage> {
  let p = cache.get(data);
  if (!p) {
    p = decode(data);
    cache.set(data, p);
    p.then((i) => ready.set(data, i), () => cache.delete(data));
  }
  return p;
}

/** Pixel eines Item-Bildes; null, solange es lädt. */
export const useItemImage = (data: string | undefined): PixelImage | null => useItemImages(data ? [data] : [])[0] ?? null;
export function useItemImages(all: string[]): (PixelImage | undefined)[] {
  const [, refresh] = useState(0);
  useEffect(() => {
    let alive = true;
    for (const data of all) if (!ready.has(data)) loadItem(data).then(() => { if (alive) { refresh((n) => n + 1); contentChanged(); } }, () => {});
    return () => { alive = false; };
  }, [all.join()]);
  return all.map((data) => ready.get(data));
}

/** Ändert Eigenschaften eines Items. Wechselt der Griff, liegt es danach wieder richtig in der Hand. */
export const changeItem = (doc: Doc, id: string, props: Record<string, PropValue>): Doc => {
  const old = doc.nodes[id];
  const next = updateNode(doc, id, { props: { ...old.props, ...props } });
  return next.nodes[id].props.hold === old.props.hold ? next : regrip(next, id);
};

/** Glühen gehört zur Vorlage: Eine Fackel leuchtet, das Schwert danach nicht mehr. */
export const templateProps = (template: string, before: string) => ({
  image: '', template, hold: BUILTIN_ITEMS[template].hold,
  ...((BUILTIN_ITEMS[template].props || BUILTIN_ITEMS[before].props) && { glow: 0, glowRange: 100, glowColor: '#ffffff', ...BUILTIN_ITEMS[template].props }),
});

/** Lädt ein PNG als Item: in das ausgewählte Item, sonst als neues, wenn möglich in die Hand der ausgewählten Figur. */
export async function importItem(file: File, target: string | null) {
  try {
    const { data, name } = await readPng(file);
    const hold: Hold = guessHold(await loadItem(data));
    const { apply, doc: now } = useStore.getState();
    const asset = Object.keys(now.assets).find((a) => now.assets[a].kind === 'item' && now.assets[a].data === data) ?? newId();
    const withAsset = (d: Doc): Doc => ({ ...d, assets: { ...d.assets, [asset]: { name, data, kind: 'item' } } });
    if (target && now.nodes[target]?.type === 'item') {
      const glow: Record<string, PropValue> = BUILTIN_ITEMS[now.nodes[target].props.template as string].props && !now.nodes[target].props.image ? { glow: 0, glowRange: 100 } : {};
      return apply((d) => changeItem(withAsset(d), target, { image: asset, hold, ...glow }));
    }
    const node = createNode('item', { name, props: { image: asset, hold } });
    apply((d) => placeItem(withAsset(d), node, target));
    useStore.getState().select([node.id]);
  } catch (e) {
    alert(`„${file.name}“ konnte nicht als Item geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`);
  }
}

export function pickItems() {
  const { selection } = useStore.getState(), target = selection[selection.length - 1] ?? null;
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,.png', multiple: true });
  // Der Menüpunkt heißt „Hinzufügen“: Ein ausgewähltes Item wird dabei nicht ersetzt.
  input.onchange = async () => { for (const f of [...input.files!]) await importItem(f, useStore.getState().doc.nodes[target ?? '']?.type === 'item' ? null : target); };
  input.click();
}

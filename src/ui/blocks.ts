import { blockFaces, BLOCKS } from '../core/blocks';
import { newId } from '../core/nodes';
import { useStore } from '../core/store';
import { loadItem } from './items';
import { readPng } from './skins';

const icons = new Map<string, string>();
/** Seitenbild einer Vorlage als Data-URL. */
export function blockIcon(block: string): string {
  let url = icons.get(block);
  if (!url) {
    const image = blockFaces(block)[block === 'grass' || block === 'snow' ? 1 : BLOCKS[block].top && block !== 'cactus' ? 1 : 0];
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
    icons.set(block, (url = canvas.toDataURL()));
  }
  return url;
}

/** Lädt ein quadratisches PNG als eigenen Block und wählt ihn zum Bauen aus. */
export async function importBlock(file: File) {
  try {
    const { data, name } = await readPng(file);
    const { width, height } = await loadItem(data);
    if (width !== height) throw new Error(`Das Bild ist ${width} × ${height} Pixel groß. Eine Block-Textur muss quadratisch sein, zum Beispiel 16 × 16.`);
    const { apply, doc, set, build } = useStore.getState();
    const id = Object.keys(doc.assets).find((a) => doc.assets[a].kind === 'block' && doc.assets[a].data === data) ?? newId();
    if (!doc.assets[id]) apply((d) => ({ ...d, assets: { ...d.assets, [id]: { name, data, kind: 'block' } } }));
    set({ build: { ...build, block: id, mode: build.mode === 'remove' ? 'add' : build.mode } });
  } catch (e) {
    alert(`„${file.name}“ konnte nicht als Block geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`);
  }
}

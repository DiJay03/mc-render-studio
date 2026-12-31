import { changeItem } from './items';
import { entriesOf, entryImage, openGallery } from './Gallery';
import { loadFrames, loadPack, toDataUrl, usePacks, type OpenPack } from './packs';
import { suggest, type GalleryEntry } from '../core/gallery';
import { updateNode, type Asset, type Doc } from '../core/doc';
import { effectOf } from '../core/effects';
import { guessHold } from '../core/items';
import { newId, type NodeType, type PropValue } from '../core/nodes';
import { materialOf } from '../core/blocks';
import { translate } from '../core/minecraft';
import type { PixelImage } from '../core/pixels';
import { useStore } from '../core/store';
import { readPng } from './skins';

/** Bilder aus Packs kommen ins Projekt. So bleibt es vollständig, auch wenn das Pack später fehlt. */
function withAsset(doc: Doc, asset: Asset): [Doc, string] {
  const id = Object.keys(doc.assets).find((a) => doc.assets[a].data === asset.data && doc.assets[a].kind === asset.kind) ?? newId();
  return [doc.assets[id] ? doc : { ...doc, assets: { ...doc.assets, [id]: asset } }, id];
}
/** Graue Bilder färbt das Spiel ein, zum Beispiel Zauberpartikel. */
function isGray({ data }: PixelImage): boolean {
  let n = 0, colored = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 12) { n++; if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 14) colored++; }
  return n > 0 && colored < n * 0.05;
}

async function change(id: string, entry: GalleryEntry, pack: OpenPack) {
  const image = await entryImage(pack, entry), data = toDataUrl(image), tint = entry.tint && (await pack.tint(entry.tint, 'plains'));
  useStore.getState().apply((d) => {
    const n = d.nodes[id];
    if (!n) return d;
    const sprite = n.type === 'effect' || n.type === 'particles', [next, asset] = withAsset(d, { name: entry.label, data, kind: n.type === 'item' ? 'item' : sprite ? 'sprite' : 'plant' });
    if (n.type === 'item') return changeItem(next, id, { image: asset, hold: entry.shelf === 'item' ? guessHold(image) : 'straight', glow: 0, glowRange: 100 });
    const props: Record<string, PropValue> = sprite ? { image: asset, tint: isGray(image) } : { image: asset, tint: !!tint, stretch: !!entry.stretch, hangs: !!entry.hangs, ...(tint && { color: tint }) };
    const hung = n.type === 'plant' && !!entry.hangs !== !!n.props.hangs, tall = entry.stretch ? (n.props.length as number) : 1;
    return updateNode(next, id, { props: { ...n.props, ...props }, ...(hung && { position: [n.position[0], entry.hangs ? n.position[1] + tall * n.scale[1] : Math.max(0.01, n.position[1] - tall * n.scale[1]), n.position[2]] }) });
  });
}

const TITLES: Partial<Record<NodeType, [string, GalleryEntry['shelf']]>> = { item: ['Item auswählen', 'item'], plant: ['Pflanze auswählen', 'plant'], effect: ['Partikelbild auswählen', 'particle'], particles: ['Partikelbild auswählen', 'particle'] };
export function chooseFromPack(id: string) {
  const type = useStore.getState().doc.nodes[id]?.type, [title, shelf] = TITLES[type!] ?? ['Auswählen', 'item'];
  openGallery({ title, shelf, onPick: (entry, pack) => change(id, entry, pack) });
}
/** Setzt das passende Partikelbild aus dem aktiven Pack ein. */
export async function matchEffect(id: string) {
  const n = useStore.getState().doc.nodes[id], pack = await loadPack(usePacks.getState().active).catch(() => null);
  const names = n.type === 'effect' ? effectOf(n.props.kind).pack : `${n.props.look},generic`, entry = pack && suggest(entriesOf(pack), names);
  if (entry) await change(id, entry, pack); else chooseFromPack(id);
}

/** Neue Items und Pflanzen kommen gleich aus dem aktiven Pack, die Auswahl geht dazu auf. */
export async function addNode(type: NodeType) {
  const { active } = usePacks.getState(), store = useStore.getState();
  store.add(type, type === 'blocks' && active ? { pack: active } : undefined);
  if (!active || (type !== 'item' && type !== 'plant')) return;
  const { selection } = useStore.getState(), id = selection[selection.length - 1], pack = await loadPack(active).catch(() => null);
  if (!pack) return;
  const names = type === 'item' ? ['item/diamond_sword', 'item/iron_sword'] : ['plant/short_grass', 'plant/poppy'], list = entriesOf(pack), first = names.map((n) => list.find((e) => e.id === n)).find(Boolean);
  if (first) await change(id, first, pack);
  chooseFromPack(id);
}

/** Wählt einen Block aus dem Pack zum Bauen aus. */
export function chooseBlock(node: string) {
  openGallery({ title: 'Block auswählen', shelf: 'block', onPick: (entry) => {
    const name = entry.id.slice(6), id = name + (/_stage/.test(entry.textures[0]) ? '[age=7]' : ''), { build, set, apply } = useStore.getState();
    const base = translate(name, {}).block ?? 'stone', block = `${materialOf(base)}|${base.split('|')[1] ?? ''}|${id}`;
    apply((d) => (d.nodes[node]?.props.pack ? d : updateNode(d, node, { props: { ...d.nodes[node].props, pack: usePacks.getState().active } })));
    set({ build: { ...build, block, mode: build.mode === 'remove' ? 'add' : build.mode }, building: node });
  } });
}

/** Eigenes PNG für Pflanzen und Partikel. Partikel: mehrere quadratische Bilder nebeneinander sind verschiedene Varianten. */
export function pickImage(id: string) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,.png' });
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const { data, name } = await readPng(file), frames = await loadFrames(data);
      useStore.getState().apply((d) => {
        const n = d.nodes[id];
        if (!n) return d;
        const plant = n.type === 'plant', [next, asset] = withAsset(d, { name, data, kind: plant ? 'plant' : 'sprite' });
        return updateNode(next, id, { props: { ...n.props, image: asset, tint: !plant && isGray(frames[0]), ...(plant && { stretch: false, hangs: false }) } });
      });
    } catch (e) { alert(`„${file.name}“ konnte nicht geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`); }
  };
  input.click();
}

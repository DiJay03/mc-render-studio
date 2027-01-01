import { stage } from '../render/stage';
import { useEffect } from 'react';
import { insertModel, parseBbmodel } from '../core/bbmodel';
import { characterOf } from '../core/character';
import { insertTerrain } from '../core/terrain';
import { createNode } from '../core/nodes';
import { parseSchematic, type Schematic } from '../core/schematic';
import { skinAsset, skinsOf } from '../core/things';
import { useStore } from '../core/store';
import { importBackdrop } from './backdrops';
import { importBlock } from './blocks';
import { importPack, isPackFile, usePacks } from './packs';
import { ensureGame, importGame, isGameFile, loadHeads, unknownToGame, useGame } from './game';
import { importItem, loadItem } from './items';
import { importDroppedFolder, importWorldZip, isWorldZip } from './worlds';
import { useTabs } from '../core/tabs';
import { isProjectFile, openDropped } from './files';
import { importSkin, importSkinData, looksLikeSkin, readPng } from './skins';

export async function importBbmodel(file: File, characterId: string | null = null) {
  try {
    const parsed = parseBbmodel(await file.text(), file.name);
    if (parsed.kind === 'skin') return await importSkinData(parsed.data, parsed.name, characterId, parsed.slim);
    const { apply, select, doc: before } = useStore.getState();
    const { doc, id } = insertModel(before, parsed);
    apply(() => doc);
    select([id]);
    if (parsed.warnings.length) alert(`„${parsed.name}“ wurde importiert. Hinweise:\n\n${parsed.warnings.join('\n')}`);
  } catch (e) {
    alert(`„${file.name}“ konnte nicht importiert werden.\n\n${e instanceof Error ? e.message : String(e)}`);
  }
}

export function pickBbmodel() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.bbmodel', multiple: true });
  input.onchange = async () => { for (const f of [...input.files!]) await importBbmodel(f); };
  input.click();
}

const SCHEMATIC = /\.(schem|schematic|litematic|nbt|bp)$/i;
/** Bau aus Minecraft als Blöcke-Objekt, die Figur steht danach darin. */
export async function insertBuild(name: string, { cells, size, unknown: guessed, hollow, things, skipped, biomes }: Schematic) {
  await ensureGame();
  const real = !!useGame.getState().game, unknown = await unknownToGame(guessed);
  const { apply, select, doc } = useStore.getState(), heads = skinsOf(things), loaded = await loadHeads(heads.filter((h) => !doc.assets[skinAsset(h)]).slice(0, 1000)), steves = heads.filter((h) => !doc.assets[skinAsset(h)] && !loaded[skinAsset(h)]).length;
  const left = Object.entries(skipped).sort((a, b) => b[1] - a[1]);
  const node = createNode('blocks', { name, cells, ...(things.length > 0 && { things }), ...(biomes && { biomes }), props: { ...(biomes && { biome: 'map' }), pack: usePacks.getState().active, models: 'game', ...(real && { variation: 0 }) } });
  apply((d) => insertTerrain({ ...d, assets: { ...d.assets, ...loaded } }, node));
  select([node.id]);
  const notes = [
    ...(unknown.length ? [`Für ${unknown.length === 1 ? 'einen unbekannten Block' : `${unknown.length} unbekannte Blöcke`} steht jetzt Stein: ${unknown.slice(0, 12).join(', ')}${unknown.length > 12 ? ' …' : ''}${real ? `. Minecraft ${useGame.getState().version} kennt sie nicht. Stammt die Map aus einer neueren Version, lade diese unter „Texturen“.` : ''}`] : []),
    ...(hollow ? ['Unsichtbare Blöcke tief im Inneren wurden weggelassen, damit die Ansicht flüssig bleibt.'] : []),
    ...(left.length ? [`Diese Entities kann das Programm noch nicht zeigen: ${left.slice(0, 12).map(([id, n]) => (n > 1 ? `${n} × ${id}` : id)).join(', ')}${left.length > 12 ? ' …' : ''}.`] : []),
    ...(steves ? [`${steves === 1 ? 'Ein Spielerkopf zeigt' : `${steves} Spielerköpfe zeigen`} Steve, weil der Skin nicht geladen werden konnte. Dafür ist im Windows-Programm eine Internetverbindung nötig.`] : []),
    ...(things.length && !real ? ['Schrift auf Schildern, Köpfe, Item-Rahmen, Displays, Rüstungsständer und Tiere erscheinen, sobald Minecraft unter „Texturen“ geladen ist.'] : []),
  ];
  if (notes.length) alert(`„${node.name}“ wurde importiert (${size.join(' × ')} Blöcke). Hinweise:\n\n${notes.join('\n\n')}`);
}
export async function importSchematic(file: File) {
  try { await insertBuild(file.name.replace(SCHEMATIC, ''), await parseSchematic(new Uint8Array(await file.arrayBuffer()))); } catch (e) {
    alert(`„${file.name}“ konnte nicht importiert werden.\n\n${e instanceof Error ? e.message : String(e)}`);
  }
}

export function pickSchematic() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.bp,.schem,.schematic,.litematic,.nbt', multiple: true });
  input.onchange = async () => { for (const f of [...input.files!]) await importSchematic(f); };
  input.click();
}

/** JPG, WebP und HDR können nur Hintergründe sein, ein PNG dann, wenn es für einen Skin zu groß ist. */
async function isBackdrop(file: File) {
  if (/\.(jpe?g|webp|hdr)$/i.test(file.name)) return true;
  const b = new DataView(await file.slice(0, 24).arrayBuffer());
  if (b.byteLength < 24 || b.getUint32(0) !== 0x89504e47 || Math.max(b.getUint32(16), b.getUint32(20)) <= 512) return false;
  // Item-Bilder aus dem Netz sind oft stark vergrößert, haben aber einen durchsichtigen Rand.
  const item = await readPng(file).then((f) => loadItem(f.data)).catch(() => null);
  return !item?.data.some((v, i) => i % 4 === 3 && v < 12);
}

/** Dateien aufs Fenster ziehen: .bbmodel wird ein Modell, ein Skin-PNG der Skin der ausgewählten oder einer neuen Figur, andere kleine PNGs werden Items, größere Bilder der Hintergrund. */
export function useFileDrop() {
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (stage.exporting) return;
      // Den Zugriff auf die Datei gibt es nur, solange das Loslassen verarbeitet wird.
      const handles = new Map([...e.dataTransfer!.items].filter((i) => i.kind === 'file').map((i) => [i.getAsFile()?.name, (i as { getAsFileSystemHandle?: () => Promise<unknown> }).getAsFileSystemHandle?.()]));
      const folder = [...e.dataTransfer!.items].map((i) => i.webkitGetAsEntry?.()).find((f) => f?.isDirectory);
      if (folder) { useTabs.setState({ home: false }); await importDroppedFolder(folder as FileSystemDirectoryEntry); return; }
      const files = [...e.dataTransfer!.files], projects = files.filter((f) => isProjectFile(f.name)), others = files.filter((f) => !isProjectFile(f.name));
      for (const f of projects) await openDropped(f, handles.get(f.name));
      if (!others.length) return;
      useTabs.setState({ home: false });
      const { doc, selection } = useStore.getState();
      const active = selection[selection.length - 1] ?? null;
      let target = characterOf(doc, active)?.id ?? null;
      for (const file of others) {
        if (isGameFile(file)) { if (await importGame(file)) useStore.getState().set({ tab: 'packs' }); continue; }
        if (await isWorldZip(file)) { await importWorldZip(file); continue; }
        if (isPackFile(file)) { if (await importPack(file)) useStore.getState().set({ tab: 'packs' }); continue; }
        if (active && doc.nodes[active]?.type === 'blocks' && /\.png$/i.test(file.name)) { await importBlock(file); continue; }
        if (SCHEMATIC.test(file.name)) { await importSchematic(file); continue; }
        if (await isBackdrop(file)) { await importBackdrop(file); continue; }
        if (/\.bbmodel$/i.test(file.name)) await importBbmodel(file, target);
        else if (/\.png$/i.test(file.name) && !(await looksLikeSkin(file).catch(() => true))) { await importItem(file, active); continue; }
        else await importSkin(file, target);
        target = null;
      }
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
}

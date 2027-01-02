import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { galleryOf, matches, SHELVES, type GalleryEntry, type Shelf } from '../core/gallery';
import type { PixelImage } from '../core/pixels';
import { useGame } from './game';
import { Icon } from './icons';
import { joinImages, pickPack, toDataUrl, usePack, usePacks, type OpenPack } from './packs';

interface Request { shelf: Shelf; title: string; onPick: (entry: GalleryEntry, pack: OpenPack) => void | Promise<void> }
const useGallery = create<{ open: Request | null }>()(() => ({ open: null }));
/** Öffnet die Auswahl aus den geladenen Texturepacks. */
export const openGallery = (open: Request) => useGallery.setState({ open });

const lists = new WeakMap<OpenPack, GalleryEntry[]>();
export function entriesOf(pack: OpenPack): GalleryEntry[] {
  let e = lists.get(pack);
  if (!e) lists.set(pack, (e = galleryOf(pack.pack.textures.keys())));
  return e;
}
/** Das ganze Bild eines Eintrags: Pflanzen übereinander, Partikel nebeneinander. Farben kommen nicht ins Bild. */
export async function entryImage(pack: OpenPack, e: GalleryEntry): Promise<PixelImage> {
  const parts = (await Promise.all(e.textures.map((t) => pack.image(t)))).filter((i): i is PixelImage => !!i);
  if (!parts.length) throw new Error(`„${e.label}“ ist im Texturepack nicht lesbar.`);
  return joinImages(parts, e.shelf !== 'particle');
}
const thumbs = new WeakMap<OpenPack, Map<string, Promise<string>>>();
function thumbnail(pack: OpenPack, e: GalleryEntry): Promise<string> {
  let kept = thumbs.get(pack);
  if (!kept) thumbs.set(pack, (kept = new Map()));
  let p = kept.get(e.id);
  if (!p) kept.set(e.id, (p = (async () => {
    // Bei Partikeln zeigt ein Bild aus der Mitte am meisten.
    const list = e.shelf === 'particle' ? [e.textures[Math.floor(e.textures.length / 3)]] : e.textures;
    const parts = (await Promise.all(list.map((t) => pack.face({ tex: t, tint: e.tint }, 'plains')))).filter((i): i is PixelImage => !!i);
    return parts.length ? toDataUrl(joinImages(parts, true)) : '';
  })()));
  return p;
}

function Thumb({ pack, entry, onPick }: { pack: OpenPack; entry: GalleryEntry; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null), [src, set] = useState('');
  useEffect(() => {
    // Erst laden, wenn das Bild gleich zu sehen ist: Ein Pack hat Tausende davon.
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); void thumbnail(pack, entry).then(set); } }, { rootMargin: '200px' });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, [pack, entry]);
  return (
    <button ref={ref} className="thumb" title={`${entry.label}\n${entry.id.slice(entry.id.indexOf('/') + 1)}`} aria-label={entry.label} onClick={onPick}>
      <span>{src && <img src={src} alt="" draggable={false} />}</span><small>{entry.label}</small>
    </button>
  );
}

export function GalleryDialog() {
  const { open } = useGallery(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  const close = () => useGallery.setState({ open: null });
  return (
    <dialog ref={ref} className="gallery" aria-label={open?.title ?? 'Auswahl'} onClose={close} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {open && <Shelves key={open.title} request={open} close={close} />}
    </dialog>
  );
}
function Shelves({ request, close }: { request: Request; close: () => void }) {
  const { list: own, active } = usePacks(), game = useGame((s) => s.game);
  // Die eigene Minecraft-Datei ist ebenfalls eine Quelle, auch ganz ohne Texturepack.
  const list = useMemo(() => [...own, ...(game ? [{ id: 'game', ref: game.ref, name: 'Minecraft (Original)' }] : [])], [own, game]);
  const [ref, setRef] = useState(active || list[0]?.ref || ''), [shelf, setShelf] = useState(request.shelf), [query, setQuery] = useState('');
  const current = list.some((e) => e.ref === ref) ? ref : active || list[0]?.ref || '';
  const pack = usePack(current);
  const shown = useMemo(() => (pack ? entriesOf(pack).filter((e) => e.shelf === shelf && matches(e, query)) : []), [pack, shelf, query]);
  const pick = async (e: GalleryEntry) => {
    try { await request.onPick(e, pack!); close(); } catch (error) { alert(error instanceof Error ? error.message : String(error)); }
  };
  return (
    <div className="gallery-body" onDragOver={(e) => e.preventDefault()}>
      <header>
        <h2>{request.title}</h2>
        <button className="icon-button plain" aria-label="Schließen" onClick={close}><Icon name="close" /></button>
      </header>
      {!list.length ? (
        <div className="empty">
          <p>Noch kein Texturepack geladen.</p>
          <p className="muted">Lade ein Pack für die Java Edition als ZIP-Datei oder unter „Texturen“ deine Minecraft-Datei. Danach findest du hier alle Items, Pflanzen, Blöcke und Partikel daraus.</p>
          <button className="primary" onClick={pickPack}>Texturepack hochladen</button>
        </div>
      ) : (
        <>
          <div className="gallery-tools">
            <label className="search"><Icon name="search" /><input autoFocus type="search" placeholder="Suchen, z. B. Schwert oder sword" aria-label="Suchen" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <select aria-label="Texturepack" value={current} onChange={(e) => setRef(e.target.value)}>{list.map((e) => <option key={e.id} value={e.ref}>{e.name}</option>)}</select>
            <div className="segmented" role="group" aria-label="Bereich">
              {(Object.keys(SHELVES) as Shelf[]).map((s) => <button key={s} aria-pressed={shelf === s} onClick={() => setShelf(s)}>{SHELVES[s]}</button>)}
            </div>
          </div>
          <div className="thumbs">
            {shown.map((e) => <Thumb key={e.id + current} pack={pack!} entry={e} onPick={() => void pick(e)} />)}
            {pack === undefined && <p className="muted">Lädt …</p>}
            {pack && !shown.length && <p className="muted">Nichts gefunden. Du kannst deutsch oder mit den englischen Dateinamen suchen.</p>}
          </div>
        </>
      )}
    </div>
  );
}

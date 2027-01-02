import { useEffect, useState, type CSSProperties } from 'react';
import { ContextMenu } from './ContextMenu';
import { GalleryDialog } from './Gallery';
import { MobDialog } from './mobs';
import { WorldDialog } from './WorldDialog';
import { Splitter, useSize } from './layout';
import { UpdateDialog } from './Updates';
import { Viewport } from '../viewport/Viewport';
import { HelpDialog } from './HelpDialog';
import { SettingsDialog } from './SettingsDialog';
import { Inspector } from './Inspector';
import { Notices } from './Notices';
import { Outliner } from './Outliner';
import { useFileDrop } from './imports';
import { useTabs } from '../core/tabs';
import { StartPage } from './StartPage';
import { CloseDialog, TabBar } from './TabBar';
import { TopBar } from './TopBar';
import { useStore } from '../core/store';
import { ViewOverlay } from './ViewOverlay';
import { useShortcuts } from './shortcuts';

const SIDE = 350, LIST = 210;
export function App() {
  useShortcuts();
  useFileDrop();
  const [side, setSide] = useSize('sidebar', SIDE), [list, setList] = useSize('list', LIST);
  const [widest, setWidest] = useState(() => window.innerWidth * 0.65);
  useEffect(() => { const fit = () => setWidest(window.innerWidth * 0.65); window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);
  const home = useTabs((s) => s.home), active = useTabs((s) => s.active);
  const picking = useStore((s) => !!(s.pickFocus || s.building));
  return (
    <div className="app" style={{ '--side': `${Math.min(side, widest)}px` } as CSSProperties}>
      <TabBar />
      <TopBar />
      <main className="viewport" inert={home} data-picking={picking || undefined} onPointerDown={() => (document.activeElement as HTMLElement | null)?.blur()}>
        <Viewport />
        <ViewOverlay />
        {!home && <Notices />}
      </main>
      <Splitter label="Breite der Seitenleiste" vertical size={side} min={260} max={widest} def={SIDE} value={(e) => window.innerWidth - e.clientX} onChange={setSide} />
      <aside className="sidebar" inert={home} style={{ gridTemplateRows: `${list}px 5px minmax(0, 1fr)` }}>
        <Outliner key={`liste-${active}`} />
        <Splitter label="Höhe der Szene-Liste" vertical={false} size={list} min={90} max={window.innerHeight * 0.7} def={LIST} value={(e) => e.clientY - 76} onChange={setList} />
        <Inspector key={active} />
      </aside>
      {home && <StartPage />}
      <ContextMenu />
      <CloseDialog />
      <HelpDialog />
      <SettingsDialog />
      <GalleryDialog />
      <MobDialog />
      <WorldDialog />
      <UpdateDialog />
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { characterOf } from '../core/character';
import { renderCameraId } from '../core/camera';
import { movable } from '../core/clip';
import { isLocked } from '../core/doc';
import { NODE_DEFS } from '../core/nodes';
import { keyLabel, keysFor, type ActionId } from '../core/shortcuts';
import { useSettings } from '../core/settings';
import { useStore } from '../core/store';
import { closeMenu, useMenu, type MenuAt } from './contextMenu';
import { Icon, type IconName } from './icons';
import * as act from './objectActions';

interface Entry { label: string; run: () => void; icon?: IconName; key?: ActionId; off?: boolean; danger?: boolean }

/** Was ein Rechtsklick anbietet: vor allem Dinge, für die es rechts in den Eigenschaften keinen Knopf gibt. */
function entriesFor({ id, point, block }: MenuAt): { title: string; groups: (Entry | false)[][] } {
  const s = useStore.getState(), { doc, selection } = s, { clip, pose } = act.clipboard, camera = renderCameraId(doc), aimable = !!camera && !isLocked(doc, camera);
  const insert: Entry = { label: point && clip && !clip.items.every((i) => i.part) ? 'Hier einfügen' : 'Einfügen', key: 'paste', off: !clip, run: () => act.paste(point) };
  const views: Entry[] = [{ label: 'Alles einblenden', icon: 'eye', off: !act.someHidden(doc), run: act.showAll }];
  if (!id) return { title: 'Szene', groups: [
    [insert, { label: 'Alles auswählen', key: 'all', run: () => s.select(Object.keys(doc.nodes)) }, ...views],
    [{ label: 'Kamera-Ansicht', key: 'camera', icon: 'camera', off: !camera, run: () => s.set({ through: !s.through }) }, { label: 'Render-Vorschau', key: 'render', run: s.toggleProof }],
  ] };
  const node = doc.nodes[id], many = selection.length > 1, locked = isLocked(doc, id), ownLock = node.locked, free = movable(doc, selection), solid = selection.some((i) => !NODE_DEFS[doc.nodes[i].type].isHelper);
  const figure = characterOf(doc, id), up = node.parent ? doc.nodes[node.parent] : null, placed = free.length > 0 && solid && !free.some((i) => doc.nodes[i].rig);
  return { title: many ? `${selection.length} Objekte` : node.name, groups: [
    !!block && !many ? [
      { label: 'Diesen Block entfernen', off: locked, run: () => act.removeBlock(id, block) },
      { label: 'Mit diesem Block bauen', icon: 'blocks', off: locked, run: () => act.buildWith(id, block) },
    ] : [],
    [
      free.length > 0 && { label: 'Kopieren', key: 'copy', run: () => void act.copy() },
      free.length > 0 && { label: 'Ausschneiden', key: 'cut', off: locked, run: act.cut },
      insert,
      free.length > 0 && { label: 'Duplizieren', key: 'duplicate', run: s.duplicateSelected },
    ],
    [
      !many && node.type !== 'bone' && { label: 'Umbenennen', key: 'rename', run: () => void window.dispatchEvent(new Event('rename')) },
      free.length > 0 && !free.every((i) => doc.nodes[i].rig) && { label: 'Gruppieren', key: 'group', icon: 'group', off: locked, run: s.groupSelected },
      !many && node.type === 'group' && !node.rig && node.children.length > 0 && { label: 'Gruppe auflösen', off: locked, run: () => act.dissolve(id) },
      !many && !!up && { label: figure && node.type === 'bone' ? 'Ganze Figur auswählen' : `„${up.name}“ auswählen`, run: () => s.select([figure && node.type === 'bone' ? figure.id : up.id]) },
    ],
    [
      { label: 'Ansicht darauf richten', key: 'focus', run: () => s.view('focus') },
      solid && { label: 'Kamera darauf richten', icon: 'camera', off: !aimable, run: act.aimCamera },
      solid && { label: 'Hier scharfstellen', off: !aimable, run: () => act.focusHere(point) },
    ],
    [
      placed && { label: 'Auf den Boden stellen', off: locked, run: act.toGround },
      placed && { label: 'Zur Kamera drehen', off: locked, run: act.toCamera },
      selection.some((i) => act.isTurned(doc.nodes[i])) && solid && { label: 'Drehung zurücksetzen', off: locked, run: act.resetTurn },
      selection.some((i) => act.isSized(doc.nodes[i])) && { label: 'Größe zurücksetzen', off: locked, run: act.resetSize },
      !many && !!figure && { label: 'Pose kopieren', icon: 'character', run: () => act.copyPose(figure.id) },
      !many && !!figure && !!pose && { label: 'Pose einfügen', off: locked, run: () => act.pastePose(figure.id) },
    ],
    [
      { label: node.visible ? 'Ausblenden' : 'Einblenden', key: 'hide', icon: node.visible ? 'eyeOff' : 'eye', run: () => s.apply((d) => ({ ...d, nodes: { ...d.nodes, ...Object.fromEntries(selection.map((i) => [i, { ...d.nodes[i], visible: !node.visible }])) } })) },
      solid && { label: 'Nur das zeigen', run: act.showOnly },
      ...views,
      { label: ownLock ? 'Entsperren' : 'Sperren', icon: ownLock ? 'unlock' : 'lock', run: () => act.setLocked(!ownLock) },
    ],
    [free.length > 0 && { label: 'Entfernen', key: 'delete', icon: 'close', danger: true, off: locked, run: s.removeSelected }],
  ] };
}

export function ContextMenu() {
  const at = useMenu((s) => s.at);
  return at && <Menu key={`${at.x},${at.y},${at.id}`} at={at} />;
}

function Menu({ at }: { at: MenuAt }) {
  const ref = useRef<HTMLDivElement>(null), keys = useSettings((s) => s.keys);
  const [{ title, groups }] = useState(() => entriesFor(at)), [place, setPlace] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const el = ref.current!, r = el.getBoundingClientRect();
    // Passt es unten oder rechts nicht hin, klappt es zur anderen Seite auf.
    setPlace({ left: Math.max(4, at.x + r.width > innerWidth - 4 ? at.x - r.width : at.x), top: Math.max(4, Math.min(at.y, innerHeight - r.height - 4)) });
    el.focus();
  }, [at]);
  useEffect(() => {
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) closeMenu(); };
    const key = (e: KeyboardEvent) => {
      const items = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') items[(i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + items.length) % items.length]?.focus();
      else if (e.key === 'Escape') closeMenu();
      else if (e.key === 'Enter' || e.key === ' ') return e.stopPropagation();
      else return closeMenu();
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', closeMenu);
      window.removeEventListener('resize', closeMenu);
    };
  }, []);
  return (
    <div ref={ref} className="menu-list context" role="menu" aria-label={title} tabIndex={-1} style={place} onContextMenu={(e) => e.preventDefault()}>
      <span className="menu-title">{title}</span>
      {groups.map((g) => g.filter((e) => !!e)).filter((g) => g.length).map((g, i) => (
        <div key={i} role="group">
          {g.map((e) => (
            <button key={e.label} role="menuitem" disabled={e.off} data-danger={e.danger || undefined} onClick={() => { closeMenu(); e.run(); }}>
              <span className="menu-icon">{e.icon && <Icon name={e.icon} />}</span><span>{e.label}</span>{e.key && keysFor(keys, e.key)[0] && <kbd>{keyLabel(keysFor(keys, e.key)[0])}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

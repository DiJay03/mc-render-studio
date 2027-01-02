import { useEffect, useRef } from 'react';
import { useHint } from '../core/settings';
import { useStore } from '../core/store';
import { activate, docOf, dropTab, isDirty, isUntouched, moveTab, useTabs } from '../core/tabs';
import { stage } from '../render/stage';
import { closeTab, newProject, saveProject, useClosing } from './files';
import { Icon } from './icons';

/** Alle offenen Projekte. Mittlere Maustaste schließt, Ziehen sortiert um. */
export function TabBar() {
  const { tabs, active, home } = useTabs(), dragged = useRef<string | null>(null);
  // Name und Änderungen des sichtbaren Projekts stehen im Store.
  useStore((s) => s.doc.name);
  const hint = useHint();
  useStore((s) => s.doc !== s.savedDoc);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('[data-active]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [active, home]);
  const list = home && tabs.length === 1 && isUntouched(tabs[0]) ? [] : tabs;
  return (
    <nav className="tabbar" aria-label="Offene Projekte">
      <button aria-label="Startseite" title="Startseite: zuletzt geöffnete Projekte" aria-pressed={home} onClick={() => { if (!stage.exporting) useTabs.setState({ home: true }); }}><Icon name="home" /></button>
      <div ref={row} className="project-tabs" role="tablist" aria-label="Projekte">
        {list.map((t) => {
          const { name } = docOf(t), dirty = isDirty(t), on = !home && t.id === active;
          return (
            <div key={t.id} className="project-tab" data-active={on || undefined} data-dirty={dirty || undefined} draggable
              onDragStart={(e) => { dragged.current = t.id; e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { dragged.current = null; }}
              onDragOver={(e) => { if (dragged.current) { e.preventDefault(); moveTab(dragged.current, t.id); } }}
              onAuxClick={(e) => { if (e.button === 1) closeTab(t.id); }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}>
              <button role="tab" aria-selected={on} title={[t.ref?.where || t.ref?.name || 'Noch in keiner Datei', dirty && 'Ungespeicherte Änderungen'].filter(Boolean).join('\n')} onClick={() => { if (!stage.exporting) activate(t.id); }}><span>{name || 'Unbenannt'}</span></button>
              <button aria-label={`${name} schließen`} title={hint('Schließen', 'close')} onClick={() => closeTab(t.id)}><Icon name="close" /></button>
            </div>
          );
        })}
      </div>
      <button aria-label="Neues Projekt in neuem Tab" title={hint('Neues Projekt', 'new')} onClick={newProject}><Icon name="plus" /></button>
    </nav>
  );
}

export function CloseDialog() {
  const { id } = useClosing(), tab = useTabs((s) => s.tabs.find((t) => t.id === id)), ref = useRef<HTMLDialogElement>(null);
  const done = () => useClosing.setState({ id: null });
  useEffect(() => { if (tab) ref.current?.showModal(); }, [tab?.id]);
  if (!tab) return null;
  return (
    <dialog ref={ref} className="help closing" aria-labelledby="closing-title" onClose={done}>
      <div className="help-body">
        <h2 id="closing-title">„{docOf(tab).name}“ speichern?</h2>
        <p>Es gibt ungespeicherte Änderungen. Ohne Speichern gehen sie verloren.</p>
        <div className="buttons">
          <button onClick={done}>Abbrechen</button>
          <button onClick={() => { done(); dropTab(tab.id); }}>Nicht speichern</button>
          <button className="primary" autoFocus onClick={() => { done(); void saveProject(false, tab.id).then((ok) => { if (ok) closeTab(tab.id); }); }}>Speichern</button>
        </div>
      </div>
    </dialog>
  );
}

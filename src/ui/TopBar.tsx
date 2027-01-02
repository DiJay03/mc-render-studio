import { useHint } from '../core/settings';
import { useStore, type Tool } from '../core/store';
import { useTabs } from '../core/tabs';
import { Icon, type IconName } from './icons';
import { useBackup } from './backup';
import { UpdateButton } from './Updates';
import { ExportMenu } from './ExportMenu';
import { newProject, openProject, saveProject } from './files';

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: 'select', label: 'Auswählen' },
  { tool: 'translate', label: 'Verschieben' },
  { tool: 'rotate', label: 'Drehen' },
  { tool: 'scale', label: 'Skalieren' },
];

export function TopBar() {
  const s = useStore(), hint = useHint();
  const backup = useBackup(), home = useTabs((t) => t.home);
  const dirty = s.doc !== s.savedDoc;
  return (
    <header className="topbar" inert={home}>
      <div className="bar-part">
        <button onClick={newProject} title={hint('Öffnet einen neuen Tab', 'new')}>Neu</button>
        <button onClick={() => void openProject()} title={hint('Projekt öffnen', 'open')}>Öffnen</button>
        <button onClick={(e) => void saveProject(e.shiftKey)} title={hint('Projekt speichern', 'save', 'Umschalt+Klick: Speichern unter')}>Speichern</button>
        <input
          className="project-name" aria-label="Projektname" value={s.doc.name}
          onChange={(e) => { const name = e.target.value; s.apply((d) => ({ ...d, name }), 'name'); }}
          onBlur={() => { if (!s.doc.name.trim()) s.apply((d) => ({ ...d, name: 'Unbenannt' }), 'name'); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        <span className="muted" role="status" title={!dirty ? undefined : backup.failed ? 'Die automatische Sicherung funktioniert gerade nicht. Bitte regelmäßig speichern.' : backup.at ? 'Automatisch zwischengesichert. Für eine Projektdatei auf „Speichern“ klicken.' : undefined}>{dirty ? 'Ungespeichert' : ''}</span>
      </div>
      <div className="bar-part tools">
        <div className="segmented" role="group" aria-label="Werkzeug">
          {TOOLS.map((t) => (
            <button key={t.tool} className="icon-button" aria-pressed={s.tool === t.tool} aria-label={t.label} title={hint(t.label, `tool.${t.tool}`)} onClick={() => s.set({ tool: t.tool })}>
              <Icon name={t.tool as IconName} />
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Achsen">
          <button aria-pressed={s.space === 'world'} title={hint('Achsen der Welt', 'space')} onClick={() => s.set({ space: 'world' })}>Global</button>
          <button aria-pressed={s.space === 'local'} title={hint('Achsen des Objekts', 'space')} onClick={() => s.set({ space: 'local' })}>Lokal</button>
        </div>
        <div className="segmented">
          <button className="icon-button" aria-pressed={s.snap} aria-label="Einrasten" title="Einrasten (Strg halten kehrt es um)" onClick={() => s.set({ snap: !s.snap })}><Icon name="magnet" /></button>
          <select aria-label="Einrast-Schritt" value={s.snapStep} onChange={(e) => s.set({ snapStep: Number(e.target.value) })}>
            <option value={0.0625}>1 Pixel</option>
            <option value={0.25}>¼ Block</option>
            <option value={0.5}>½ Block</option>
            <option value={1}>1 Block</option>
          </select>
        </div>
      </div>
      <div className="bar-part end">
        <UpdateButton />
        <button className="icon-button" aria-label="Einstellungen" title={hint('Einstellungen und eigene Tasten', 'settings')} onClick={() => s.set({ dialog: 'settings' })}><Icon name="settings" /></button>
        <button className="icon-button" aria-label="Hilfe" title={hint('Hilfe und Tastenkürzel', 'help')} onClick={() => s.set({ dialog: 'help' })}><Icon name="help" /></button>
        <button aria-pressed={!s.showHelpers} title={hint('Raster, Gizmo und Rahmen ausblenden', 'preview')} onClick={() => s.set({ showHelpers: !s.showHelpers })}>Ohne Hilfen</button>
        <button className="icon-button" aria-label="Rückgängig" title={hint('Rückgängig', 'undo')} disabled={!s.past.length} onClick={s.undo}><Icon name="undo" /></button>
        <button className="icon-button" aria-label="Wiederholen" title={hint('Wiederholen', 'redo')} disabled={!s.future.length} onClick={s.redo}><Icon name="redo" /></button>
        <ExportMenu />
      </div>
    </header>
  );
}

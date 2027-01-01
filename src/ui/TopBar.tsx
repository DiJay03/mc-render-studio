import { useStore, type Tool } from '../core/store';
import { useTabs } from '../core/tabs';
import { Icon, type IconName } from './icons';
import { useBackup } from './backup';
import { UpdateButton } from './Updates';
import { ExportMenu } from './ExportMenu';
import { newProject, openProject, saveProject } from './files';

const TOOLS: { tool: Tool; label: string; key: string }[] = [
  { tool: 'select', label: 'Auswählen', key: 'Q' },
  { tool: 'translate', label: 'Verschieben', key: 'G' },
  { tool: 'rotate', label: 'Drehen', key: 'R' },
  { tool: 'scale', label: 'Skalieren', key: 'S' },
];

export function TopBar() {
  const s = useStore();
  const backup = useBackup(), home = useTabs((t) => t.home);
  const dirty = s.doc !== s.savedDoc;
  return (
    <header className="topbar" inert={home}>
      <div className="bar-part">
        <button onClick={newProject} title="Strg+N, öffnet einen neuen Tab">Neu</button>
        <button onClick={() => void openProject()} title="Strg+O">Öffnen</button>
        <button onClick={(e) => void saveProject(e.shiftKey)} title="Strg+S, mit Umschalt: Speichern unter">Speichern</button>
        <input
          className="project-name" aria-label="Projektname" value={s.doc.name}
          onChange={(e) => { const name = e.target.value; s.apply((d) => ({ ...d, name }), 'name'); }}
          onBlur={() => { if (!s.doc.name.trim()) s.apply((d) => ({ ...d, name: 'Unbenannt' }), 'name'); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        <span className="muted" role="status" title={!dirty ? undefined : backup.failed ? 'Die automatische Sicherung funktioniert gerade nicht. Bitte regelmäßig speichern.' : backup.at ? 'Automatisch zwischengesichert. Für eine Projektdatei Strg+S drücken.' : undefined}>{dirty ? 'Ungespeichert' : ''}</span>
      </div>
      <div className="bar-part tools">
        <div className="segmented" role="group" aria-label="Werkzeug">
          {TOOLS.map((t) => (
            <button key={t.tool} className="icon-button" aria-pressed={s.tool === t.tool} aria-label={t.label} title={`${t.label} (${t.key})`} onClick={() => s.set({ tool: t.tool })}>
              <Icon name={t.tool as IconName} />
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Achsen">
          <button aria-pressed={s.space === 'world'} title="Achsen der Welt (L)" onClick={() => s.set({ space: 'world' })}>Global</button>
          <button aria-pressed={s.space === 'local'} title="Achsen des Objekts (L)" onClick={() => s.set({ space: 'local' })}>Lokal</button>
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
        <button className="icon-button" aria-label="Hilfe" title="Hilfe und Tastenkürzel (F1)" onClick={() => s.set({ dialog: 'help' })}><Icon name="help" /></button>
        <button aria-pressed={!s.showHelpers} title="Raster, Gizmo und Rahmen ausblenden (V)" onClick={() => s.set({ showHelpers: !s.showHelpers })}>Vorschau</button>
        <button className="icon-button" aria-label="Rückgängig" title="Rückgängig (Strg+Z)" disabled={!s.past.length} onClick={s.undo}><Icon name="undo" /></button>
        <button className="icon-button" aria-label="Wiederholen" title="Wiederholen (Strg+Y)" disabled={!s.future.length} onClick={s.redo}><Icon name="redo" /></button>
        <ExportMenu />
      </div>
    </header>
  );
}

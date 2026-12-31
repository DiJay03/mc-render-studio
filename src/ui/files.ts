import { defaultDoc, emptyDoc, type Doc } from '../core/doc';
import { parseProject, serialize } from '../core/project';
import { useStore } from '../core/store';

/** Chrome und Edge können direkt in die gewählte Datei speichern, andere Browser laden sie herunter. */
interface FileHandle { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(s: string): Promise<void>; close(): Promise<void> }> }
const picker = window as unknown as {
  showSaveFilePicker?: (o: object) => Promise<FileHandle>;
  showOpenFilePicker?: (o: object) => Promise<FileHandle[]>;
};
const types = [{ description: 'MC Render Studio Projekt', accept: { 'application/json': ['.json'] } }];
let handle: FileHandle | null = null;

const aborted = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const fail = (what: string, e: unknown) => { if (!aborted(e)) alert(`${what}\n\n${e instanceof Error ? e.message : String(e)}`); };
const isDirty = () => useStore.getState().doc !== useStore.getState().savedDoc;
const mayDiscard = () => !isDirty() || confirm('Es gibt ungespeicherte Änderungen. Trotzdem verwerfen?');

export function newProject() {
  if (!mayDiscard()) return;
  handle = null;
  useStore.getState().load(defaultDoc());
}

export async function saveProject(as = false) {
  const { doc, markSaved } = useStore.getState();
  const suggestedName = `${doc.name.replace(/[\\/:*?"<>|]/g, '_')}.json`;
  try {
    if (picker.showSaveFilePicker) {
      if (as || !handle) handle = await picker.showSaveFilePicker({ suggestedName, types });
      const out = await handle.createWritable();
      await out.write(serialize(doc));
      await out.close();
    } else {
      const url = URL.createObjectURL(new Blob([serialize(doc)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: suggestedName }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    markSaved(doc);
  } catch (e) { fail('Das Projekt konnte nicht gespeichert werden.', e); }
}

export async function openProject() {
  if (!mayDiscard()) return;
  try {
    if (picker.showOpenFilePicker) {
      const [h] = await picker.showOpenFilePicker({ types });
      await loadFile(await h.getFile());
      handle = h;
    } else {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
      input.onchange = () => { if (input.files?.[0]) loadFile(input.files[0]).catch((e) => fail('Das Projekt konnte nicht geöffnet werden.', e)); };
      input.click();
    }
  } catch (e) { fail('Das Projekt konnte nicht geöffnet werden.', e); }
}

/** Lädt ein Projekt, das in keiner Datei steht, z. B. aus der automatischen Sicherung. */
export function openAsUnsaved(doc: Doc) {
  if (!mayDiscard()) throw openAsUnsaved.declined;
  handle = null;
  useStore.getState().load(doc);
  useStore.setState({ savedDoc: emptyDoc() });
}
openAsUnsaved.declined = new Error('Abgelehnt');

async function loadFile(file: File) {
  const doc = parseProject(await file.text());
  useStore.getState().load(doc);
}

window.addEventListener('beforeunload', (e) => { if (isDirty()) e.preventDefault(); });

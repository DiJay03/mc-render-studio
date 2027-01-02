import { create } from 'zustand';
import { type Doc } from './doc';
import { defaultDoc } from './hero';
import { newId } from './nodes';
import { snapshot, useStore, type Snapshot } from './store';

/** Woher ein Projekt kommt. `key` ist im Windows-Programm der Pfad, im Browser eine Nummer zum `handle`. */
export interface FileRef { key: string; name: string; where: string; handle?: unknown }
/** Ein offenes Projekt. Das sichtbare steht im Store, alle anderen warten in `parked`. */
export interface Tab { id: string; ref: FileRef | null; parked: (Snapshot & { view: unknown }) | null }
interface TabState { tabs: Tab[]; active: string; /** Die Startseite liegt über dem Editor. */ home: boolean }

const fresh = (): Tab => ({ id: newId(), ref: null, parked: null });
const first = fresh();
export const useTabs = create<TabState>()(() => ({ tabs: [first], active: first.id, home: false }));

/** Blick der freien Ansicht. Die 3D-Ansicht trägt sich hier ein. */
export const freeView: { read: () => unknown; apply: (v: unknown) => void } = { read: () => null, apply: () => {} };

const live = (t: Tab) => t.parked ?? useStore.getState();
export const docOf = (t: Tab): Doc => live(t).doc;
export const isDirty = (t: Tab) => live(t).doc !== live(t).savedDoc;
export const activeTab = () => { const { tabs, active } = useTabs.getState(); return tabs.find((t) => t.id === active)!; };
/** Frisch angelegt und nie angefasst: Ein geöffnetes Projekt darf seinen Platz nehmen. */
export const isUntouched = (t: Tab) => !t.ref && !isDirty(t) && !live(t).past.length && !live(t).future.length;
const patch = (id: string, p: Partial<Tab>) => useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...p } : t)) }));

function park() {
  useStore.getState().endDrag();
  patch(useTabs.getState().active, { parked: { ...snapshot(), view: freeView.read() } });
}
export function activate(id: string) {
  const { tabs, active } = useTabs.getState(), next = tabs.find((t) => t.id === id);
  if (!next) return;
  if (id !== active) {
    park();
    const { view, ...state } = next.parked!;
    useTabs.setState((s) => ({ active: id, tabs: s.tabs.map((t) => (t.id === id ? { ...t, parked: null } : t)) }));
    useStore.getState().restore(state);
    freeView.apply(view);
  }
  useTabs.setState({ home: false });
}
/** Öffnet ein Projekt neben den anderen. `saved` = Stand in der Datei, sonst gilt es als ungespeichert. */
export function addTab(doc: Doc, ref: FileRef | null = null, saved = true) {
  let tab = activeTab();
  if (!isUntouched(tab) || (!ref && saved)) {
    park();
    tab = fresh();
    useTabs.setState((s) => { const at = s.tabs.findIndex((t) => t.id === s.active) + 1; return { tabs: [...s.tabs.slice(0, at), tab, ...s.tabs.slice(at)], active: tab.id }; });
  }
  useStore.getState().load(doc);
  // Ein anderes Objekt als Vergleich genügt, damit es als geändert gilt.
  if (!saved) useStore.setState({ savedDoc: { ...doc } });
  freeView.apply(null);
  patch(tab.id, { ref });
  useTabs.setState({ home: false });
  return tab.id;
}
export function addFresh() {
  // Auf der Startseite wartet oft schon ein leeres Projekt.
  const { tabs, home } = useTabs.getState();
  if (home && tabs.length === 1 && isUntouched(tabs[0])) return useTabs.setState({ home: false });
  addTab(defaultDoc());
}
/** Schließt ohne Nachfrage. Nach dem letzten Projekt kommt die Startseite. */
export function dropTab(id: string) {
  const { tabs, active } = useTabs.getState(), at = tabs.findIndex((t) => t.id === id);
  if (at < 0) return;
  if (tabs.length === 1) {
    const tab = fresh();
    useTabs.setState({ tabs: [tab], active: tab.id, home: true });
    useStore.getState().load(defaultDoc());
    freeView.apply(null);
    return;
  }
  if (id === active) { const { home } = useTabs.getState(); activate((tabs[at + 1] ?? tabs[at - 1]).id); useTabs.setState({ home }); }
  useTabs.setState((s) => ({ tabs: s.tabs.filter((t) => t.id !== id) }));
}
export function stepTab(by: number) {
  const { tabs, active } = useTabs.getState(), at = tabs.findIndex((t) => t.id === active);
  activate(tabs[(at + by + tabs.length) % tabs.length].id);
}
export const moveTab = (id: string, before: string) => useTabs.setState((s) => {
  if (id === before) return s;
  const from = s.tabs.findIndex((t) => t.id === id), to = s.tabs.findIndex((t) => t.id === before), tabs = [...s.tabs], [tab] = tabs.splice(from, 1);
  tabs.splice(to, 0, tab);
  return { tabs };
});
/** Das Projekt liegt jetzt so in der Datei. Inzwischen kann weitergearbeitet worden sein, deshalb zählt `doc`. */
export function markSaved(id: string, doc: Doc, ref: FileRef | null) {
  const tab = useTabs.getState().tabs.find((t) => t.id === id);
  if (!tab) return;
  if (tab.parked) patch(id, { ref, parked: { ...tab.parked, savedDoc: doc } });
  else { useStore.getState().markSaved(doc); patch(id, { ref }); }
}

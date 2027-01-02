import { beforeEach, describe, expect, it } from 'vitest';
import { defaultDoc } from '../src/core/hero';
import { useStore } from '../src/core/store';
import { activate, activeTab, addFresh, addTab, docOf, dropTab, freeView, isDirty, isUntouched, markSaved, moveTab, stepTab, useTabs, type FileRef } from '../src/core/tabs';

const ref = (key: string): FileRef => ({ key, name: key, where: key });
const named = (name: string) => ({ ...defaultDoc(), name });
const rename = (name: string) => useStore.getState().apply((d) => ({ ...d, name }));
const names = () => useTabs.getState().tabs.map((t) => docOf(t).name);

describe('Mehrere Projekte', () => {
  beforeEach(() => { for (const t of [...useTabs.getState().tabs]) dropTab(t.id); useTabs.setState({ home: false }); });

  it('ein geöffnetes Projekt ersetzt nur ein unberührtes leeres', () => {
    addTab(named('A'), ref('a'));
    expect(names()).toEqual(['A']);
    addTab(named('B'), ref('b'));
    expect(names()).toEqual(['A', 'B']);
    addFresh();
    rename('Neu');
    addTab(named('C'), ref('c'));
    expect(names()).toEqual(['A', 'B', 'Neu', 'C']);
  });
  it('jedes Projekt behält Verlauf, Auswahl und Ansicht', () => {
    let view: unknown = 'vorne';
    Object.assign(freeView, { read: () => view, apply: (v: unknown) => { view = v; } });
    const a = addTab(named('A'), ref('a'));
    view = 'A-Blick';
    rename('A2');
    useStore.getState().select([useStore.getState().doc.roots[0]]);
    const b = addTab(named('B'), ref('b'));
    expect([view, useStore.getState().past.length, useStore.getState().selection.length]).toEqual([null, 0, 0]);
    rename('B2');
    useStore.getState().undo();
    activate(a);
    expect([view, useStore.getState().doc.name, useStore.getState().selection.length]).toEqual(['A-Blick', 'A2', 1]);
    useStore.getState().undo();
    expect(useStore.getState().doc.name).toBe('A');
    activate(b);
    useStore.getState().redo();
    expect(names()).toEqual(['A', 'B2']);
    Object.assign(freeView, { read: () => null, apply: () => {} });
  });
  it('schnelle Änderungen verschmelzen nicht über den Tabwechsel hinweg', () => {
    const a = addTab(named('A'), ref('a'));
    useStore.getState().apply((d) => ({ ...d, name: 'x' }), 'name');
    const b = addTab(named('B'), ref('b'));
    activate(a); activate(b); activate(a);
    useStore.getState().apply((d) => ({ ...d, name: 'y' }), 'name');
    expect(useStore.getState().past).toHaveLength(2);
  });
  it('weiß je Projekt, ob etwas ungespeichert ist, auch im Hintergrund', () => {
    const a = addTab(named('A'), ref('a'));
    rename('A2');
    const saved = useStore.getState().doc;
    rename('A3');
    addTab(named('B'), ref('b'));
    const tab = () => useTabs.getState().tabs.find((t) => t.id === a)!;
    expect([isDirty(tab()), isDirty(activeTab())]).toEqual([true, false]);
    markSaved(a, saved, ref('neu'));
    expect(isDirty(tab())).toBe(true);
    markSaved(a, docOf(tab()), ref('neu'));
    expect([isDirty(tab()), tab().ref!.key]).toEqual([false, 'neu']);
    addTab(named('Sicherung'), null, false);
    expect(isDirty(activeTab())).toBe(true);
  });
  it('schließen, weiterschalten, umsortieren; nach dem letzten kommt die Startseite', () => {
    const a = addTab(named('A'), ref('a')), b = addTab(named('B'), ref('b')), c = addTab(named('C'), ref('c'));
    stepTab(1);
    expect(useTabs.getState().active).toBe(a);
    stepTab(-1);
    expect(useTabs.getState().active).toBe(c);
    moveTab(c, a);
    expect(names()).toEqual(['C', 'A', 'B']);
    dropTab(c);
    expect(useStore.getState().doc.name).toBe('A');
    dropTab(b);
    expect([names(), useStore.getState().doc.name]).toEqual([['A'], 'A']);
    dropTab(a);
    expect([useTabs.getState().home, isUntouched(activeTab())]).toEqual([true, true]);
    addFresh();
    expect([useTabs.getState().home, useTabs.getState().tabs.length]).toEqual([false, 1]);
  });
});

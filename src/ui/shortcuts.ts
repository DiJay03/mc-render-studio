import { useEffect } from 'react';
import { isLocked } from '../core/doc';
import type { Vec3 } from '../core/nodes';
import { activeCell, useStore } from '../core/store';
import { stage } from '../render/stage';
import { useSettings } from '../core/settings';
import { actionFor, comboOf, isMove, type ActionId, type Move } from '../core/shortcuts';
import { stepTab, useTabs } from '../core/tabs';
import { copy, cut, paste } from './objectActions';
import { closeTab, newProject, openProject, saveProject } from './files';

export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && !['checkbox', 'color', 'range'].includes(t.type));

let clicked: EventTarget | null = null;
if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => { clicked = (e.target as Element | null)?.closest?.('button, input, summary') ?? null; }, true);
/** Gehört Leertaste oder Eingabe dem angewählten Knopf? Nur, wer ihn mit Tab erreicht hat, will ihn damit drücken; wer ihn angeklickt hat, ist schon weiter. */
export const ownsPress = (key: string, t: EventTarget | null) => /^(Enter| )$/.test(key) && t !== clicked && !!(t as Element | null)?.matches?.('button, input, summary');

/** Pfeiltasten schieben so, wie man gerade auf die Szene schaut, aber immer entlang einer Weltachse. */
function arrow(key: string, step: number): Vec3 | null {
  if (key === 'PageUp') return [0, step, 0];
  if (key === 'PageDown') return [0, -step, 0];
  const turns = ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'].indexOf(key);
  if (turns < 0) return null;
  const e = stage.current?.camera.matrixWorld.elements;
  const view = e ? Math.round(Math.atan2(-e[2], e[0]) / (Math.PI / 2)) : 0;
  const [x, z] = [[1, 0], [0, -1], [-1, 0], [0, 1]][(((turns + view) % 4) + 4) % 4];
  return [x * step, 0, z * step];
}

/** Was die Aktionen tun. Fliegen läuft in viewport/Fly.tsx, denn dort werden Tasten gehalten. */
const RUN: Record<Exclude<ActionId, Move>, (s: ReturnType<typeof useStore.getState>) => void> = {
  'tool.select': (s) => s.set({ tool: 'select' }), 'tool.translate': (s) => s.set({ tool: 'translate' }), 'tool.rotate': (s) => s.set({ tool: 'rotate' }), 'tool.scale': (s) => s.set({ tool: 'scale' }),
  space: (s) => s.set({ space: s.space === 'world' ? 'local' : 'world' }),
  build: (s) => { const id = s.selection[s.selection.length - 1]; if (s.doc.nodes[id]?.type === 'blocks' && !isLocked(s.doc, id)) s.set({ building: s.building ? null : id }); },
  undo: (s) => s.undo(), redo: (s) => s.redo(), copy: () => void copy(), cut: () => cut(), paste: () => paste(), duplicate: (s) => s.duplicateSelected(), group: (s) => s.groupSelected(), delete: (s) => s.removeSelected(),
  hide: ({ selection, doc, apply }) => {
    if (!selection.length) return;
    const visible = !selection.some((id) => doc.nodes[id].visible);
    apply((d) => ({ ...d, nodes: { ...d.nodes, ...Object.fromEntries(selection.map((id) => [id, { ...d.nodes[id], visible }])) } }));
  },
  rename: () => void window.dispatchEvent(new Event('rename')),
  all: (s) => s.select(Object.keys(s.doc.nodes)), focus: (s) => s.view('focus'), camera: (s) => s.set({ through: !s.through }), render: (s) => s.toggleProof(), preview: (s) => s.set({ showHelpers: !s.showHelpers }),
  front: (s) => s.view('front'), side: (s) => s.view('side'), top: (s) => s.view('top'),
  save: () => { (document.activeElement as HTMLElement | null)?.blur(); void saveProject(false); }, saveAs: () => { (document.activeElement as HTMLElement | null)?.blur(); void saveProject(true); },
  open: () => void openProject(), new: () => newProject(), close: () => closeTab(), export: (s) => s.set({ dialog: 'export' }), settings: (s) => s.set({ dialog: 'settings' }), help: (s) => s.set({ dialog: 'help' }),
};
/** Diese Aktionen gehen auch auf der Startseite. */
const ANYWHERE: ActionId[] = ['open', 'new', 'help', 'settings'];
/** Und diese, während man in ein Feld tippt, solange Strg oder eine F-Taste dabei ist. */
const WHILE_TYPING: ActionId[] = [...ANYWHERE, 'save', 'saveAs', 'close', 'export'];

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (stage.exporting) { if (e.key === 'Escape') stage.cancelled = true; if (e.ctrlKey || e.metaKey) e.preventDefault(); return; }
      // Der Browser hat eigene Befehle auf diesen Tasten.
      if (/^F([1-9]|10)$/.test(e.key) && e.key !== 'F5') e.preventDefault();
      const s = useStore.getState();
      if (document.querySelector('dialog[open]')) return;
      const { home } = useTabs.getState(), ctrl = e.ctrlKey || e.metaKey;
      const run = (fn: () => void) => { e.preventDefault(); fn(); };
      // Während einer Ziehbewegung würden Befehle in deren Undo-Schritt geraten.
      if (s.dragBase) { if (ctrl) e.preventDefault(); return; }
      if (ctrl && e.key === 'Tab') return run(() => stepTab(e.shiftKey ? -1 : 1));
      const id = actionFor(useSettings.getState().keys, comboOf(e));
      // Markierter Text, etwa eine Fehlermeldung, lässt sich weiter kopieren.
      if (id === 'copy' && String(window.getSelection())) return;
      if (id && !isMove(id)) {
        // Auf der Startseite gehören alle anderen Kürzel zu einem Projekt, das man nicht sieht.
        if (home && !ANYWHERE.includes(id)) return;
        if (isTyping(e.target) && !(WHILE_TYPING.includes(id) && (ctrl || /^F\d/.test(e.key)))) return;
        // Eine Taste mit Bedeutung auf einem angewählten Knopf gehört dem Knopf.
        if (ownsPress(e.key, e.target)) return;
        if (e.repeat && !['undo', 'redo'].includes(id)) return e.preventDefault();
        return run(() => RUN[id as Exclude<ActionId, Move>](s));
      }
      if (ctrl || e.altKey || home || isTyping(e.target)) return;
      if (e.key === 'Escape') return s.building ? s.set({ building: null }) : s.pickFocus ? s.set({ pickFocus: null }) : s.proof ? s.toggleProof() : activeCell(s) ? s.set({ cell: null }) : s.select([]);
      const step = arrow(e.key, s.snapStep);
      // Auf Schiebereglern gehören die Pfeiltasten dem Regler.
      if (step && s.selection.length && !(e.target instanceof HTMLInputElement)) return run(() => s.nudge(step));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

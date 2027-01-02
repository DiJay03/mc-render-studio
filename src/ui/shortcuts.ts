import { useEffect } from 'react';
import { isLocked } from '../core/doc';
import type { Vec3 } from '../core/nodes';
import { activeCell, useStore } from '../core/store';
import { stage } from '../render/stage';
import { stepTab, useTabs } from '../core/tabs';
import { closeTab, newProject, openProject, saveProject } from './files';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && !['checkbox', 'color', 'range'].includes(t.type));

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

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (stage.exporting) { if (e.key === 'Escape') stage.cancelled = true; if (e.ctrlKey || e.metaKey) e.preventDefault(); return; }
      if (e.key === 'F1') e.preventDefault();
      const s = useStore.getState();
      if (s.dialog === 'help' || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase(), { home } = useTabs.getState();
      const run = (fn: () => void) => { e.preventDefault(); fn(); };

      // Während einer Ziehbewegung würden Befehle in deren Undo-Schritt geraten.
      if (s.dragBase) { if (e.ctrlKey || e.metaKey) e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (key === 'tab') return run(() => stepTab(e.shiftKey ? -1 : 1));
        if (key === 'n') return run(newProject);
        if (key === 'o') return run(() => void openProject());
        // Auf der Startseite gehören alle anderen Kürzel zu einem Projekt, das man nicht sieht.
        if (home) return;
        if (key === 'w') return run(() => closeTab());
        if (key === 's') return run(() => { (document.activeElement as HTMLElement | null)?.blur(); void saveProject(e.shiftKey); });
        if (key === 'e') return run(() => s.set({ dialog: 'export' }));
        if (isTyping(e.target)) return;
        if (key === 'z') return run(e.shiftKey ? s.redo : s.undo);
        if (key === 'y') return run(s.redo);
        if (key === 'd') return run(s.duplicateSelected);
        if (key === 'g') return run(s.groupSelected);
        if (key === 'a') return run(() => s.select(Object.keys(s.doc.nodes)));
        return;
      }
      if (e.key === 'F1') return s.set({ dialog: 'help' });
      if (home) return;
      if (isTyping(e.target) || e.altKey) return;
      if (e.code === 'Numpad0') return run(() => s.set({ through: !s.through }));
      if (e.code === 'Numpad1') return run(() => s.view('front'));
      if (e.code === 'Numpad3') return run(() => s.view('side'));
      if (e.code === 'Numpad7') return run(() => s.view('top'));
      // Erst nach dem Ziffernblock: Ohne NumLock meldet er dieselben Tasten.
      const step = arrow(e.key, s.snapStep);
      // Auf Schiebereglern gehören die Pfeiltasten dem Regler.
      if (step && s.selection.length && !(e.target instanceof HTMLInputElement)) return run(() => s.nudge(step));
      switch (key) {
        case '?': return s.set({ dialog: 'help' });
        case 'b': {
          const id = s.selection[s.selection.length - 1];
          if (s.doc.nodes[id]?.type === 'blocks' && !isLocked(s.doc, id)) s.set({ building: s.building ? null : id });
          return;
        }
        case 'q': return s.set({ tool: 'select' });
        case 'g': return s.set({ tool: 'translate' });
        case 'r': return s.set({ tool: 'rotate' });
        case 's': return s.set({ tool: 'scale' });
        case 'l': return s.set({ space: s.space === 'world' ? 'local' : 'world' });
        case 'c': return s.set({ through: !s.through });
        case 'v': return s.set({ showHelpers: !s.showHelpers });
        case 'f': return s.view('focus');
        case 'delete': case 'backspace': case 'x': return run(s.removeSelected);
        case 'escape': return s.building ? s.set({ building: null }) : s.pickFocus ? s.set({ pickFocus: null }) : activeCell(s) ? s.set({ cell: null }) : s.select([]);
        case 'd': if (e.shiftKey) s.duplicateSelected(); return;
        case 'h': {
          const { selection } = s;
          if (!selection.length) return;
          const visible = !selection.some((id) => s.doc.nodes[id].visible);
          return s.apply((d) => ({ ...d, nodes: { ...d.nodes, ...Object.fromEntries(selection.map((id) => [id, { ...d.nodes[id], visible }])) } }));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}


import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3, type PerspectiveCamera } from 'three';
import { cameraPose, forwardOf, orbitPose, setCameraPose } from '../core/camera';
import { isLocked } from '../core/doc';
import { flight } from '../core/fly';
import { useSettings } from '../core/settings';
import { keyName, moveFor, type Move } from '../core/shortcuts';
import { useStore } from '../core/store';
import { useTabs } from '../core/tabs';
import { stage } from '../render/stage';
import { isTyping, ownsPress } from '../ui/shortcuts';
import { gizmo, looking } from './shared';

interface Controls { target: Vector3; enabled: boolean; update: () => void }
/** So lange muss Umschalt allein gehalten werden, damit ein Klick mit Umschalt nicht die Ansicht senkt. */
const SHIFT_WAIT = 180;

/** Fliegen mit gehaltenen Tasten. `id` = Kamera, durch die gerade geschaut wird; dann bewegt sich diese Kamera. */
export function Fly({ id }: { id: string | null }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera, canvas = useThree((s) => s.gl.domElement), get = useThree((s) => s.get), invalidate = useThree((s) => s.invalidate);
  const held = useRef(new Map<string, { move: Move; since: number }>()), last = useRef(0), mouse = useRef<{ x: number; y: number; button: number } | null>(null), muted = useRef(false);

  useEffect(() => {
    const keys = held.current;
    const stopLooking = () => { looking.on = false; const c = get().controls as unknown as Controls | null; if (c) c.enabled = true; };
    const clear = () => { keys.clear(); last.current = 0; mouse.current = null; stopLooking(); };
    /** Fliegt man und zieht dabei, schaut man sich um, statt um das Ziel zu kreisen. */
    const look = () => {
      if (!mouse.current || looking.on || gizmo.hovered || !active().some((m) => m.move !== 'fly.down' || !/^Shift/.test(m.key))) return;
      looking.on = true;
      const c = get().controls as unknown as Controls | null;
      if (c) c.enabled = false;
    };
    const active = () => [...keys].map(([key, v]) => ({ key, ...v }));
    const down = (e: KeyboardEvent) => {
      const { fly, keys: map } = useSettings.getState();
      if (fly === 'off' || stage.exporting) return;
      // Strg und Alt gehören zu Befehlen: Strg+S speichert und fliegt nicht.
      if (e.ctrlKey || e.metaKey || e.altKey) return clear();
      const move = moveFor(map, keyName(e));
      if (!move || isTyping(e.target) || useTabs.getState().home || document.querySelector('dialog[open]') || gizmo.controls?.dragging) return;
      if (fly === 'mouse' && mouse.current?.button !== 2) return;
      if (ownsPress(e.key, e.target)) return;
      if (e.key !== 'Shift') e.preventDefault();
      if (!keys.has(e.code)) { if (!keys.size) muted.current = false; keys.set(e.code, { move, since: performance.now() }); look(); }
      invalidate();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Meta' || e.key === 'Control') return clear();
      const had = keys.delete(e.code);
      // Sonst drückt die Leertaste beim Loslassen den zuletzt angeklickten Knopf.
      if (had && e.key === ' ') e.preventDefault();
      if (!keys.size) last.current = 0;
    };
    const press = (e: PointerEvent) => {
      if (e.target !== canvas) return;
      mouse.current = { x: e.clientX, y: e.clientY, button: e.button };
      // Umschalt+Klick erweitert die Auswahl oder entfernt einen Block.
      if (keys.size && [...keys.keys()].every((k) => /^Shift/.test(k))) muted.current = true;
      look();
    };
    const drag = (e: PointerEvent) => {
      const from = mouse.current;
      if (!from || !looking.on) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y, k = (useSettings.getState().look / 100) * 0.0028;
      mouse.current = { ...from, x: e.clientX, y: e.clientY };
      if (!dx && !dy) return;
      const { doc, apply } = useStore.getState();
      if (id) { if (doc.nodes[id] && !isLocked(doc, id)) apply((d) => setCameraPose(d, id, orbitPose(cameraPose(d, id), 0, -dx * k, -dy * k)), `${id}.fly`); return; }
      const c = get().controls as unknown as Controls | null, pose = orbitPose(camera, 0, -dx * k, -dy * k);
      if (!c) return;
      const far = camera.position.distanceTo(c.target);
      c.target.copy(camera.position).addScaledVector(forwardOf(pose.quaternion), far);
      c.update(); invalidate();
    };
    const release = () => {
      mouse.current = null;
      if (looking.on) stopLooking();
      if (useSettings.getState().fly === 'mouse') { keys.clear(); last.current = 0; }
    };
    const menu = (e: Event) => e.preventDefault();
    canvas.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointermove', drag, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      clear();
      canvas.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointermove', drag, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, [camera, canvas, get, invalidate, id]);

  useFrame(() => {
    const keys = held.current, now = performance.now();
    if (!keys.size) return;
    if (document.querySelector('dialog[open]') || stage.exporting || gizmo.controls?.dragging) { keys.clear(); last.current = 0; return; }
    invalidate();
    const alone = [...keys.keys()].every((k) => /^Shift/.test(k));
    if (alone && (muted.current || [...keys.values()].some((v) => now - v.since < SHIFT_WAIT))) { last.current = 0; return; }
    // Die Ansicht ruht sonst; das erste Bild danach zählt deshalb wie ein gewöhnliches.
    const seconds = last.current ? Math.min(0.1, (now - last.current) / 1000) : 1 / 60, { speed, dive } = useSettings.getState();
    last.current = now;
    const moves = new Set([...keys.values()].map((v) => v.move)), { doc, apply } = useStore.getState();
    if (id) {
      if (!doc.nodes[id] || isLocked(doc, id)) return;
      const pose = cameraPose(doc, id), by = flight(moves, pose.quaternion, speed, seconds, dive);
      if (by.lengthSq()) apply((d) => setCameraPose(d, id, { quaternion: pose.quaternion, position: pose.position.clone().add(by) }), `${id}.fly`);
      return;
    }
    const c = get().controls as unknown as Controls | null, by = flight(moves, camera.quaternion, speed, seconds, dive);
    if (!c || !by.lengthSq()) return;
    camera.position.add(by); c.target.add(by); c.update();
  }, -2);
  return null;
}

import { Matrix4, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { subjectCenter } from '../core/camera';
import type { Doc } from '../core/doc';
import { Pipeline, type SampleOptions } from './Pipeline';
import { content } from './stage';

const SAMPLES = 32;
/** Unscharfe Bereiche brauchen mehr Teilbilder, sonst sieht man einzelne Kopien. */
const LENS_SAMPLES = 128;
/** So lange nach der letzten Änderung gilt das Bild noch als bewegt. */
const REST_MS = 160;

/** Verkleinert das Bild, solange eine Bewegung ruckelt, und vergrößert es wieder, sobald Luft ist. */
export class Pace {
  scale = 1;
  private mean = 0;
  private count = 0;
  /** `ms` = Abstand zum vorigen Bild derselben Bewegung. */
  add(ms: number) {
    this.mean = this.count ? this.mean * 0.7 + ms * 0.3 : ms;
    if (++this.count < 4) return;
    const next = this.mean > 34 ? this.scale * Math.max(0.6, Math.sqrt(25 / this.mean)) : this.mean < 20 ? this.scale * 1.15 : this.scale;
    const scale = Math.min(1, Math.max(0.35, next));
    if (scale === this.scale) return;
    this.scale = scale;
    this.count = 0;
  }
}

/** Ein Bild, das sich verfeinert, solange sich nichts ändert, und in Bewegung flüssig bleibt. */
export class LiveImage {
  /** Muss noch weitergerechnet werden? */
  busy = true;
  /** Wie weit das Bild verfeinert ist, 0 bis 1 */
  progress = 0;
  /** Hat sich in diesem Schritt etwas geändert? */
  moving = false;
  private readonly full: Pipeline;
  private readonly draft: Pipeline;
  private readonly pace = new Pace();
  private shown: Pipeline;
  private settling = 0;
  private stale = false;
  private streak = 0;
  private changedAt = -1e9;
  private lastAt = 0;
  private key: unknown[] = [];
  /** Bilder seit der letzten Änderung am Inhalt. React trägt sie mit kurzer Verzögerung in die Szene ein. */
  private sceneAge = 0;
  private readonly view = new Matrix4();

  constructor(gl: WebGLRenderer, private readonly samples = SAMPLES) {
    this.full = this.shown = new Pipeline(gl);
    this.draft = new Pipeline(gl);
  }
  get pipeline() { return this.shown; }

  step(scene: Scene, camera: PerspectiveCamera, doc: Doc, w: number, h: number, options: SampleOptions) {
    camera.updateMatrixWorld();
    const now = performance.now(), ms = now - this.lastAt;
    this.lastAt = now;
    const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const key = [doc, content.version, w, h, options.lens?.radius, options.lens?.focus];
    const changed = !view.equals(this.view) || key.some((k, i) => k !== this.key[i]);
    this.sceneAge = key[0] === this.key[0] && key[1] === this.key[1] ? this.sceneAge + 1 : 0;
    options = { ...options, sameScene: this.sceneAge > 3, subject: subjectCenter(doc) };
    if (changed) {
      this.view.copy(view);
      this.key = key;
      this.settling = 3;
      this.changedAt = now;
      this.streak++;
    }
    this.moving = this.streak > 1 && (changed || now - this.changedAt < REST_MS);
    if (!this.moving && !changed) this.streak = 0;
    if (this.moving && this.streak > 2) this.pace.add(ms);

    if (this.moving && this.pace.scale < 1) {
      const s = this.pace.scale;
      this.draft.reset(scene, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
      this.draft.addSample(scene, camera, doc.look, { ...options, frameHeight: options.frameHeight * s });
      this.shown = this.draft;
      this.stale = this.busy = true;
      this.progress = 0;
      return;
    }
    // React übernimmt Änderungen erst kurz danach in die Szene; so lange nichts Veraltetes mitteln.
    if (this.settling > 0 || this.stale) { this.settling = Math.max(0, this.settling - 1); this.stale = false; this.full.reset(scene, w, h); }
    const wanted = options.lens ? LENS_SAMPLES : this.samples;
    if (this.full.samples < wanted) this.full.addSample(scene, camera, doc.look, options);
    this.shown = this.full;
    this.busy = this.moving || this.settling > 0 || this.full.samples < wanted;
    this.progress = this.moving ? 0 : this.full.samples / wanted;
  }
  dispose() { this.full.dispose(); this.draft.dispose(); }
}

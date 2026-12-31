import { HalfFloatType, LinearFilter, Vector2, WebGLRenderTarget, type ShaderMaterial, type Texture } from 'three';
import { BLOOM_DOWN, BLOOM_UP } from './shaders';
import { pass } from './pass';

const LEVELS = 7;
type Draw = (material: ShaderMaterial, target: WebGLRenderTarget) => void;

/** Weicher Lichtschein: Das Bild wird stufenweise verkleinert und wieder vergrößert zusammengemischt. */
export class Bloom {
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private readonly shrink = pass(BLOOM_DOWN, { tMap: null, uTexel: new Vector2() });
  private readonly grow = pass(BLOOM_UP, { tMap: null, tSmall: null, uTexel: new Vector2(), uRadius: 0 });

  /** `source` zeichnet die hellen Bereiche in die größte Stufe. */
  render(width: number, height: number, radius: number, source: (target: WebGLRenderTarget) => void, draw: Draw): Texture {
    if (this.down[0]?.width !== width || this.down[0].height !== height) this.resize(width, height);
    source(this.down[0]);
    for (let i = 1; i < LEVELS; i++) {
      const from = this.down[i - 1];
      this.shrink.uniforms.tMap.value = from.texture;
      this.shrink.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      draw(this.shrink, this.down[i]);
    }
    let small = this.down[LEVELS - 1];
    for (let i = LEVELS - 2; i >= 0; i--) {
      const u = this.grow.uniforms;
      u.tMap.value = this.down[i].texture;
      u.tSmall.value = small.texture;
      u.uTexel.value.set(1 / small.width, 1 / small.height);
      u.uRadius.value = 0.3 + 0.65 * radius;
      draw(this.grow, this.up[i]);
      small = this.up[i];
    }
    return small.texture;
  }

  private resize(width: number, height: number) {
    this.disposeTargets();
    const make = (i: number) => new WebGLRenderTarget(Math.max(1, Math.round(width / 2 ** i)), Math.max(1, Math.round(height / 2 ** i)), { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.down = Array.from({ length: LEVELS }, (_, i) => make(i));
    this.up = Array.from({ length: LEVELS - 1 }, (_, i) => make(i));
  }
  private disposeTargets() { for (const t of [...this.down, ...this.up]) t.dispose(); }
  dispose() { this.disposeTargets(); this.shrink.dispose(); this.grow.dispose(); }
}

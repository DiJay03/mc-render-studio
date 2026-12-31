import { NoBlending, ShaderMaterial, type IUniform } from 'three';
import { FULLSCREEN } from './shaders';

/** Material für einen Durchgang über das ganze Bild. */
export function pass(fragmentShader: string, values: Record<string, unknown>, more: Record<string, IUniform> = {}): ShaderMaterial {
  const uniforms: Record<string, IUniform> = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]));
  return new ShaderMaterial({ vertexShader: FULLSCREEN, fragmentShader, uniforms: { ...uniforms, ...more }, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });
}

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Vector2, type PerspectiveCamera } from 'three';
import { lensOf, makeCamera, renderCameraId } from '../core/camera';
import { useStore } from '../core/store';
import { framePart, INSET_MARGIN, insetSize, proofBox } from '../viewport/frame';
import { cameraWindowSize, showInCameraWindow } from '../ui/cameraWindow';
import { backdropView } from './backdrop';
import { CONTENT } from './layers';
import { viewCamera } from './exportImage';
import { LiveImage } from './LiveImage';
import { contentChanged, stage } from './stage';

const THUMB = [288, 180] as const;
/** Teilbilder der Render-Vorschau, so viele wie beim Export in der üblichen Qualität */
const PROOF_SAMPLES = 64;
const SURROUND = new Color('#14161a');
/** Mittlerer Ausschnitt als kleines JPEG. WebGL liefert die Zeilen von unten nach oben. */
function shrink(px: Uint8Array, w: number, h: number): string {
  const full = Object.assign(document.createElement('canvas'), { width: w, height: h }), small = Object.assign(document.createElement('canvas'), { width: THUMB[0], height: THUMB[1] });
  full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0);
  const ctx = small.getContext('2d')!, s = Math.min(w / THUMB[0], h / THUMB[1]), [cw, ch] = [THUMB[0] * s, THUMB[1] * s];
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(1, -1);
  ctx.drawImage(full, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, -THUMB[1], THUMB[0], THUMB[1]);
  return small.toDataURL('image/jpeg', 0.82);
}

/** Ersetzt das Rendern von React Three Fiber: Inhalt über die Pipeline, danach die Editor-Hilfen und das kleine Kamerabild.
 *  Gezeichnet wird nur, wenn sich etwas geändert hat oder das Bild noch feiner wird. */
export function RenderLoop() {
  const { gl, scene, camera, raycaster, invalidate } = useThree();
  const main = useMemo(() => new LiveImage(gl), [gl]);
  const inset = useMemo(() => new LiveImage(gl), [gl]);
  const extern = useMemo(() => new LiveImage(gl), [gl]);
  const proofed = useMemo(() => new LiveImage(gl, PROOF_SAMPLES), [gl]);
  const frame = useRef(0), reading = useRef(false), shownSamples = useRef(-1);

  useEffect(() => () => { main.dispose(); inset.dispose(); extern.dispose(); proofed.dispose(); }, [main, inset, extern, proofed]);
  useEffect(() => useStore.subscribe(() => invalidate()), [invalidate]);
  useEffect(() => {
    const canvas = gl.domElement, { set } = useStore.getState();
    const lost = () => set({ gpuLost: true });
    const restored = () => { set({ gpuLost: false }); contentChanged(); };
    const shown = () => { if (!document.hidden) invalidate(); };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    document.addEventListener('visibilitychange', shown);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [gl, invalidate]);
  useEffect(() => {
    raycaster.layers.enable(CONTENT);
    stage.current = { gl, scene, camera: camera as PerspectiveCamera };
    stage.thumbnail = async () => {
      const { doc, proof } = useStore.getState(), from = (proof ? proofed : main).pipeline, { width: w, height: h } = from.size;
      if (!from.samples || stage.exporting || w < 2 || h < 2) return null;
      const px = await from.readLater(doc.look, backdropView(doc, w / h));
      return shrink(px, w, h);
    };
    return () => { stage.current = null; stage.thumbnail = async () => null; };
  }, [gl, scene, camera, raycaster, main, proofed]);

  useFrame(({ size }) => {
    if (stage.exporting) return;
    const cam = camera as PerspectiveCamera;
    const { doc, proof, showHelpers, through, showInset, insetScale, cameraWindow } = useStore.getState();
    const { x: w, y: h } = gl.getDrawingBufferSize(new Vector2());
    if (!w || !h) return;
    const { look, output } = doc, aspect = output.width / output.height;
    const render = renderCameraId(doc);
    const part = through && render ? framePart(cam.aspect, aspect) : 1;
    if (proof) {
      // Gleicher Weg wie beim Export: eigener Bildausschnitt, damit auch Vignette, Verlauf und Unschärfe stimmen.
      const box = proofBox(w, h, through && render ? part : Math.min(1, cam.aspect / aspect), output), ratio = gl.getPixelRatio();
      proofed.step(scene, through && render ? makeCamera(doc, render) : viewCamera(cam, aspect), doc, box.width, box.height, { frameHeight: box.height, lens: through && render ? lensOf(doc, render) : null });
      const color = gl.getClearColor(new Color()), alpha = gl.getClearAlpha();
      gl.setRenderTarget(null);
      gl.setClearColor(SURROUND, 1);
      gl.clear();
      gl.setClearColor(color, alpha);
      const at = [box.x / ratio, box.y / ratio, box.width / ratio, box.height / ratio] as const;
      gl.setViewport(...at);
      gl.setScissor(...at);
      gl.setScissorTest(true);
      proofed.pipeline.present(look, backdropView(doc, aspect));
      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.width, size.height);
      stage.onProof(proofed.progress);
      if (proofed.busy) invalidate();
    } else {
      main.step(scene, cam, doc, w, h, { frameHeight: h * part, lens: through && render ? lensOf(doc, render) : null });
      // In der Kamera-Ansicht gehört der Hintergrund zum Bildrahmen, sonst zur ganzen Fläche.
      const fw = through && render ? (part * aspect) / cam.aspect : 1;
      main.pipeline.present(look, backdropView(doc, through && render ? aspect : cam.aspect, [(1 - 1 / fw) / 2, (1 - 1 / part) / 2, 1 / fw, 1 / part]));
      if (showHelpers) {
        const auto = gl.autoClear, shadows = gl.shadowMap.autoUpdate;
        gl.autoClear = gl.shadowMap.autoUpdate = false;
        gl.render(scene, cam);
        gl.autoClear = auto;
        gl.shadowMap.autoUpdate = shadows;
      }
      if (main.busy) invalidate();
    }
    const outside = cameraWindow && render ? cameraWindowSize(aspect) : null;
    if (outside && render) {
      // Bewegt sich etwas, reicht dem zweiten Fenster jedes zweite Bild; die Ansicht mit der Maus geht vor.
      if (!reading.current && (!(proof ? proofed : main).moving || frame.current++ % 2 === 0)) {
        extern.step(scene, makeCamera(doc, render), doc, ...outside, { frameHeight: outside[1], lens: lensOf(doc, render) });
        const { samples } = extern.pipeline;
        // Beim Verfeinern lohnt nicht jeder Zwischenschritt.
        if (extern.moving || samples < 4 || samples % 4 === 0 || !extern.busy) {
          if (samples !== shownSamples.current || extern.busy) {
            reading.current = true;
            shownSamples.current = samples;
            const [w, h] = [extern.pipeline.size.width, extern.pipeline.size.height];
            extern.pipeline.readLater(look, backdropView(doc, aspect)).then((px) => showInCameraWindow(px, w, h), () => {}).finally(() => { reading.current = false; invalidate(); });
          }
        }
      }
      if (extern.busy) invalidate();
      return;
    }
    if (proof || !showInset || through || !render) return;
    const box = insetSize(output, insetScale), ratio = gl.getPixelRatio();
    // Während einer Bewegung reicht dem kleinen Bild jede vierte Aktualisierung.
    if (!inset.pipeline.samples || !main.moving || frame.current++ % 4 === 0) {
      const ih = Math.round(box.height * ratio);
      inset.step(scene, makeCamera(doc, render), doc, Math.round(box.width * ratio), ih, { frameHeight: ih, lens: lensOf(doc, render) });
    }
    if (inset.busy) invalidate();
    const at = [size.width - box.width - INSET_MARGIN, INSET_MARGIN, box.width, box.height] as const;
    gl.setViewport(...at);
    gl.setScissor(...at);
    gl.setScissorTest(true);
    inset.pipeline.present(look, backdropView(doc, aspect));
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.width, size.height);
  }, 1);
  return null;
}

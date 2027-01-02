import type { PerspectiveCamera, Texture } from 'three';
import { lensOf, subjectCenter, makeCamera, renderCameraId, scaleFov } from '../core/camera';
import { lineReach } from '../core/lines';
import { useStore } from '../core/store';
import { backdropReady, backdropView } from './backdrop';
import { AO_REACH, BLOOM_HEIGHT, hasHalo, Pipeline, type Halo } from './Pipeline';
import { contentChanged, stage } from './stage';

export interface ExportOptions {
  source: 'camera' | 'view';
  samples: number;
  transparent: boolean;
  /** Kantenlänge der Kacheln. Große Bilder entstehen stückweise, damit der Grafikspeicher reicht. */
  tile?: number;
}
/** Mehr Pixel verkraften Browser beim Speichern nicht zuverlässig. */
const MAX_PIXELS = 100e6;

/** Rendert das Bild im Format des Projekts. Ergibt null, wenn der Export abgebrochen wurde. */
export async function renderImage({ source, samples, transparent, tile = 2048 }: ExportOptions, onProgress: (f: number) => void): Promise<Blob | null> {
  if (!stage.current) throw new Error('Die 3D-Ansicht ist noch nicht bereit.');
  const { gl, scene } = stage.current;
  const { doc } = useStore.getState();
  const { width, height } = doc.output;
  if (width * height > MAX_PIXELS) throw new Error(`${width} × ${height} ist zu groß. Möglich sind höchstens 100 Megapixel.`);

  await backdropReady(doc);
  const id = source === 'camera' ? renderCameraId(doc) : null;
  const camera = id ? makeCamera(doc, id) : viewCamera(stage.current.camera, width / height);
  const lens = id ? lensOf(doc, id) : null;
  const passes = lens ? samples * 4 : samples;

  const lines = lineReach(doc.look, doc.nodes);
  // Kacheln überlappen sich so weit, wie Konturen, Lichtkanten und Kontaktschatten reichen, damit an den Nähten nichts abreißt.
  const margin = Math.ceil((Math.max(lines.width, ...Object.values(doc.nodes).map((n) => (n.type === 'rim' ? (n.props.edgeWidth as number) : 0))) * height) / 1080) + 2;
  const overlap = Math.max(margin, doc.look.ao > 0 || lines.sunEdges ? Math.ceil(AO_REACH * height) : 0);
  const step = Math.min(tile, gl.capabilities.maxTextureSize - 2 * overlap);
  const tiles: { x: number; y: number; w: number; h: number }[] = [];
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) tiles.push({ x, y, w: Math.min(step, width - x), h: Math.min(step, height - y) });

  const image = new ImageData(width, height);
  const pipeline = new Pipeline(gl);
  // Während des Exports darf sich die Szene nicht ändern, sonst mischen sich zwei Zustände im Bild.
  const root = document.getElementById('root')!;
  stage.exporting = root.inert = true;
  stage.cancelled = false;
  let overview: Pipeline | null = null;
  try {
    // Lichtschein reicht über Kacheln hinweg. Er entsteht deshalb vorab aus einem kleinen Bild des Ganzen.
    let glow: Texture | null = null, halo: Halo | null = null;
    if (doc.look.bloom > 0 || hasHalo(scene)) {
      overview = new Pipeline(gl);
      const h = Math.min(height, BLOOM_HEIGHT), w = Math.max(1, Math.round((h * width) / height));
      overview.reset(scene, w, h);
      for (let i = 0; i < Math.min(passes, lens ? 128 : 48); i++) {
        overview.addSample(scene, camera, doc.look, { frameHeight: h, lens, cutout: transparent, subject: subjectCenter(doc) });
        if (i % 4 === 3) await gpuDone(gl.getContext() as WebGL2RenderingContext);
        if (stage.cancelled) return null;
      }
      if (doc.look.bloom > 0) glow = overview.renderBloom(doc.look, backdropView(doc, width / height), transparent);
      halo = overview.renderHalo(doc.look);
    }
    for (const [n, t] of tiles.entries()) {
      const x0 = Math.max(0, t.x - overlap), y0 = Math.max(0, t.y - overlap);
      const w = Math.min(width, t.x + t.w + overlap) - x0, h = Math.min(height, t.y + t.h + overlap) - y0;
      camera.setViewOffset(width, height, x0, y0, w, h);
      pipeline.reset(scene, w, h);
      for (let i = 0; i < passes; i++) {
        pipeline.addSample(scene, camera, doc.look, { frameHeight: height, lens, offset: [x0, height - y0 - h], cutout: transparent, subject: subjectCenter(doc) });
        onProgress((n + (i + 1) / passes) / tiles.length);
        // Ohne Warten staut sich die Arbeit in der Grafikkarte, und Fortschritt wie Abbruch hinken hinterher.
        if (i % 4 === 3 || i === passes - 1) await gpuDone(gl.getContext() as WebGL2RenderingContext);
        if (gl.getContext().isContextLost()) throw new Error('Der Grafikspeicher reicht für diese Größe nicht aus. Bitte eine kleinere Auflösung wählen.');
        if (stage.cancelled) return null;
      }
      const frame: [number, number, number, number] = [x0 / width, 1 - (y0 + h) / height, w / width, h / height];
      const px = pipeline.readPixels(doc.look, backdropView(doc, width / height, frame), transparent, overview ? { texture: glow, halo, frame } : undefined);
      // WebGL liefert die Zeilen von unten nach oben.
      for (let y = 0; y < t.h; y++) {
        const from = ((h - 1 - (t.y - y0 + y)) * w + t.x - x0) * 4;
        image.data.set(px.subarray(from, from + t.w * 4), ((t.y + y) * width + t.x) * 4);
      }
    }
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d')!.putImageData(image, 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    stage.exporting = root.inert = false;
    contentChanged();
    pipeline.dispose();
    overview?.dispose();
  }
}

async function gpuDone(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  do await new Promise((r) => setTimeout(r));
  while (fence && !gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);
  gl.deleteSync(fence);
}

/** Größter Ausschnitt der freien Ansicht im gewünschten Seitenverhältnis. */
export function viewCamera(view: PerspectiveCamera, aspect: number): PerspectiveCamera {
  const camera = view.clone();
  camera.fov = scaleFov(view.fov, Math.min(1, view.aspect / aspect));
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  return camera;
}

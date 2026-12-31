import { contentChanged } from '../render/stage';
import { useStore } from '../core/store';

/** Das Kamerabild in einem eigenen Fenster, zum Beispiel auf dem zweiten Bildschirm. */
let view: { win: Window; ctx: CanvasRenderingContext2D } | null = null;
const LONGEST = 2560;

export function toggleCameraWindow() {
  if (view) return view.win.close();
  const win = window.open('about:blank', 'mcrs-kamera', 'popup,width=960,height=600');
  if (!win) return alert('Das Fenster wurde blockiert. Bitte Pop-ups für dieses Programm erlauben.');
  const doc = win.document, canvas = doc.createElement('canvas'), hint = doc.createElement('p');
  doc.title = 'Kamera – MC Render Studio';
  Object.assign(doc.documentElement.style, { height: '100%', background: '#17191d' });
  Object.assign(doc.body.style, { margin: '0', height: '100%', display: 'grid', placeItems: 'center', overflow: 'hidden', background: '#17191d', color: '#cacad4', font: '13px "Segoe UI", system-ui, sans-serif' });
  Object.assign(canvas.style, { gridArea: '1/1', maxWidth: '100vw', maxHeight: '100vh', width: '100vw', height: '100vh', objectFit: 'contain' });
  Object.assign(hint.style, { gridArea: '1/1', zIndex: '1', alignSelf: 'end', margin: '0 0 14px', padding: '5px 12px', borderRadius: '4px', background: '#21252bdd', transition: 'opacity .4s', pointerEvents: 'none' });
  hint.textContent = 'Doppelklick oder F11: Vollbild';
  doc.body.replaceChildren(canvas, hint);
  setTimeout(() => { hint.style.opacity = '0'; }, 4000);
  const full = () => void (doc.fullscreenElement ? doc.exitFullscreen() : canvas.requestFullscreen()).catch(() => {});
  canvas.addEventListener('dblclick', full);
  win.addEventListener('keydown', (e) => { if (e.key === 'F11') { e.preventDefault(); full(); } });
  win.addEventListener('resize', contentChanged);
  view = { win, ctx: canvas.getContext('2d')! };
  useStore.getState().set({ cameraWindow: true });
  contentChanged();
  // Ein geschlossenes Fenster meldet sich nicht zuverlässig, deshalb wird nachgesehen.
  const timer = window.setInterval(() => {
    if (!win.closed) return;
    clearInterval(timer);
    view = null;
    useStore.getState().set({ cameraWindow: false });
    contentChanged();
  }, 300);
}
window.addEventListener('pagehide', () => view?.win.close());

/** Größe, in der das Bild gerechnet werden soll; null ohne Fenster. */
export function cameraWindowSize(aspect: number): [number, number] | null {
  if (!view || view.win.closed) return null;
  const ratio = view.win.devicePixelRatio || 1, w = view.win.innerWidth * ratio, h = view.win.innerHeight * ratio;
  if (!w || !h) return null;
  const s = Math.min(1, LONGEST / Math.max(w, h)), width = Math.min(w, h * aspect) * s;
  return [Math.max(16, Math.round(width)), Math.max(16, Math.round(width / aspect))];
}
/** `pixels`: Zeilen von unten nach oben, wie WebGL sie liefert. */
export function showInCameraWindow(pixels: Uint8Array, width: number, height: number) {
  if (!view || view.win.closed) return;
  const image = new ImageData(width, height), row = width * 4, { canvas } = view.ctx;
  for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  view.ctx.putImageData(image, 0, 0);
}

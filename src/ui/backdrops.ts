import { analyzeSky, domeLight } from '../core/sky';
import { setCameraPose, cameraPose, makeCamera, renderCameraId } from '../core/camera';
import { domeAngles, domeDirection, type World } from '../core/world';
import { updateNode, type Doc } from '../core/doc';
import { newId } from '../core/nodes';
import { useStore } from '../core/store';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { loadBackdrop } from '../render/backdrop';

type Slot = 'image' | 'sky';
const MAX_BYTES = 60e6;

/** Der Dateityp folgt aus dem Inhalt, nicht aus der Endung. */
function mimeOf(b: Uint8Array): string | null {
  const s = String.fromCharCode(...b.slice(0, 12));
  if (s.startsWith('\x89PNG')) return 'image/png';
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (s.startsWith('RIFF') && s.slice(8) === 'WEBP') return 'image/webp';
  if (s.startsWith('#?')) return 'image/vnd.radiance';
  return null;
}

/** Ohne `slot` entscheidet das Bild: HDR und Bilder im Format 2:1 werden ein Himmel. */
export async function importBackdrop(file: File, slot?: Slot) {
  try {
    if (file.size > MAX_BYTES) throw new Error('Die Datei ist größer als 60 MB. Bitte eine kleinere Auflösung verwenden, 4K reicht meist aus.');
    const mime = mimeOf(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
    if (!mime) throw new Error('Unterstützt werden PNG, JPG, WebP und HDR (.hdr).');
    const raw = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    const data = `data:${mime};base64,${raw.slice(raw.indexOf(',') + 1)}`;
    const { width, height, hdr } = await loadBackdrop(data);
    const panorama = Math.abs(width / height - 2) < 0.05;
    const target: Slot = hdr ? 'sky' : slot ?? (panorama ? 'sky' : 'image');
    useStore.getState().apply((d) => {
      const id = Object.keys(d.assets).find((a) => d.assets[a].data === data) ?? newId();
      return {
        ...d, assets: { ...d.assets, [id]: { name: file.name.replace(/\.\w+$/, ''), data, kind: 'backdrop' } },
        world: { ...d.world, backdrop: target, [target]: id },
      };
    });
    if (target === 'sky' && !panorama) alert(`„${file.name}“ ist ${width} × ${height} Pixel groß. Ein 360°-Panorama hat das Format 2:1, dieses Bild wird deshalb verzerrt.`);
  } catch (e) {
    alert(`„${file.name}“ konnte nicht als Hintergrund geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Rückt Sonne oder Mond in den oberen Teil des Kamerabilds. */
export function bringIntoView(body: 'sun' | 'moon') {
  const { doc, setWorld } = useStore.getState();
  setWorld(intoView(doc, body));
}
function intoView(doc: Doc, body: 'sun' | 'moon'): Partial<World> {
  const id = renderCameraId(doc);
  if (!id) return {};
  const camera = makeCamera(doc, id);
  camera.updateMatrixWorld();
  const { turn, height } = domeAngles(new Vector3(body === 'sun' ? 0.55 : -0.55, 0.6, 0.5).unproject(camera).sub(camera.position).normalize().toArray());
  const up = Math.max(-20, height);
  return body === 'sun' ? { sunTurn: turn, sunHeight: up } : { moonTurn: turn, moonHeight: up };
}
/** Himmel-Vorlage; Sonne und Mond kommen ins Bild, wenn die Kamera sie sonst nicht sähe. */
export function applyDome(value: Partial<World>) {
  const { doc, setWorld } = useStore.getState(), id = renderCameraId(doc), camera = id ? makeCamera(doc, id) : null;
  camera?.updateMatrixWorld();
  const hidden = (turn: number, height: number) => {
    const to = new Vector3(...domeDirection(turn, height)), ahead = camera && to.dot(camera.getWorldDirection(new Vector3())) > 0;
    const at = camera && to.add(camera.position).project(camera);
    return !ahead || Math.abs(at!.x) > 0.9 || Math.abs(at!.y) > 0.9;
  };
  setWorld({
    ...value,
    ...(value.sunSize && hidden(value.sunTurn!, value.sunHeight!) && intoView(doc, 'sun')), ...(value.moonSize && hidden(value.moonTurn!, value.moonHeight!) && intoView(doc, 'moon')),
  });
}

/** Übernimmt Farben und Sonnenrichtung aus dem Himmel. */
export async function matchLightToSky() {
  const { doc, apply } = useStore.getState();
  const asset = doc.assets[doc.world.sky], drawn = doc.world.backdrop === 'dome';
  if (!asset && !drawn) return;
  const pixels = drawn ? null : (await loadBackdrop(asset.data)).pixels();
  apply((d) => {
    const light = pixels ? analyzeSky(pixels, d.world.skyRotation) : domeLight(d.world);
    const sun = Object.values(d.nodes).find((n) => n.type === 'sun');
    let next = { ...d, world: { ...d.world, skyColor: light.skyColor, groundColor: light.groundColor } };
    if (sun) {
      const up = Math.abs(light.toSun.y) > 0.999 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
      const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(light.toSun, new Vector3(), up));
      next = setCameraPose(next, sun.id, { position: cameraPose(next, sun.id).position, quaternion });
      next = updateNode(next, sun.id, { props: { ...sun.props, color: light.sunColor } });
    }
    return next;
  });
}

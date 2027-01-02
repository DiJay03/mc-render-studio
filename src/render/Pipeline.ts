import {
  AlwaysDepth, Box3, Color, DataTexture, DepthTexture, DirectionalLight, FloatType, HalfFloatType, Matrix3, Matrix4, Mesh, NearestFilter, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, PointLight, RedFormat, RGBAFormat, Scene, type ShaderMaterial, SpotLight, UnsignedByteType, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget,
  Vector4, type Object3D, type Texture, type WebGLRenderer,
} from 'three';
import { gatherLights, type Light, type Source } from '../core/lights';
import type { Lens } from '../core/camera';
import type { Lines } from '../core/lines';
import type { Look } from '../core/look';
import { backdropUniforms, setBackdrop, type BackdropCamera, type BackdropView } from './backdrop';
import { MAX_BEAMS } from './atmosphere';
import { MAX_WALLS, wallsOf } from '../core/look';
import { Bloom } from './Bloom';
import { CONTENT } from './layers';
import { LookMaterial, lookUniforms, MAX_SHAFTS } from './LookMaterial';
import { pass } from './pass';
import { ACCUMULATE, BLOOM_SOURCE, COPY, EDGES, HALO_SOURCE, MAX_RIMS, PRESENT } from './shaders';

/** Gleichmäßig verteilte Punkte in [0,1), auch bei wenigen Teilbildern. */
export function halton(index: number, base: number): number {
  let f = 1, r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); }
  return r;
}

/** Steht in userData.shaft einer Lichtsäule. */
export interface ShaftLight { color: string; light: number; flare: number; reach: number; around: number }
/** Steht in userData.rim eines Randlichts. */
export interface RimEdge { edge: number; width: number }

/** Richtung zur Lampe in Weltkoordinaten. */
const directionTo = (l: DirectionalLight) =>
  new Vector3().setFromMatrixPosition(l.matrixWorld).sub(new Vector3().setFromMatrixPosition(l.target.matrixWorld)).normalize();

export interface SampleOptions {
  /** Höhe des ganzen Bildes in Pixeln. Daraus folgt die Linienbreite, auch wenn nur ein Ausschnitt gerendert wird. */
  frameHeight: number;
  lens: Lens | null;
  /** Lage der gerenderten Fläche im ganzen Bild, in Pixeln von links unten. */
  offset?: [number, number];
  /** Freigestellter Export: Dunst liegt dann nur auf Objekten, nicht im leeren Hintergrund. */
  cutout?: boolean;
  /** Seit dem letzten Bild hat sich nur die Kamera bewegt: Schattenkarten dürfen weiterverwendet werden. */
  sameScene?: boolean;
  /** Mitte des Motivs. Der Tiefennebel zählt von hier nach hinten. */
  subject?: Vector3;
}

/** Weichgezeichnete Farbe eines Leuchtrands und wie weit sein Träger entfernt ist. */
export interface Halo { color: Texture; distance: Texture }
/** Lichtschein, der für das ganze Bild berechnet wurde. `frame` = Lage dieser Fläche darin. */
export interface SharedBloom { texture: Texture | null; halo: Halo | null; frame: [number, number, number, number] }
/** Trägt irgendetwas in der Szene einen Leuchtrand? Nur dann entstehen die zusätzlichen Bilder dafür. */
export function hasHalo(scene: Scene): boolean {
  let found = false;
  scene.traverseVisible((o) => {
    if (o instanceof Mesh && o.layers.isEnabled(CONTENT)) for (const m of [o.material].flat()) if (m instanceof LookMaterial && m.halo > 0) found = true;
  });
  return found;
}
/** Alle Materialien mit eigenen Linien. Gleiche Einstellungen teilen sich eine Nummer, 0 gehört dem Look. */
function ownLines(scene: Scene) {
  const styles = new Map<string, number>(), lines: Lines[] = [], users: [LookMaterial, number][] = [], seen = new Map<Lines, number>();
  scene.traverseVisible((o) => {
    if (!(o instanceof Mesh) || !o.layers.isEnabled(CONTENT)) return;
    for (const m of [o.material].flat()) if (m instanceof LookMaterial && m.lines) {
      let id = seen.get(m.lines);
      if (!id) {
        const key = JSON.stringify(Object.entries(m.lines).sort());
        id = styles.get(key);
        if (!id) { lines.push(m.lines); styles.set(key, (id = lines.length)); }
        seen.set(m.lines, id);
      }
      users.push([m, id]);
    }
  });
  return { lines, users };
}
const STYLE_TEXELS = 5;
/** Höhe, in der der Lichtschein gerechnet wird. Unabhängig von der Bildgröße, damit er überall gleich weit reicht. */
export const BLOOM_HEIGHT = 512;
/** Kontaktschatten reichen höchstens so weit, als Anteil der Bildhöhe. */
export const AO_REACH = 0.12;

/** Sonne oder Randlicht. `u` und `v` spannen die Ebene quer zum Strahl auf, in Koordinaten der Lampe. */
interface Sun { light: DirectionalLight; box: Box3; softness: number; u: Vector3; v: Vector3 }

const ORIGIN = new Vector3();

/** Rendert die Szene in vielen leicht versetzten Teilbildern und mittelt sie. Das glättet Kanten, Linien und
 *  Schattenränder zugleich. Viewport und Export benutzen denselben Weg. */
export class Pipeline {
  samples = 0;
  /** Die Schattenkarten gehören zur Szene, nicht zur Pipeline: Stammen sie gerade vom unversetzten ersten Teilbild? */
  private static plainShadows = false;
  private width = 0;
  private height = 0;
  private scenePass!: WebGLRenderTarget;
  private edgePass!: WebGLRenderTarget;
  private sums!: [WebGLRenderTarget, WebGLRenderTarget];
  private halos: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  /** Lichtstrahlen vor leerem Hintergrund, nur wenn es welche gibt. */
  private light: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  private lightRays = 0;
  private depth!: WebGLRenderTarget;
  private suns: Sun[] = [];
  private own: ReturnType<typeof ownLines> = { lines: [], users: [] };
  private styles = styleTable(1);
  private lamps: (PointLight | SpotLight)[] = [];
  private shafts: Object3D[] = [];
  /** Leuchtende Stellen der Objekte, in Weltkoordinaten */
  private glows: Source[] = [];
  private lights: Light[] = [];
  private auras = 0;
  private view: BackdropCamera = { inverseProjection: new Matrix4(), rotation: new Matrix3(), tan: 1, frameHeight: 1, lensBlur: 0 };
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly quadScene = new Scene().add(this.quad);
  private readonly quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly edges = pass(EDGES, {
    tColor: null, tInfo: null, tDepth: null, tStyle: null, tStyles: null, uStyled: false, uInvProj: new Matrix4(), uTexel: new Vector2(), uShadowSaturation: 0,
    uWalls: 0, uWallColor: Array.from({ length: MAX_WALLS }, () => new Vector4()), uWallAt: Array.from({ length: MAX_WALLS }, () => new Vector2()), uWallBlocky: false, uWallSky: false,
    uRimCount: 0, uRimDir: rims(() => new Vector3()), uRimColor: rims(() => new Vector3()), uRimWidth: rims(() => 1),
    uProj: new Matrix4(), uToWorld: new Matrix4(), uPixel: new Vector2(), uSeed: 0, uAo: 0, uAoRadius: 1, uAoLimit: 1,
    uHaze: 0, uHazeHeight: 1, uHazeEmpty: true, uFog: 0, uFogStart: 0, uFogEnd: 1, uFogColor: new Color(), uSubject: new Vector3(), uSunView: new Vector3(), uHazeColor: new Color(),
    uBeamMatrix: [], uBeamPos: [], uBeamDir: [], uBeamColor: [], uBeamCone: [], tBeam0: null, tBeam1: null, tBeam2: null, tBeam3: null, uAuras: 0, uAuraAt: lookUniforms.uGlowsAt.value.map(() => new Vector4()), uAuraColor: lookUniforms.uGlowsAt.value.map(() => new Vector3()),
  });
  private readonly emptyBeams = pass(EDGES, {});
  private readonly bloom = new Bloom();
  private readonly haloBlur = new Bloom();
  private readonly haloFar = new Bloom();
  private haloCache: { key: unknown[]; halo: Halo } | null = null;
  private readonly haloSource = pass(HALO_SOURCE, { tMap: null, tDepth: null, uTexel: new Vector2(), uUnproject: new Vector2(), uDistance: false });
  private bloomCache: { key: unknown[]; texture: Texture } | null = null;
  private readonly bloomSource = pass(BLOOM_SOURCE, { tMap: null, uTexel: new Vector2(), uExposure: 1, uThreshold: 1, uTransparent: false, tLight: null, uLight: false }, backdropUniforms());
  private readonly accumulate = pass(ACCUMULATE, { tSum: null, tNew: null, uWeight: 1 });
  private readonly copy = pass(COPY, { tMap: null });
  private readonly output = pass(PRESENT, {
    tMap: null, tDepth: null, uExposure: 1, uContrast: 1, uSaturation: 1, uTemperature: 0, uToneMap: 0, uGradeAll: false, uVignette: 0, uVignetteSize: 1,
    tHalo: null, tHaloMask: null, tHaloDistance: null, uHalo: false, uHaloTexel: new Vector2(), uPixel: new Vector2(), uUnproject: new Vector2(),
    tBloom: null, uBloom: 0, uBloomTexel: new Vector2(), uBloomFrame: new Vector4(0, 0, 1, 1), uTransparent: false, uWriteDepth: false, tLight: null, uLight: false,
  }, backdropUniforms());

  get size() { return { width: this.width, height: this.height }; }

  constructor(private readonly gl: WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.edges.defines = { BEAMS: 0, AIR: 0 };
    this.emptyBeams.defines = { BEAMS: 0, AIR: 0, EMPTY_BEAMS: 1 };
    this.emptyBeams.uniforms = this.edges.uniforms;
    this.output.depthWrite = true;
    this.output.depthTest = true;
    this.output.depthFunc = AlwaysDepth;
  }

  /** Beginnt ein neues Bild. Muss nach jeder Änderung an Szene, Kamera oder Look aufgerufen werden. */
  reset(scene: Scene, width: number, height: number) {
    const halo = hasHalo(scene);
    this.own = ownLines(scene);
    const styled = this.own.lines.length > 0;
    if (width !== this.width || height !== this.height || halo !== !!this.halos || styled !== this.styled) this.resize(width, height, halo, styled);
    this.samples = 0;
    this.bloomCache = this.haloCache = null;
    this.fitSuns(scene);
  }

  private get styled() { return this.scenePass?.textures.length === 4; }

  private resize(w: number, h: number, halo: boolean, styled: boolean) {
    this.disposeTargets();
    this.width = w;
    this.height = h;
    const plain = { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter } as const;
    this.scenePass = new WebGLRenderTarget(w, h, { ...plain, count: styled ? 4 : halo ? 3 : 2, type: HalfFloatType, depthBuffer: true, depthTexture: new DepthTexture(w, h, UnsignedIntType) });
    this.edgePass = new WebGLRenderTarget(w, h, { ...plain, type: HalfFloatType });
    this.sums = [0, 1].map(() => new WebGLRenderTarget(w, h, { ...plain, type: FloatType })) as [WebGLRenderTarget, WebGLRenderTarget];
    this.halos = halo ? [0, 1].map(() => new WebGLRenderTarget(w, h, { ...plain, type: HalfFloatType })) as [WebGLRenderTarget, WebGLRenderTarget] : null;
    this.depth = new WebGLRenderTarget(w, h, { ...plain, type: FloatType, format: RedFormat });
  }

  /** Legt die Schattenkarte jeder Sonne eng um alles, was Schatten wirft. Das nutzt ihre Auflösung voll aus. */
  private fitSuns(scene: Scene) {
    scene.updateMatrixWorld();
    const casters: Box3[] = [], all = new Box3();
    this.suns = [];
    this.lamps = [];
    this.shafts = [];
    this.glows = [];
    scene.traverseVisible((o) => {
      if (o instanceof DirectionalLight) {
        const ray = o.target.position, softness = Math.tan(((o.userData.softness ?? 0) * Math.PI) / 180);
        const u = new Vector3().crossVectors(ray, Math.abs(ray.x) > Math.abs(ray.y) ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).setLength(ray.length());
        this.suns.push({ light: o, box: new Box3(), softness, u, v: new Vector3().crossVectors(ray, u).setLength(ray.length()) });
      }
      if (o instanceof PointLight || o instanceof SpotLight) this.lamps.push(o);
      for (const s of (o.userData.lights as Source[] | undefined) ?? []) this.glows.push({ ...s, points: s.points.map((p) => ({ ...p, at: new Vector3(...p.at).applyMatrix4(o.matrixWorld).toArray() })) });
      if (o.userData.shaft && this.shafts.length < MAX_SHAFTS) this.shafts.push(o);
      if (!(o instanceof Mesh) || !o.layers.isEnabled(CONTENT)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const box = o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld);
      all.union(box);
      if (o.castShadow) casters.push(box);
    });
    const main = this.suns.find((s) => !s.light.userData.rim)?.light;
    if (main) lookUniforms.uSunDir.value.copy(directionTo(main));
    else lookUniforms.uSunDir.value.set(0, 1, 0);

    for (const sun of this.suns) {
      const { light, box } = sun;
      const eye = new Vector3().setFromMatrixPosition(light.matrixWorld), at = new Vector3().setFromMatrixPosition(light.target.matrixWorld);
      const cam = light.shadow.camera;
      // Gleicher Weg wie in Three.js, damit die Achsen der Schattenkamera übereinstimmen.
      cam.position.copy(eye);
      cam.lookAt(at);
      cam.updateMatrixWorld();
      const toLight = cam.matrixWorld.clone().invert();
      for (const c of casters) box.union(c.clone().applyMatrix4(toLight));
      if (box.isEmpty()) box.set(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
      const depth = all.isEmpty() ? box : all.clone().applyMatrix4(toLight);
      cam.near = -box.max.z - 0.5;
      cam.far = Math.max(cam.near + 1, -depth.min.z + 0.5);
      const pad = 0.05 + sun.softness * Math.max(Math.abs(cam.near), Math.abs(cam.far));
      box.expandByVector(new Vector3(pad, pad, 0));
      light.shadow.bias = ((light.userData.bias ?? 0) * 10) / (cam.far - cam.near);
    }
  }

  /** Verschiebt jede Schattenkarte um Bruchteile ihrer Pixel und wandert über die Sonnenscheibe. */
  private jitterSuns(index: number) {
    const [a, b] = [halton(index, 5), halton(index, 7)];
    // Auch Lampen haben eine Größe: Aus vielen Punkten auf ihrer Oberfläche entsteht ein weicher Schattenrand.
    for (const lamp of this.lamps) {
      const z = 2 * b - 1, r = index === 0 ? 0 : (lamp.userData.size ?? 0), t = a * Math.PI * 2, flat = Math.sqrt(1 - z * z);
      lamp.position.set(Math.cos(t) * flat, Math.sin(t) * flat, z).multiplyScalar(r).add(lamp.userData.at ?? ORIGIN);
    }
    for (const { light, box, softness, u, v } of this.suns) {
      const r = index === 0 ? 0 : Math.sqrt(a) * softness, t = b * Math.PI * 2;
      light.position.copy(u).multiplyScalar(Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r);
      const cam = light.shadow.camera;
      const dx = ((box.max.x - box.min.x) / light.shadow.mapSize.x) * (halton(index, 11) - 0.5);
      const dy = ((box.max.y - box.min.y) / light.shadow.mapSize.y) * (halton(index, 13) - 0.5);
      Object.assign(cam, { left: box.min.x + dx, right: box.max.x + dx, bottom: box.min.y + dy, top: box.max.y + dy });
      cam.updateProjectionMatrix();
    }
  }

  /** Rechnet ein weiteres Teilbild und mischt es dazu. */
  addSample(scene: Scene, camera: PerspectiveCamera, look: Look, { frameHeight, lens, offset = [0, 0], cutout = false, sameScene = false, subject = ORIGIN }: SampleOptions) {
    const { gl, width: w, height: h } = this;
    const i = this.samples;
    const saved = { projection: camera.projectionMatrix.clone(), inverse: camera.projectionMatrixInverse.clone(), position: camera.position.clone(), layers: camera.layers.mask, clear: gl.getClearColor(new Color()), alpha: gl.getClearAlpha(), autoClear: gl.autoClear };
    // Das erste Teilbild bleibt unversetzt: Seine Tiefe dient den Hilfslinien, seine Blickrichtung dem Hintergrund.
    if (i === 0) {
      camera.updateMatrixWorld();
      const tan = (camera.projectionMatrixInverse.elements[5] * frameHeight) / h;
      this.view = {
        inverseProjection: camera.projectionMatrixInverse.clone(), rotation: new Matrix3().setFromMatrix4(camera.matrixWorld), tan, frameHeight,
        lensBlur: lens ? lens.radius / lens.focus / (2 * tan) : 0,
      };
    } else {
      const p = camera.projectionMatrix.elements;
      if (lens) {
        // Jedes Teilbild blickt von einem anderen Punkt der Linse. Die Projektion wird so geschert,
        // dass die Schärfeebene stehen bleibt; alles davor und dahinter wandert und verschwimmt.
        const r = Math.sqrt((i * 0.7548776662466927) % 1) * lens.radius, t = ((i * 0.5698402909980532) % 1) * Math.PI * 2;
        const x = Math.cos(t) * r, y = Math.sin(t) * r;
        camera.position.add(new Vector3(x, y, 0).applyQuaternion(camera.quaternion));
        p[8] -= (p[0] * x) / lens.focus;
        p[9] -= (p[5] * y) / lens.focus;
      }
      p[8] += ((halton(i, 2) - 0.5) * 2) / w;
      p[9] += ((halton(i, 3) - 0.5) * 2) / h;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.layers.set(CONTENT);
    lookUniforms.uShadowSaturation.value = look.shadowSaturation;
    lookUniforms.uGradient.value = look.gradient;
    lookUniforms.uFaceGradient.value = look.faceGradient;
    lookUniforms.uFill.value.setFromColor(new Color(look.fillColor)).multiplyScalar(look.fill);
    lookUniforms.uFillHeight.value = look.fillHeight;
    // Etwas weiter als die Linie breit ist, damit an ihrem Rand nichts übrig bleibt.
    const markReach = (l: Lines) => Math.max(0.6, (l.highlightWidth * frameHeight) / 1080) + 1;
    lookUniforms.uHighlightReach.value = markReach(look);
    // Ansicht, Kamerabild und Export teilen sich die Materialien, deshalb vor jedem Teilbild.
    for (const [m, id] of this.own.users) m.setStyle(id, markReach(this.own.lines[id - 1]));
    lookUniforms.uShafts.value = this.shafts.length;
    this.shafts.forEach((o, n) => {
      const s = o.userData.shaft as ShaftLight;
      lookUniforms.uShaftInverse.value[n].copy(o.matrixWorld).invert();
      lookUniforms.uShaftColor.value[n].setFromColor(new Color(s.color)).multiplyScalar(s.light);
      lookUniforms.uShaftShape.value[n].set(s.flare, s.reach, s.around, 0);
      lookUniforms.uShaftSize.value[n].setFromMatrixScale(o.matrixWorld);
    });
    if (i === 0) this.lights = gatherLights(this.glows, new Vector3().setFromMatrixPosition(camera.matrixWorld).toArray());
    this.setGlows();
    this.jitterSuns(i);

    gl.autoClear = true;
    gl.setClearColor(0, 0);
    gl.setRenderTarget(this.scenePass);
    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = !(sameScene && i === 0 && Pipeline.plainShadows);
    gl.render(scene, camera);
    gl.shadowMap.autoUpdate = shadows;
    Pipeline.plainShadows = i === 0;

    const scale = frameHeight / 1080;
    const u = this.edges.uniforms;
    u.tColor.value = this.scenePass.textures[0];
    u.tInfo.value = this.scenePass.textures[1];
    u.tDepth.value = this.scenePass.depthTexture;
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uTexel.value.set(1 / w, 1 / h);
    const tint = (to: Vector4, hex: string, amount: number) => { const c = new Color(hex); to.set(c.r, c.g, c.b, amount); };
    const walls = wallsOf(look);
    u.uWalls.value = walls.length;
    u.uWallBlocky.value = look.wallBlocky;
    u.uWallSky.value = look.wallSky;
    walls.forEach((w, n) => { tint(u.uWallColor.value[n], w.color, w.strength); u.uWallAt.value[n].set(w.at, look.wallSoft); });
    // Genau auf der Grenze zweier Pixel würde die Rundung entscheiden; der kleine Zuschlag vermeidet das.
    const reach = (w: number) => Math.max(0.6, w * scale) + 0.013;
    const styles = [look, ...this.own.lines];
    if (this.styles.image.height !== styles.length) { this.styles.dispose(); this.styles = styleTable(styles.length); }
    styles.forEach((l, row) => {
      const ink = new Color(l.outlineColor), shine = new Color(l.highlightColor);
      (this.styles.image.data as Float32Array).set([
        l.outline, reach(l.outlineWidth), l.seam, l.contourLight, l.highlight, reach(l.highlightWidth), l.outlineLight, l.highlightLight, +l.sunEdges, 0, 0, 0,
        ink.r, ink.g, ink.b, l.outlineTint, shine.r, shine.g, shine.b, l.highlightTint,
      ], row * STYLE_TEXELS * 4);
    });
    this.styles.needsUpdate = true;
    u.tStyles.value = this.styles;
    u.uStyled.value = this.styled;
    u.tStyle.value = this.styled ? this.scenePass.textures[3] : null;
    u.uShadowSaturation.value = look.shadowSaturation;
    const glowing = this.suns.filter((s) => s.light.userData.rim?.edge > 0).slice(0, MAX_RIMS);
    u.uRimCount.value = glowing.length;
    glowing.forEach(({ light }, n) => {
      const { edge, width } = light.userData.rim as RimEdge;
      u.uRimDir.value[n].copy(directionTo(light)).transformDirection(camera.matrixWorldInverse);
      u.uRimColor.value[n].setFromColor(light.color).multiplyScalar(edge);
      u.uRimWidth.value[n] = reach(width);
    });
    u.uProj.value.copy(camera.projectionMatrix);
    u.uToWorld.value.copy(camera.matrixWorld);
    u.uPixel.value.set(...offset);
    u.uSeed.value = i;
    u.uAo.value = look.ao;
    u.uAoRadius.value = look.aoRadius;
    u.uAoLimit.value = (2 * AO_REACH * frameHeight) / h;
    u.uSunView.value.copy(lookUniforms.uSunDir.value).transformDirection(camera.matrixWorldInverse);
    u.uFog.value = look.fog;
    u.uFogStart.value = look.fogStart;
    u.uFogEnd.value = look.fogEnd;
    u.uFogColor.value.set(look.fogColor);
    u.uSubject.value.copy(subject);
    u.uHaze.value = look.haze;
    u.uHazeEmpty.value = !cutout;
    u.uHazeHeight.value = look.hazeHeight;
    u.uHazeColor.value.set(look.hazeColor);
    this.setBeams();
    this.draw(this.edges, this.edgePass);

    if (i === 0) {
      this.copy.uniforms.tMap.value = this.scenePass.depthTexture;
      this.draw(this.copy, this.depth);
    }
    this.sums = this.mixIn(this.sums, this.edgePass.texture, i);
    if (i === 0) this.needLight(!cutout && (this.lightRays > 0 || this.auras > 0));
    if (this.light) {
      this.draw(this.emptyBeams, this.edgePass);
      this.light = this.mixIn(this.light, this.edgePass.texture, i);
    }
    if (this.halos) this.halos = this.mixIn(this.halos, this.scenePass.textures[2], i);
    this.samples++;

    camera.projectionMatrix.copy(saved.projection);
    camera.projectionMatrixInverse.copy(saved.inverse);
    camera.position.copy(saved.position);
    camera.updateMatrixWorld();
    camera.layers.mask = saved.layers;
    for (const o of [...this.suns.map((s) => s.light), ...this.lamps]) o.position.set(0, 0, 0);
    gl.setClearColor(saved.clear, saved.alpha);
    gl.autoClear = saved.autoClear;
    gl.setRenderTarget(null);
  }

  /** Mischt Teilbild `i` in den Mittelwert und tauscht die beiden Speicher. */
  private mixIn([from, to]: [WebGLRenderTarget, WebGLRenderTarget], add: Texture, i: number): [WebGLRenderTarget, WebGLRenderTarget] {
    this.accumulate.uniforms.tSum.value = from.texture;
    this.accumulate.uniforms.tNew.value = add;
    this.accumulate.uniforms.uWeight.value = 1 / (i + 1);
    this.draw(this.accumulate, to);
    return [to, from];
  }

  private needLight(needed: boolean) {
    if (needed === !!this.light) return;
    this.light?.forEach((t) => t.dispose());
    this.light = needed ? [0, 1].map(() => new WebGLRenderTarget(this.width, this.height, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter, type: FloatType })) as [WebGLRenderTarget, WebGLRenderTarget] : null;
  }

  /** Verteilt die Lichter leuchtender Objekte auf die Shader. Wer Schatten wirft, bekommt eine echte Lampe. */
  private setGlows() {
    const all = this.lights, soft = all.filter((l) => l.shine > 0 && !l.real), airy = all.filter((l) => l.aura > 0), u = this.edges.uniforms;
    lookUniforms.uGlows.value = soft.length;
    soft.forEach((l, n) => { lookUniforms.uGlowsAt.value[n].set(l.at.x, l.at.y, l.at.z, Math.sqrt(l.shine * 60) + 0.5); lookUniforms.uGlowsColor.value[n].set(...l.color).multiplyScalar(l.shine); });
    u.uAuras.value = this.auras = airy.length;
    airy.forEach((l, n) => { u.uAuraAt.value[n].set(l.at.x, l.at.y, l.at.z, l.size); u.uAuraColor.value[n].set(...l.color).multiplyScalar(l.aura); });
    for (const lamp of this.lamps) {
      const l = lamp.userData.owner && all.find((x) => x.owner === lamp.userData.owner);
      if (!l) continue;
      lamp.color.setRGB(l.color[0], l.color[1], l.color[2]);
      lamp.userData.at = lamp.parent!.worldToLocal(l.at.clone());
    }
  }

  /** Lampen, deren Licht in der Luft sichtbar ist. Ihre Schattenkarten sind nach dem Rendern der Szene aktuell. */
  private setBeams() {
    const lights = [...this.suns.map((s) => s.light), ...this.lamps.filter((l) => l instanceof SpotLight)].filter((l) => l.userData.beam > 0).slice(0, MAX_BEAMS);
    const u = this.edges.uniforms;
    this.lightRays = lights.length;
    const air = lights.length || this.auras ? 1 : 0;
    if (this.edges.defines.BEAMS !== lights.length || this.edges.defines.AIR !== air) {
      for (const m of [this.edges, this.emptyBeams]) { m.defines.BEAMS = lights.length; m.defines.AIR = air; m.needsUpdate = true; }
    }
    const position = lights.map((l) => new Vector3().setFromMatrixPosition(l.matrixWorld));
    u.uBeamMatrix.value = lights.map((l) => l.shadow.matrix);
    u.uBeamPos.value = position;
    u.uBeamDir.value = lights.map((l, i) => new Vector3().setFromMatrixPosition(l.target.matrixWorld).sub(position[i]).normalize());
    u.uBeamColor.value = lights.map((l) => new Vector3().setFromColor(l.color).multiplyScalar(l.intensity * l.userData.beam * (l instanceof SpotLight ? 0.006 : 0.01)));
    u.uBeamCone.value = lights.map((l) => (l instanceof SpotLight
      ? new Vector4(Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra)) + 1e-4, 1, l.castShadow ? 1 : 0) : new Vector4(0, 0, 0, l.castShadow ? 1 : 0)));
    for (let i = 0; i < MAX_BEAMS; i++) u[`tBeam${i}`].value = (lights[i]?.castShadow && lights[i].shadow.map?.depthTexture) || null;
  }

  /** Größe, in der weiche Scheine gerechnet werden. */
  private softSize() {
    const scale = Math.min(BLOOM_HEIGHT / this.view.frameHeight, 2048 / Math.max(this.width, this.height));
    return [this.width, this.height].map((v) => Math.max(1, Math.round(v * scale)));
  }

  /** Damit wird aus der Tiefe `d` (-1 bis 1) die Entfernung 1 / (x·d + y). */
  private unproject(out: Vector2) { const m = this.view.inverseProjection.elements; out.set(m[11], m[15]); }

  /** Weichgezeichnete Leuchtränder dieses Bildes, null ohne solche Objekte. */
  renderHalo(look: Look): Halo | null {
    if (!this.halos) return null;
    const key = [this.samples, look.haloSize];
    if (this.haloCache?.key.every((k, i) => k === key[i])) return this.haloCache.halo;
    const [w, h] = this.softSize(), u = this.haloSource.uniforms;
    u.tMap.value = this.halos[0].texture;
    u.uTexel.value.set(1 / w, 1 / h);
    u.tDepth.value = this.depth.texture;
    this.unproject(u.uUnproject.value);
    const [color, distance] = [this.haloBlur, this.haloFar].map((blur, n) => {
      u.uDistance.value = n === 1;
      return blur.render(w, h, look.haloSize, (t) => this.draw(this.haloSource, t), (m, t) => this.draw(m, t));
    });
    this.haloCache = { key, halo: { color, distance } };
    return this.haloCache.halo;
  }

  /** Lichtschein dieses Bildes. */
  renderBloom(look: Look, backdrop: BackdropView, transparent = false): Texture {
    const key = [this.samples, look, backdrop.world, backdrop.loaded, transparent];
    if (this.bloomCache?.key.every((k, i) => k === key[i])) return this.bloomCache.texture;
    const [w, h] = this.softSize();
    const u = this.bloomSource.uniforms;
    u.tMap.value = this.sums[0].texture;
    u.uTexel.value.set(1 / w, 1 / h);
    u.uExposure.value = look.exposure;
    u.uThreshold.value = look.bloomThreshold;
    u.uTransparent.value = transparent;
    u.uLight.value = !!this.light;
    u.tLight.value = this.light?.[0].texture ?? null;
    setBackdrop(u, backdrop, this.view);
    const texture = this.bloom.render(w, h, look.bloomRadius, (t) => this.draw(this.bloomSource, t), (m, t) => this.draw(m, t));
    this.bloomCache = { key, texture };
    return texture;
  }

  /** Gibt das gemittelte Bild aus: auf den Bildschirm (mit Tiefe für die Hilfslinien) oder in ein 8-Bit-Ziel. */
  present(look: Look, backdrop: BackdropView, target: WebGLRenderTarget | null = null, transparent = false, shared?: SharedBloom) {
    const bloom = look.bloom > 0 ? shared?.texture ?? this.renderBloom(look, backdrop, transparent) : null;
    const halo = this.halos && (shared ? shared.halo : this.renderHalo(look));
    const u = this.output.uniforms;
    u.uHalo.value = !!halo;
    u.tHalo.value = halo?.color ?? null;
    u.tHaloDistance.value = halo?.distance ?? null;
    u.uPixel.value.set(1 / this.width, 1 / this.height);
    this.unproject(u.uUnproject.value);
    u.tHaloMask.value = this.halos?.[0].texture ?? null;
    if (halo) {
      const size = halo.color.image as { width: number; height: number };
      u.uHaloTexel.value.set(1 / size.width, 1 / size.height);
    }
    u.tMap.value = this.sums[0].texture;
    u.tDepth.value = this.depth.texture;
    u.uLight.value = !!this.light;
    u.tLight.value = this.light?.[0].texture ?? null;
    setBackdrop(u, backdrop, this.view);
    u.uExposure.value = look.exposure;
    u.uContrast.value = look.contrast;
    u.uSaturation.value = look.saturation;
    u.uTemperature.value = look.temperature;
    u.uToneMap.value = { none: 0, soft: 1, aces: 2 }[look.toneMap];
    u.uGradeAll.value = look.gradeAll;
    u.uVignette.value = look.vignette;
    u.uVignetteSize.value = look.vignetteSize;
    u.uBloom.value = look.bloom;
    u.tBloom.value = bloom;
    if (bloom) {
      const size = bloom.image as { width: number; height: number };
      u.uBloomTexel.value.set(1 / size.width, 1 / size.height);
    }
    u.uBloomFrame.value.set(...(shared?.frame ?? [0, 0, 1, 1]));
    u.uTransparent.value = transparent;
    u.uWriteDepth.value = !target;
    this.draw(this.output, target);
  }

  readPixels(look: Look, backdrop: BackdropView, transparent: boolean, bloom?: SharedBloom): Uint8Array {
    const { gl, width: w, height: h } = this;
    const target = new WebGLRenderTarget(w, h, { type: UnsignedByteType, depthBuffer: false });
    this.present(look, backdrop, target, transparent, bloom);
    const out = new Uint8Array(w * h * 4);
    gl.readRenderTargetPixels(target, 0, 0, w, h, out);
    target.dispose();
    gl.setRenderTarget(null);
    return out;
  }

  private readout: WebGLRenderTarget | null = null;
  /** Wie `readPixels`, wartet aber nicht auf die Grafikkarte. Für laufend gezeigte Bilder. */
  async readLater(look: Look, backdrop: BackdropView): Promise<Uint8Array> {
    const { gl, width: w, height: h } = this;
    if (this.readout?.width !== w || this.readout.height !== h) {
      this.readout?.dispose();
      this.readout = new WebGLRenderTarget(w, h, { type: UnsignedByteType, depthBuffer: false });
    }
    this.present(look, backdrop, this.readout);
    gl.setRenderTarget(null);
    const out = new Uint8Array(w * h * 4);
    await gl.readRenderTargetPixelsAsync(this.readout, 0, 0, w, h, out);
    return out;
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null) {
    const { gl } = this;
    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    this.quad.material = material;
    gl.setRenderTarget(target);
    gl.render(this.quadScene, this.quadCamera);
    gl.shadowMap.autoUpdate = shadows;
  }

  private disposeTargets() {
    if (!this.width) return;
    this.scenePass.depthTexture?.dispose();
    for (const t of [this.scenePass, this.edgePass, ...this.sums, ...(this.halos ?? []), ...(this.light ?? []), this.depth]) t.dispose();
    this.halos = this.light = null;
    this.width = this.height = 0;
  }

  dispose() {
    this.disposeTargets();
    this.readout?.dispose();
    this.styles.dispose();
    this.bloom.dispose();
    this.haloBlur.dispose();
    this.haloFar.dispose();
    this.quad.geometry.dispose();
    for (const m of [this.edges, this.emptyBeams, this.bloomSource, this.haloSource, this.accumulate, this.copy, this.output]) m.dispose();
  }
}

const styleTable = (rows: number) => new DataTexture(new Float32Array(rows * STYLE_TEXELS * 4), STYLE_TEXELS, rows, RGBAFormat, FloatType);
function rims<T>(make: () => T): T[] { return Array.from({ length: MAX_RIMS }, make); }

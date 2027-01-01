import { useEffect, useMemo, useRef, useState, type PointerEvent as Press } from 'react';
import { heightsOf, mapTile, NO_GROUND, readArea, type Area, type Dimension, type Level, type Tile } from '../core/anvil';
import { MAX_COORD } from '../core/blocks';
import { assemble } from '../core/schematic';
import { Row } from './FieldRow';
import { insertBuild } from './imports';
import { NumberField } from './NumberField';
import { closeWorlds, openWorld, pickWorldFolder, pickWorldZip, showWorlds, useWorlds, type WorldInfo } from './worlds';

const WIDE = MAX_COORD * 2, START = 96, NEAR = 7;
interface View { x: number; z: number; /** Bildpunkte je Block */ zoom: number }

/** Karte einer Dimension. Stücke werden erst gelesen, wenn sie zu sehen sind, von der Mitte aus. */
class WorldMap {
  readonly tiles = new Map<string, Tile | null>();
  private readonly sheets = new Map<string, HTMLCanvasElement>();
  private running = false;
  private stopped = false;
  private seen: { view: View; w: number; h: number; area: Area } | null = null;
  error = '';
  constructor(private readonly level: Level, private readonly dim: Dimension, private readonly changed: () => void) {}
  start() { this.stopped = false; return () => { this.stopped = true; }; }
  look(view: View, w: number, h: number, area: Area) { this.seen = { view, w, h, area }; void this.load(); }
  private missing(): [number, number][] {
    const { view: { x, z, zoom }, w, h, area: a } = this.seen!, out: [number, number, number][] = [], from = (c: number, s: number) => Math.floor((c - s / 2 / zoom) / 16), to = (c: number, s: number) => Math.floor((c + s / 2 / zoom) / 16);
    for (let cz = from(z, h); cz <= to(z, h); cz++) for (let cx = from(x, w); cx <= to(x, w); cx++) if (!this.tiles.has(`${cx},${cz}`) && this.level.has(this.dim, cx, cz)) out.push([cx, cz, Math.hypot(cx * 16 + 8 - x, cz * 16 + 8 - z)]);
    // Auch was von der Auswahl gerade nicht zu sehen ist, zählt für die Höhe.
    if (!out.length) for (let cz = a.z0 >> 4; cz <= a.z1 >> 4; cz++) for (let cx = a.x0 >> 4; cx <= a.x1 >> 4; cx++) if (!this.tiles.has(`${cx},${cz}`) && this.level.has(this.dim, cx, cz)) out.push([cx, cz, 0]);
    return out.sort((a, b) => a[2] - b[2]).slice(0, 24).map(([a, b]) => [a, b]);
  }
  private async load() {
    if (this.running) return;
    this.running = true;
    for (let list = this.missing(); list.length && !this.stopped; list = this.missing()) {
      await Promise.all(list.map(async ([x, z]) => {
        let tile: Tile | null = null;
        try { const c = await this.level.chunk(this.dim, x, z); tile = c && mapTile(c, this.dim.roof); } catch (e) { if (e instanceof Error && /LZ4/.test(e.message)) this.error = e.message; }
        this.tiles.set(`${x},${z}`, tile);
      }));
      for (const [x, z] of list) { this.paint(x, z); if (this.tiles.get(`${x},${z + 1}`)) this.paint(x, z + 1); }
      if (!this.stopped) this.changed();
      await new Promise((r) => setTimeout(r));
    }
    this.running = false;
  }
  private paint(cx: number, cz: number) {
    const tile = this.tiles.get(`${cx},${cz}`), key = `${cx >> 5},${cz >> 5}`;
    if (!tile) return;
    let sheet = this.sheets.get(key);
    if (!sheet) this.sheets.set(key, (sheet = Object.assign(document.createElement('canvas'), { width: 512, height: 512 })));
    const image = new ImageData(16, 16), north = this.tiles.get(`${cx},${cz - 1}`);
    for (let i = 0; i < 256; i++) {
      const top = tile.top[i];
      if (top === NO_GROUND) continue;
      // Hänge nach Norden liegen wie auf Karten im Spiel im Schatten, tiefes Wasser ist dunkler.
      const behind = i > 15 ? tile.top[i - 16] : north ? north.top[i + 240] : top, deep = Math.min(20, Math.max(0, top - Math.max(tile.ground[i], top - 20)));
      const light = (behind === NO_GROUND || top === behind ? 0.95 : top > behind ? 1.1 : 0.78) * (tile.rgb[i * 3 + 2] > tile.rgb[i * 3] * 1.6 ? 1.1 - deep * 0.02 : 1);
      image.data.set([tile.rgb[i * 3] * light, tile.rgb[i * 3 + 1] * light, tile.rgb[i * 3 + 2] * light, 255], i * 4);
    }
    sheet.getContext('2d')!.putImageData(image, (cx & 31) * 16, (cz & 31) * 16);
  }
  draw(ctx: CanvasRenderingContext2D, { x, z, zoom }: View, w: number, h: number) {
    ctx.imageSmoothingEnabled = zoom < 1;
    for (const [key, sheet] of this.sheets) {
      const [rx, rz] = key.split(',').map(Number), px = Math.round((rx * 512 - x) * zoom + w / 2), py = Math.round((rz * 512 - z) * zoom + h / 2), ex = Math.round(((rx + 1) * 512 - x) * zoom + w / 2), ey = Math.round(((rz + 1) * 512 - z) * zoom + h / 2);
      if (ex > 0 && ey > 0 && px < w && py < h) ctx.drawImage(sheet, px, py, ex - px, ey - py);
    }
  }
  /** Stücke der Auswahl, null, solange welche fehlen. */
  within(a: Area): [number, number, Tile][] | null {
    const out: [number, number, Tile][] = [];
    for (let z = a.z0 >> 4; z <= a.z1 >> 4; z++) for (let x = a.x0 >> 4; x <= a.x1 >> 4; x++) {
      const t = this.tiles.get(`${x},${z}`);
      if (t === undefined && this.level.has(this.dim, x, z)) return null;
      if (t) out.push([x, z, t]);
    }
    return out;
  }
}

const around = (x: number, z: number): Area => ({ x0: Math.floor(x) - START / 2, z0: Math.floor(z) - START / 2, x1: Math.floor(x) + START / 2 - 1, z1: Math.floor(z) + START / 2 - 1 });

export function WorldDialog() {
  const { open, level, info } = useWorlds(), ref = useRef<HTMLDialogElement>(null), working = useRef(false);
  useEffect(() => { if (open) { if (!ref.current?.open) ref.current?.showModal(); } else ref.current?.close(); }, [open]);
  return (
    <dialog ref={ref} className="gallery world" aria-label="Minecraft-Welt" onClose={closeWorlds} onCancel={(e) => { if (working.current) e.preventDefault(); }}>
      {open && (level && info ? <AreaPicker key={level.files.name} level={level} info={info} working={working} /> : <WorldList />)}
    </dialog>
  );
}

function WorldList() {
  const { worlds, busy } = useWorlds();
  return (
    <div className="gallery-body">
      <header><h2>Minecraft-Welt importieren</h2><button onClick={closeWorlds}>Schließen</button></header>
      <div className="gallery-tools">
        <button onClick={() => void pickWorldFolder()} disabled={busy}>Weltordner wählen …</button>
        <button onClick={() => void pickWorldZip()} disabled={busy}>Welt als ZIP wählen …</button>
      </div>
      <p className="note">Java Edition ab Version 1.8. Die Welt wird nur gelesen, nie verändert. Ist sie gerade geöffnet, speichere sie vorher mit Esc.</p>
      <div className="world-list">
        {worlds.map((w, i) => (
          <button key={i} disabled={busy} onClick={() => void openWorld(w)}><strong>{w.name}</strong><span className="muted">{w.at ? `${new Date(w.at).toLocaleDateString('de-DE')} · ` : ''}{w.place}</span></button>
        ))}
        {busy && <p className="note">Wird geladen …</p>}
        {!busy && !worlds.length && <p className="note">Wähle den Ordner einer Welt, zum Beispiel aus „.minecraft/saves“, oder ziehe ihn auf das Fenster.</p>}
      </div>
    </div>
  );
}

function AreaPicker({ level, info, working }: { level: Level; info: WorldInfo; working: { current: boolean } }) {
  const home = level.dimensions.find((d) => d.id === (info.player?.dimension ?? 'minecraft:overworld')) ?? level.dimensions[0];
  const startOf = (d: Dimension): [number, number] => {
    if (info.player?.dimension === d.id) return [info.player.pos[0], info.player.pos[2]];
    const spawn = d.id === 'minecraft:overworld' && info.spawn;
    if (spawn && level.has(d, Math.floor(spawn[0]) >> 4, Math.floor(spawn[2]) >> 4)) return [spawn[0], spawn[2]];
    // Ohne bekannten Ort beginnt die Karte in der Datei, die der Mitte am nächsten liegt.
    const [x, z] = [...d.region.keys()].map((k) => k.split('.').map(Number)).sort((a, b) => Math.hypot(a[0] + 0.5, a[1] + 0.5) - Math.hypot(b[0] + 0.5, b[1] + 0.5))[0];
    return [x * 512 + 256, z * 512 + 256];
  };
  const [dim, setDim] = useState(home), [area, setArea] = useState<Area>(() => around(...startOf(home))), [view, setView] = useState<View>(() => { const [x, z] = startOf(home); return { x, z, zoom: 3 }; });
  const [own, setOwn] = useState<[number, number] | null>(null), [caves, setCaves] = useState(true), [progress, setProgress] = useState<number | null>(null), [, redraw] = useState(0), [over, setOver] = useState<[number, number] | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null), [size, setSize] = useState<[number, number]>([0, 0]);
  const map = useMemo(() => new WorldMap(level, dim, () => redraw((n) => n + 1)), [level, dim]);
  useEffect(() => map.start(), [map]);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]));
    o.observe(canvas.current!);
    return () => o.disconnect();
  }, []);
  useEffect(() => { if (size[0]) map.look(view, ...size, area); }, [map, view, size, area]);
  useEffect(() => {
    // Liegt am Startpunkt noch kein Gelände, geht es zum nächsten Stück.
    let alive = true;
    const [x, z] = startOf(dim);
    void level.nearest(dim, x, z).then((at) => { if (alive && at && Math.hypot(at[0] - x, at[1] - z) > START / 2) jump(...at); });
    return () => { alive = false; };
  }, [dim]);
  const [w, h] = size, toScreen = (x: number, z: number) => [(x - view.x) * view.zoom + w / 2, (z - view.z) * view.zoom + h / 2];
  useEffect(() => {
    const c = canvas.current!, ratio = window.devicePixelRatio || 1;
    if (!w) return;
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#15171b';
    ctx.fillRect(0, 0, w, h);
    map.draw(ctx, view, w, h);
    const [x0, y0] = toScreen(area.x0, area.z0), [x1, y1] = toScreen(area.x1 + 1, area.z1 + 1);
    ctx.fillStyle = '#0008';
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.fill('evenodd');
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = '#3e90ff';
    for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) ctx.fillRect(x - 4, y - 4, 8, 8);
    const pin = (x: number, z: number, color: string, label: string) => {
      const [px, py] = toScreen(x, z);
      ctx.fillStyle = color; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(px, py, 5, 0, 7); ctx.fill(); ctx.stroke();
      ctx.font = '12px "Segoe UI", sans-serif'; ctx.lineWidth = 3; ctx.strokeText(label, px + 9, py + 4); ctx.fillStyle = '#fff'; ctx.fillText(label, px + 9, py + 4);
    };
    if (info.spawn && dim.id === 'minecraft:overworld') pin(info.spawn[0] + 0.5, info.spawn[2] + 0.5, '#ffc35c', 'Spawn');
    if (info.player?.dimension === dim.id) pin(info.player.pos[0], info.player.pos[2], '#23d400', 'Spieler');
  });

  const drag = useRef<{ kind: 'pan' | 'new' | 'move' | 'size'; x: number; y: number; view: View; area: Area; left: boolean; right: boolean; top: boolean; bottom: boolean } | null>(null);
  const spot = (e: { clientX: number; clientY: number }): [number, number, number, number] => { const r = canvas.current!.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top; return [(sx - w / 2) / view.zoom + view.x, (sy - h / 2) / view.zoom + view.z, sx, sy]; };
  const edges = (sx: number, sy: number) => {
    const [x0, y0] = toScreen(area.x0, area.z0), [x1, y1] = toScreen(area.x1 + 1, area.z1 + 1), near = (a: number, b: number) => Math.abs(a - b) <= NEAR, inX = sx > x0 - NEAR && sx < x1 + NEAR, inY = sy > y0 - NEAR && sy < y1 + NEAR;
    return { left: inY && near(sx, x0), right: inY && near(sx, x1), top: inX && near(sy, y0), bottom: inX && near(sy, y1), inside: sx > x0 && sx < x1 && sy > y0 && sy < y1 };
  };
  const limit = (from: number, to: number) => { const t = Math.max(from - WIDE + 1, Math.min(from + WIDE - 1, to)); return [Math.min(from, t), Math.max(from, t)]; };
  const change = (a: Area) => { setArea(a); if (!own) return; setOwn(null); };
  const down = (e: Press) => {
    const [x, z, sx, sy] = spot(e), at = edges(sx, sy), resize = at.left || at.right || at.top || at.bottom;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind: e.button ? 'pan' : resize ? 'size' : at.inside ? 'move' : 'new', x: e.button ? sx : x, y: e.button ? sy : z, view, area, ...at };
  };
  const move = (e: Press) => {
    const [x, z, sx, sy] = spot(e), d = drag.current;
    setOver([Math.floor(x), Math.floor(z)]);
    if (!d) { const at = edges(sx, sy), slope = (at.left && at.top) || (at.right && at.bottom) ? 'nwse-resize' : (at.right && at.top) || (at.left && at.bottom) ? 'nesw-resize' : null; canvas.current!.style.cursor = slope ?? (at.left || at.right ? 'ew-resize' : at.top || at.bottom ? 'ns-resize' : at.inside ? 'move' : 'crosshair'); return; }
    if (d.kind === 'pan') return setView({ ...d.view, x: d.view.x - (sx - d.x) / view.zoom, z: d.view.z - (sy - d.y) / view.zoom });
    const a = d.area, fx = Math.floor(x), fz = Math.floor(z);
    if (d.kind === 'move') { const mx = Math.round(x - d.x), mz = Math.round(z - d.y); return change({ x0: a.x0 + mx, x1: a.x1 + mx, z0: a.z0 + mz, z1: a.z1 + mz }); }
    if (d.kind === 'new') { if (Math.hypot(x - d.x, z - d.y) * view.zoom < 5) return; const [x0, x1] = limit(Math.floor(d.x), fx), [z0, z1] = limit(Math.floor(d.y), fz); return change({ x0, x1, z0, z1 }); }
    const [x0, x1] = d.left ? limit(a.x1, fx) : d.right ? limit(a.x0, fx) : [a.x0, a.x1], [z0, z1] = d.top ? limit(a.z1, fz) : d.bottom ? limit(a.z0, fz) : [a.z0, a.z1];
    change({ x0, x1, z0, z1 });
  };
  useEffect(() => {
    const c = canvas.current!, wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
      setView((v) => { const zoom = Math.min(16, Math.max(0.25, v.zoom * 1.2 ** -Math.sign(e.deltaY))); return { zoom, x: v.x + dx / v.zoom - dx / zoom, z: v.z + dy / v.zoom - dy / zoom }; });
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, []);

  const tiles = map.within(area), auto = tiles && heightsOf(tiles, area), heights = own ?? auto, wide = area.x1 - area.x0 + 1, deep = area.z1 - area.z0 + 1, busy = progress !== null;
  const jump = (x: number, z: number) => { change(around(x, z)); setView((v) => ({ ...v, x, z })); };
  const field = (label: string, value: number, set: (n: number) => void) => <NumberField label={label} value={value} step={1} min={-3e7} max={3e7} disabled={busy} onChange={(n) => set(Math.round(n))} />;
  const span = (lo: 'x0' | 'z0', hi: 'x1' | 'z1', name: string) => <Row label={name}><div className="world-span">
    {field(`${name} von`, area[lo], (n) => change({ ...area, [lo]: n, [hi]: Math.max(n, Math.min(area[hi], n + WIDE - 1)) }))}
    {field(`${name} bis`, area[hi], (n) => change({ ...area, [hi]: n, [lo]: Math.min(n, Math.max(area[lo], n - WIDE + 1)) }))}
  </div></Row>;
  const load = async () => {
    working.current = true;
    setProgress(0);
    try {
      let shown = 0;
      const regions = await readArea(level, dim, area, own, caves && !dim.roof, (p) => { if (performance.now() - shown > 80) { shown = performance.now(); setProgress(p); } });
      setProgress(1);
      await new Promise((r) => setTimeout(r, 60));
      const build = assemble(regions);
      if (build.biomes) { const looks = await level.ownBiomes(build.biomes.names); if (Object.keys(looks).length) build.biomes.own = looks; }
      await insertBuild(info.name, build);
      closeWorlds();
    } catch (e) { alert(`Der Bereich konnte nicht importiert werden.\n\n${e instanceof Error ? e.message : String(e)}`); }
    working.current = false;
    setProgress(null);
  };
  return (
    <div className="gallery-body">
      <header><h2>{info.name}</h2><div className="bar-part"><button disabled={busy} onClick={() => void showWorlds()}>Andere Welt</button><button disabled={busy} onClick={closeWorlds}>Schließen</button></div></header>
      <div className="world-body">
        <div className="world-map">
          <canvas ref={canvas} aria-label="Karte der Welt" onPointerDown={busy ? undefined : down} onPointerMove={busy ? undefined : move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setOver(null)} onContextMenu={(e) => e.preventDefault()} />
          <div className="hints"><span><kbd>Links ziehen</kbd> Bereich</span><span><kbd>Rechts ziehen</kbd> Karte verschieben</span><span><kbd>Mausrad</kbd> Zoom</span>{over && <span>X {over[0]} · Z {over[1]}</span>}</div>
        </div>
        <div className="world-side">
          {level.dimensions.length > 1 && <Row label="Dimension"><select aria-label="Dimension" value={dim.id} disabled={busy} onChange={(e) => { const d = level.dimensions.find((o) => o.id === e.target.value)!, [x, z] = startOf(d); setDim(d); change(around(x, z)); setView((v) => ({ ...v, x, z })); }}>{level.dimensions.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Row>}
          <div className="actions">
            {info.spawn && dim.id === 'minecraft:overworld' && <button disabled={busy} onClick={() => jump(info.spawn![0], info.spawn![2])}>Zum Spawn</button>}
            {info.player?.dimension === dim.id && <button disabled={busy} onClick={() => jump(info.player!.pos[0], info.player!.pos[2])}>Zum Spieler</button>}
          </div>
          {span('x0', 'x1', 'X')}
          {span('z0', 'z1', 'Z')}
          <Row label="Höhe"><div className="world-span">
            {heights ? <>
              {field('Höhe von', heights[0], (n) => setOwn([n, Math.max(n, Math.min(heights[1], n + MAX_COORD - 1))]))}
              {field('Höhe bis', heights[1], (n) => setOwn([Math.min(n, Math.max(heights[0], n - MAX_COORD + 1)), n]))}
            </> : <span className="muted">{tiles ? 'Hier ist nichts' : 'Karte lädt …'}</span>}
          </div></Row>
          <div className="actions"><button disabled={busy || !own} onClick={() => setOwn(null)}>Höhe automatisch</button></div>
          <Row label="Höhlen auffüllen"><input type="checkbox" className="switch" aria-label="Höhlen auffüllen" checked={caves && !dim.roof} disabled={busy || dim.roof} onChange={(e) => setCaves(e.target.checked)} /></Row>
          <p className="note">Höhlen, die man von oben nicht sieht, werden massiv. Das spart viele Blöcke. Für Räume unter der Erde ausschalten.</p>
          <p className="world-size"><strong>{wide} × {heights ? heights[1] - heights[0] + 1 : '…'} × {deep}</strong> Blöcke</p>
          {wide * deep > 40000 && <p className="note">Große Bereiche brauchen länger und machen die Ansicht langsamer. Passt einer nicht, nimm weniger oder beginne weiter oben.</p>}
          {map.error && <p className="note">{map.error}</p>}
          <button className="primary" disabled={busy || (!!tiles && !heights)} onClick={() => void load()}>{busy ? (progress! < 1 ? `Lädt … ${Math.round(progress! * 100)} %` : 'Wird gebaut …') : 'Bereich importieren'}</button>
        </div>
      </div>
    </div>
  );
}

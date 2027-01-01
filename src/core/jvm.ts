/**
 * Führt einzelne Methoden aus den Klassen der eigenen Minecraft-Datei aus. Die Körperformen der Tiere stehen dort nur als Programmcode.
 * Es gibt keinen Zugang nach außen: Alles, was nicht aus der Datei kommt, ist hier nachgebaut oder liefert nur ein leeres Ergebnis.
 */
export type Val = unknown;
export class Dbl { constructor(readonly d: number) {} }
/** Steht für alles, was für die Formen keine Rolle spielt. Jeder Aufruf daran liefert wieder nur das. */
export class Blank { note = ''; constructor(readonly of: string) {} }
export class JObject { readonly f: Record<string, Val> = {}; constructor(readonly c: Cls) {} }
export class JList { constructor(readonly a: Val[] = []) {} }
export class JMap { constructor(readonly m = new Map<Val, Val>()) {} }
export class JSet { constructor(readonly s = new Set<Val>()) {} }
class Box { constructor(public v: Val) {} }
class Lambda { constructor(readonly name: string, readonly run: (args: Val[]) => Run) {} }
class JClass { constructor(readonly name: string) {} }
export class Vec { constructor(public v: number[]) {} }
type Run = Generator<string, Val, Cls | null>;

interface Ref { owner: string; name: string; desc: string }
interface Method { name: string; desc: string; flags: number; code: Uint8Array | null; locals: number; args: string[] }
type Const = { t: number; v: Val };
export interface Cls { name: string; parent: string | null; faces: string[]; flags: number; fields: { name: string; desc: string; flags: number; value?: Val }[]; methods: Map<string, Method>; pool: Const[]; boots: { ref: number; args: number[] }[]; statics: Record<string, Val>; ready: boolean }

export const argsOf = (desc: string): string[] => desc.slice(1, desc.indexOf(')')).match(/\[*(?:[BCDFIJSZ]|L[^;]+;)/g) ?? [];

export function readClass(bytes: Uint8Array): Cls {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), pool: Const[] = [{ t: 0, v: null }];
  if (bytes.length < 24 || d.getUint32(0) !== 0xcafebabe) throw new Error('Keine Klasse');
  let p = 8;
  const u1 = () => d.getUint8(p++), u2 = () => { p += 2; return d.getUint16(p - 2); }, u4 = () => { p += 4; return d.getUint32(p - 4); };
  for (let n = u2(), i = 1; i < n; i++) {
    const t = u1();
    let v: Val;
    if (t === 1) { const l = u2(); v = new TextDecoder().decode(bytes.subarray(p, p + l)); p += l; }
    else if (t === 3) v = u4() | 0;
    else if (t === 4) { v = d.getFloat32(p); p += 4; }
    else if (t === 5) { v = d.getBigInt64(p); p += 8; }
    else if (t === 6) { v = new Dbl(d.getFloat64(p)); p += 8; }
    else if (t === 15) v = [u1(), u2()];
    else if (t === 7 || t === 8 || t === 16 || t === 19 || t === 20) v = u2();
    else v = [u2(), u2()];
    pool.push({ t, v });
    if (t === 5 || t === 6) { pool.push({ t: 0, v: null }); i++; }
  }
  const text = (i: number) => pool[i].v as string, cls = (i: number) => (i ? text(pool[i].v as number) : null);
  const flags = u2(), name = cls(u2())!, parent = cls(u2()), faces = Array.from({ length: u2() }, () => cls(u2())!), fields: Cls['fields'] = [], methods = new Map<string, Method>();
  let boots: Cls['boots'] = [];
  const attrs = (visit: (name: string, end: number) => void) => { for (let n = u2(); n > 0; n--) { const a = text(u2()), end = u4() + p; visit(a, end); p = end; } };
  for (let n = u2(); n > 0; n--) { const f: Cls['fields'][number] = { flags: u2(), name: text(u2()), desc: text(u2()) }; attrs((a) => { if (a === 'ConstantValue') { const c = pool[u2()]; f.value = c.t === 8 ? text(c.v as number) : c.v; } }); fields.push(f); }
  for (let n = u2(); n > 0; n--) {
    const m: Method = { flags: u2(), name: text(u2()), desc: text(u2()), code: null, locals: 0, args: [] };
    m.args = argsOf(m.desc);
    attrs((a) => { if (a === 'Code') { u2(); m.locals = u2(); const l = u4(); m.code = bytes.subarray(p, p + l); } });
    methods.set(m.name + m.desc, m);
  }
  attrs((a) => { if (a === 'BootstrapMethods') boots = Array.from({ length: u2() }, () => ({ ref: u2(), args: Array.from({ length: u2() }, u2) })); });
  return { name, parent, faces, flags, fields, methods, pool, boots, statics: {}, ready: false };
}

const usual = (desc: string): Val => (/^[BCISZF]/.test(desc) ? 0 : desc[0] === 'J' ? 0n : desc[0] === 'D' ? new Dbl(0) : null);
const num = (v: Val): number => (v instanceof Dbl ? v.d : typeof v === 'bigint' ? Number(v) : typeof v === 'number' ? v : 0);
const many = (v: Val): Val[] => (v instanceof JList ? v.a : v instanceof JSet ? [...v.s] : v instanceof JMap ? [...v.m] : Array.isArray(v) ? v : ArrayBuffer.isView(v) ? Array.from(v as unknown as number[]) : []);
const int = (v: number) => (Number.isNaN(v) ? 0 : v >= 2147483647 ? 2147483647 : v <= -2147483648 ? -2147483648 : Math.trunc(v));
const MAX_STEPS = 60e6;

export class Machine {
  private readonly classes = new Map<string, Cls | null>();
  private readonly bytes = new Map<string, Promise<Uint8Array | null>>();
  private steps = 0;
  /** Aufrufe, die hier nichts bewirken; nützlich zum Nachsehen. */
  readonly missing = new Map<string, number>();
  constructor(private readonly load: (name: string) => Promise<Uint8Array | null>, private readonly outside: (name: string) => boolean = () => false) {}

  private async drive(run: Run): Promise<Val> {
    let r = run.next();
    while (!r.done) r = run.next(await this.fetch(r.value));
    return r.value;
  }
  private async fetch(name: string): Promise<Cls | null> {
    if (!this.classes.has(name)) {
      const b = await this.ahead(name), c = b && readClass(b);
      this.bytes.delete(name);
      this.classes.set(name, c);
      // Was die Klasse erwähnt, gleich mit laden: einzeln nacheinander läge zwischen zwei Klassen immer ein gezeichnetes Bild.
      if (c) for (const { t, v } of c.pool) if (t === 7) { const other = c.pool[v as number].v as string; if (other[0] !== '[' && !this.classes.has(other)) void this.ahead(other).catch(() => {}); }
    }
    return this.classes.get(name)!;
  }
  private ahead(name: string) {
    let b = this.bytes.get(name);
    if (!b) this.bytes.set(name, (b = this.outside(name) ? Promise.resolve(null) : this.load(name)));
    return b;
  }
  call(owner: string, name: string, desc: string, args: Val[]): Promise<Val> { this.steps = 0; return this.drive(this.start(owner, name, desc, args)); }
  make(owner: string, desc: string, args: Val[]): Promise<Val> {
    this.steps = 0;
    const self = this;
    return this.drive((function* (): Run { const c = yield* self.cls(owner); if (!c) throw new Error(owner); yield* self.init(c); const o = yield* self.create(c); yield* self.invoke(c, c.methods.get(`<init>${desc}`)!, [o, ...args]); return o; })());
  }
  virtual(o: JObject, name: string, desc: string, args: Val[]): Promise<Val> { this.steps = 0; return this.drive(this.dispatch({ owner: o.c.name, name, desc }, [o, ...args], false)); }
  /** Konstante einer Aufzählung */
  constantOf(owner: string, name: string): Promise<Val> { const self = this; return this.drive((function* (): Run { const c = yield* self.cls(owner); if (c) yield* self.init(c); return c?.statics[name] ?? null; })()); }
  classOf(name: string): Promise<Cls | null> { return this.fetch(name); }

  private *cls(name: string): Generator<string, Cls | null, Cls | null> { const c = this.classes.get(name); return c !== undefined ? c : yield name; }
  private *start(owner: string, name: string, desc: string, args: Val[]): Run { const c = yield* this.cls(owner); if (!c) throw new Error(owner); return yield* this.invokeStatic({ owner, name, desc }, args); }
  private *init(c: Cls): Run {
    if (c.ready) return null;
    c.ready = true;
    for (const f of c.fields) if (f.flags & 8) c.statics[f.name] = f.value ?? usual(f.desc);
    if (c.parent) { const p = yield* this.cls(c.parent); if (p) yield* this.init(p); }
    const m = c.methods.get('<clinit>()V');
    // Was eine Klasse sonst noch vorbereitet, darf scheitern; gebraucht werden nur die Formen.
    if (m) try { yield* this.invoke(c, m, []); } catch (e) { if (this.steps > MAX_STEPS) throw e; this.missing.set(`${c.name}: ${e instanceof Error ? e.message : ''}`, 1); }
    return null;
  }
  private *create(c: Cls): Generator<string, JObject, Cls | null> {
    const o = new JObject(c);
    for (let k: Cls | null = c; k; k = k.parent ? yield* this.cls(k.parent) : null) for (const f of k.fields) if (!(f.flags & 8)) o.f[f.name] ??= usual(f.desc);
    return o;
  }
  /** Sucht eine Methode in der Klasse, ihren Eltern und Schnittstellen. */
  private *find(c: Cls | null, key: string): Generator<string, [Cls, Method] | null, Cls | null> {
    for (let k = c; k; k = k.parent ? yield* this.cls(k.parent) : null) { const m = k.methods.get(key); if (m && (m.code || m.flags & 0x100)) return [k, m]; }
    for (let k = c; k; k = k.parent ? yield* this.cls(k.parent) : null) for (const f of k.faces) { const hit: [Cls, Method] | null = yield* this.find(yield* this.cls(f), key); if (hit) return hit; }
    return null;
  }
  private *is(v: Val, name: string): Generator<string, boolean, Cls | null> {
    if (v === null || v === undefined) return false;
    if (name[0] === '[') return Array.isArray(v) || ArrayBuffer.isView(v);
    if (v instanceof JObject) {
      const seen = [v.c.name];
      while (seen.length) { const n = seen.pop()!; if (n === name) return true; const c = yield* this.cls(n); if (c) seen.push(...(c.parent ? [c.parent] : []), ...c.faces); }
      return name === 'java/lang/Object';
    }
    if (typeof v === 'string') return /String|CharSequence|Object|Comparable/.test(name);
    if (v instanceof JList) return /List|Collection|Iterable|Object/.test(name);
    if (v instanceof JMap) return /Map|Object/.test(name);
    return !(v instanceof Blank);
  }
  private *invokeStatic(r: Ref, args: Val[]): Run {
    const c = yield* this.cls(r.owner);
    if (c) { yield* this.init(c); const hit = yield* this.find(c, r.name + r.desc); if (hit) return yield* this.invoke(hit[0], hit[1], args); }
    return yield* this.native(r, args, true);
  }
  private *dispatch(r: Ref, args: Val[], special: boolean): Run {
    const self = args[0], c = special ? yield* this.cls(r.owner) : self instanceof JObject ? self.c : null;
    if (self === null || self === undefined) throw new Error(`Leeres Ziel bei ${r.owner}.${r.name}`);
    if (c) { const hit = yield* this.find(c, r.name + r.desc); if (hit) return yield* this.invoke(hit[0], hit[1], args); }
    if (self instanceof Lambda) { const own = yield* this.find(yield* this.cls(r.owner), r.name + r.desc); if (own && r.name !== self.name) return yield* this.invoke(own[0], own[1], args); }
    return yield* this.native(r, args, false);
  }
  /** Ruft eine übergebene Funktion auf, gleich ob sie aus der Datei stammt oder nachgebaut ist. */
  private *fn(f: Val, args: Val[]): Run {
    if (f instanceof Lambda) return yield* f.run(args);
    if (f instanceof JObject) for (let k: Cls | null = f.c; k; k = k.parent ? yield* this.cls(k.parent) : null) for (const m of k.methods.values()) if (m.code && /^(apply|accept|test|get|applyAs\w+|run|compare)$/.test(m.name) && m.args.length === args.length) return yield* this.invoke(k, m, [f, ...args]);
    return new Blank('Funktion');
  }

  private *native(r: Ref, a: Val[], fixed: boolean): Run {
    const { owner, name } = r, short = owner.slice(owner.lastIndexOf('/') + 1), [s, x, y, z] = a, back = r.desc.slice(r.desc.indexOf(')') + 1);
    const same = (v: Val, w: Val) => v === w || (v instanceof Dbl && w instanceof Dbl && v.d === w.d) || (v instanceof JObject && w instanceof JObject && v.c === w.c && v.c.parent === 'java/lang/Record' && Object.keys(v.f).every((k) => v.f[k] === w.f[k]));
    if (fixed) {
      switch (short) {
        case 'Math': case 'StrictMath': {
          const n = a.map(num), f = Math[name as 'sin'] as ((...n: number[]) => number) | undefined, v = name === 'toRadians' ? n[0] * Math.PI / 180 : name === 'toDegrees' ? n[0] * 180 / Math.PI : name === 'clamp' ? Math.min(Math.max(n[0], n[1]), n[2]) : name === 'floorMod' ? ((n[0] % n[1]) + n[1]) % n[1] : name === 'floorDiv' ? Math.floor(n[0] / n[1]) : name === 'fma' ? n[0] * n[1] + n[2] : name === 'signum' ? Math.sign(n[0]) : typeof f === 'function' ? f(...n) : 0;
          return back === 'D' ? new Dbl(v) : back === 'F' ? Math.fround(v) : back === 'J' ? BigInt(Math.round(v)) : Math.trunc(v);
        }
        case 'Integer': case 'Float': case 'Double': case 'Long': case 'Boolean': case 'Byte': case 'Short': case 'Character':
          if (name === 'valueOf') return typeof s === 'string' ? Number(s) : s;
          if (name === 'compare') return Math.sign(num(s) - num(x));
          if (name === 'max' || name === 'min') return Math[name](num(s), num(x));
          if (name === 'toString') return String(s instanceof Dbl ? s.d : s);
          if (name === 'parseInt') return parseInt(String(s), 10) | 0;
          if (name === 'intBitsToFloat') return new Float32Array(new Int32Array([num(s)]).buffer)[0];
          if (name === 'floatToIntBits' || name === 'floatToRawIntBits') return new Int32Array(new Float32Array([num(s)]).buffer)[0];
          break;
        case 'String': if (name === 'valueOf') return yield* this.text(s); break;
        case 'Objects':
          if (name.startsWith('requireNonNull')) return s ?? (name.endsWith('ElseGet') ? yield* this.fn(x, []) : name.endsWith('Else') ? x : new Blank('Objects'));
          if (name === 'equals') return same(s, x) ? 1 : 0;
          if (name === 'hash' || name === 'hashCode') return 0;
          break;
        case 'Optional': return new Box(name === 'empty' ? null : s);
        case 'Function': case 'UnaryOperator': if (name === 'identity') return new Lambda('apply', function* (v) { return v[0]; }); break;
        case 'Map': case 'ImmutableMap':
          if (name === 'of') { const m = new JMap(); for (let i = 0; i + 1 < a.length; i += 2) m.m.set(a[i], a[i + 1]); return m; }
          if (name === 'entry') return [s, x];
          if (name === 'ofEntries') return new JMap(new Map(many(s) as [Val, Val][]));
          if (name === 'copyOf') return new JMap(new Map((s as JMap).m));
          if (name.startsWith('builder')) return new JMap();
          break;
        case 'Maps': if (/^new/.test(name)) return new JMap(s instanceof JMap ? new Map(s.m) : new Map()); break;
        case 'Lists': if (/^new/.test(name)) return new JList([...many(s)]); break;
        case 'Sets': if (/^new/.test(name)) return new JSet(new Set(many(s))); if (name === 'immutableEnumSet') return new JSet(new Set(a.length > 1 ? [s, ...many(x)] : many(s))); break;
        case 'List': case 'ImmutableList': case 'Arrays':
          if (name === 'of' || name === 'asList') return new JList(a.length === 1 && Array.isArray(s) ? [...s] : a.flatMap((v, i) => (i === a.length - 1 && i > 0 && Array.isArray(v) ? v : [v])));
          if (name === 'copyOf' && short !== 'Arrays') return new JList([...many(s)]);
          if (name === 'builder') return new JList();
          if (name === 'stream') return new JList([...many(s)]);
          if (name === 'setAll') { for (let n = 0; n < (s as Val[]).length; n++) (s as Val[])[n] = yield* this.fn(x, [n]); return null; }
          if (name === 'fill') { (s as Val[]).fill(a[a.length - 1]); return null; }
          if (name.startsWith('copyOf')) return (s as Val[]).slice(name === 'copyOf' ? 0 : num(x), num(name === 'copyOf' ? x : y));
          break;
        case 'Collections':
          if (/^empty/.test(name)) return name === 'emptyMap' ? new JMap() : name === 'emptySet' ? new JSet() : new JList();
          if (/^unmodifiable/.test(name)) return s;
          if (name === 'reverse' && s instanceof JList) { s.a.reverse(); return null; }
          if (/^singleton/.test(name)) return name === 'singletonMap' ? new JMap(new Map([[s, x]])) : name === 'singleton' ? new JSet(new Set([s])) : new JList([s]);
          break;
        case 'Set': case 'ImmutableSet': case 'EnumSet': {
          const all = function* (this: Machine, v: Val): Generator<string, Val[], Cls | null> { const c = yield* this.cls((v as JClass).name); if (!c) return []; yield* this.init(c); return Object.values(c.statics).filter((e) => e instanceof JObject && e.c.parent !== 'java/lang/Object' && e.f.$n !== undefined); }.bind(this);
          if (name === 'allOf') return new JSet(new Set(yield* all(s)));
          if (name === 'noneOf' || (name === 'builder')) return new JSet();
          if (name === 'complementOf' && s instanceof JSet) { const first = [...s.s][0]; return new JSet(new Set(first instanceof JObject ? (yield* all(new JClass(first.c.name))).filter((v) => !s.s.has(v)) : [])); }
          if (name === 'of' || name === 'copyOf') return new JSet(new Set(a.flatMap((v) => (Array.isArray(v) || v instanceof JList || v instanceof JSet ? many(v) : [v]))));
          break;
        }
        case 'Stream': case 'Streams': case 'IntStream':
          if (name === 'of') return new JList(a.flatMap((v) => (Array.isArray(v) ? v : [v])));
          if (name === 'concat') return new JList(a.flatMap(many));
          if (name === 'empty') return new JList();
          if (name === 'range' || name === 'rangeClosed') return new JList(Array.from({ length: Math.max(0, num(x) - num(s) + (name === 'range' ? 0 : 1)) }, (_, i) => num(s) + i));
          break;
        case 'Comparator': case 'Map$Entry': if (/^comparing/.test(name)) { const self = this; return new Lambda('compare', function* (v) { const p = [yield* self.fn(s, [v[0]]), yield* self.fn(s, [v[1]])]; return typeof p[0] === 'string' ? (p[0] < String(p[1]) ? -1 : p[0] > String(p[1]) ? 1 : 0) : num(p[0]) - num(p[1]); }); } break;
        case 'Collectors': case 'ImmutableMapCollector': return new Lambda(name, function* () { return a; });
        case 'Enum': if (name === 'valueOf') { const c = yield* this.cls((s as JClass).name); if (c) { yield* this.init(c); return c.statics[String(x)] ?? null; } } break;
      }
      return this.blank(r, back);
    }
    if (name === '<init>') {
      if (s instanceof JObject && owner === 'java/lang/Enum') { s.f.$n = x; s.f.$o = y; }
      if (s instanceof JList && (x instanceof JList || x instanceof JSet)) s.a.push(...many(x));
      if (s instanceof JSet) for (const v of many(x)) s.s.add(v);
      if (s instanceof JMap && x instanceof JMap) for (const [k, v] of x.m) s.m.set(k, v);
      if (s instanceof Vec) s.v = a.length === 2 && x instanceof Vec ? [...x.v] : a.length === 2 ? s.v.map(() => num(x)) : a.length > 1 ? a.slice(1).map(num) : s.v;
      if (s instanceof Box) s.v = a.length > 1 ? x : s.v;
      if (s instanceof Blank && typeof x === 'string') s.note = x;
      return null;
    }
    if (name === 'getClass') return new JClass(s instanceof JObject ? s.c.name : 'java/lang/Object');
    if (name === 'equals') return same(s, x) ? 1 : 0;
    if (name === 'toString') return yield* this.text(s);
    if (s instanceof JObject) {
      if (name === 'ordinal') return s.f.$o; if (name === 'name') return s.f.$n; if (name === 'hashCode') return num(s.f.$o);
      if (name === 'compareTo') return num(s.f.$o) - num((x as JObject).f.$o);
      if (name === 'getDeclaringClass') return new JClass(s.c.name);
      if (name === 'clone') return s;
    }
    if (typeof s === 'number' || typeof s === 'bigint' || s instanceof Dbl) { if (name.endsWith('Value')) return back === 'D' ? new Dbl(num(s)) : back === 'J' ? BigInt(Math.trunc(num(s))) : back === 'I' ? int(num(s)) : back === 'F' ? Math.fround(num(s)) : num(s); if (name === 'hashCode') return int(num(s)); }
    if (typeof s === 'string') {
      switch (name) {
        case 'length': return s.length; case 'isEmpty': return s ? 0 : 1; case 'charAt': return s.charCodeAt(num(x)); case 'concat': return s + String(x);
        case 'indexOf': return s.indexOf(typeof x === 'number' ? String.fromCharCode(x) : String(x)); case 'substring': return s.substring(num(x), a.length > 2 ? num(y) : undefined);
        case 'startsWith': return s.startsWith(String(x)) ? 1 : 0; case 'endsWith': return s.endsWith(String(x)) ? 1 : 0; case 'contains': return s.includes(String(x)) ? 1 : 0;
        case 'toLowerCase': return s.toLowerCase(); case 'toUpperCase': return s.toUpperCase(); case 'hashCode': { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; }
        case 'replace': return s.split(typeof x === 'number' ? String.fromCharCode(x) : String(x)).join(typeof y === 'number' ? String.fromCharCode(y) : String(y)); case 'formatted': return s;
      }
    }
    if ((Array.isArray(s) || ArrayBuffer.isView(s)) && name === 'clone') return (s as Val[]).slice();
    if (Array.isArray(s) && (name === 'getKey' || name === 'getValue')) return s[name === 'getKey' ? 0 : 1];
    if (s instanceof Box) switch (name) {
      case 'isPresent': return s.v === null ? 0 : 1; case 'isEmpty': return s.v === null ? 1 : 0; case 'orElse': return s.v ?? x; case 'get': case 'orElseThrow': case 'getValue': return s.v; case 'set': case 'setValue': s.v = x; return null; case 'compareAndSet': s.v = y; return 1;
      case 'orElseGet': return s.v ?? (yield* this.fn(x, [])); case 'map': return new Box(s.v === null ? null : yield* this.fn(x, [s.v])); case 'ifPresent': if (s.v !== null) yield* this.fn(x, [s.v]); return null;
    }
    if (s instanceof JMap) switch (name) {
      case 'put': { const old = s.m.get(x) ?? null; s.m.set(x, y); return /Builder$/.test(owner) ? s : old; } case 'get': return s.m.get(x) ?? null; case 'getOrDefault': return s.m.get(x) ?? y;
      case 'containsKey': return s.m.has(x) ? 1 : 0; case 'remove': { const old = s.m.get(x) ?? null; s.m.delete(x); return old; } case 'size': return s.m.size; case 'isEmpty': return s.m.size ? 0 : 1; case 'clear': s.m.clear(); return null;
      case 'putAll': for (const [k, v] of many(x) as [Val, Val][]) s.m.set(k, v); return /Builder$/.test(owner) ? s : null; case 'putIfAbsent': { const old = s.m.get(x) ?? null; if (old === null) s.m.set(x, y); return old; }
      case 'build': case 'buildOrThrow': case 'buildKeepingLast': return s; case 'keySet': return new JSet(new Set(s.m.keys())); case 'values': return new JList([...s.m.values()]); case 'entrySet': return new JList([...s.m]);
      case 'forEach': for (const [k, v] of [...s.m]) yield* this.fn(x, [k, v]); return null; case 'computeIfAbsent': { let v = s.m.get(x); if (v === undefined) s.m.set(x, (v = yield* this.fn(y, [x]))); return v; }
    }
    if (s instanceof JSet) switch (name) {
      case 'contains': return s.s.has(x) ? 1 : 0; case 'add': { const was = s.s.has(x); s.s.add(x); return /Builder$/.test(owner) ? s : was ? 0 : 1; } case 'remove': return s.s.delete(x) ? 1 : 0; case 'size': return s.s.size; case 'isEmpty': return s.s.size ? 0 : 1; case 'build': return s;
      case 'addAll': for (const v of many(x)) s.s.add(v); return 1;
    }
    if (s instanceof JList) switch (name) {
      case 'add': if (a.length > 2) { s.a.splice(num(x), 0, y); return null; } s.a.push(x); return back === 'Z' ? 1 : s; case 'get': return s.a[num(x)] ?? null; case 'set': { const old = s.a[num(x)]; s.a[num(x)] = y; return old; } case 'size': return s.a.length; case 'isEmpty': return s.a.length ? 0 : 1; case 'build': return s;
      case 'getFirst': return s.a[0]; case 'getLast': return s.a[s.a.length - 1]; case 'addAll': s.a.push(...many(x)); return back === 'Z' ? 1 : s; case 'clear': s.a.length = 0; return null; case 'contains': return s.a.includes(x) ? 1 : 0;
      case 'hasNext': return s.a.length ? 1 : 0; case 'next': return s.a.shift() ?? null;
    }
    if (s instanceof JList || s instanceof JSet) {
      const l = many(s);
      switch (name) {
        case 'iterator': case 'listIterator': case 'stream': case 'boxed': case 'sequential': case 'parallelStream': return new JList([...l]); case 'toList': return new JList([...l]); case 'distinct': return new JList([...new Set(l)]); case 'count': return BigInt(l.length);
        case 'toArray': return [...l]; case 'forEach': for (const v of l) yield* this.fn(x, [v]); return null; case 'limit': return new JList(l.slice(0, num(x))); case 'skip': return new JList(l.slice(num(x)));
        case 'sum': return l.reduce<number>((n, v) => n + num(v), 0);
        case 'map': case 'mapToObj': case 'mapToInt': case 'flatMap': { const out: Val[] = []; for (const v of l) { const w = yield* this.fn(x, [v]); if (name === 'flatMap') out.push(...many(w)); else out.push(w); } return new JList(out); }
        case 'filter': case 'removeIf': case 'anyMatch': case 'allMatch': case 'noneMatch': { const hit: Val[] = []; for (const v of l) if (num(yield* this.fn(x, [v]))) hit.push(v); if (name === 'filter') return new JList(hit); if (name === 'removeIf') { if (s instanceof JList) s.a.splice(0, s.a.length, ...l.filter((v) => !hit.includes(v))); else for (const v of hit) s.s.delete(v); return hit.length ? 1 : 0; } return (name === 'anyMatch' ? hit.length > 0 : name === 'noneMatch' ? !hit.length : hit.length === l.length) ? 1 : 0; }
        case 'sorted': case 'sort': {
          const out: Val[] = [];
          for (const v of l) { let k = out.length; while (k > 0 && (x ? num(yield* this.fn(x, [out[k - 1], v])) : num(out[k - 1]) - num(v)) > 0) k--; out.splice(k, 0, v); }
          if (name === 'sorted') return new JList(out); if (s instanceof JList) s.a.splice(0, s.a.length, ...out); return null;
        }
        case 'findFirst': case 'findAny': return new Box(l[0] ?? null);
        case 'collect': {
          if (!(x instanceof Lambda)) return s;
          const c = (yield* x.run([])) as Val[];
          if (/Map$/.test(x.name) && c.length > 1) { const m = new JMap(); for (const v of l) m.m.set(yield* this.fn(c[0], [v]), yield* this.fn(c[1], [v])); return m; }
          return /Set$/.test(x.name) ? new JSet(new Set(l)) : x.name === 'joining' ? l.join(String(c[0] ?? '')) : new JList([...l]);
        }
      }
    }
    if (s instanceof Lambda) {
      if (name === 'andThen') return new Lambda(s.name, (v) => this.both(s, x, v)); if (name === 'compose') return new Lambda(s.name, (v) => this.both(x, s, v));
      return yield* s.run(a.slice(1));
    }
    if (s instanceof JClass) { if (/Name$/.test(name)) return s.name.replace(/\//g, '.'); if (name === 'getEnumConstants') { const c = yield* this.cls(s.name); if (c) { yield* this.init(c); return Object.values(c.statics).filter((e) => e instanceof JObject && e.f.$n !== undefined); } } if (name === 'desiredAssertionStatus') return 0; }
    if (s instanceof Vec) {
      // Wie in JOML: steht am Ende ein weiterer Vektor, kommt das Ergebnis dort hinein.
      const args = a.slice(1), dest = args.length > 1 && args[args.length - 1] instanceof Vec ? args.pop() as Vec : s, i = 'xyzw'.indexOf(name), w = x instanceof Vec ? x.v : args.map(num), k = w.length === 1 ? s.v.map(() => w[0]) : w;
      const into = (v: number[]) => { dest.v = v.map(Math.fround); return dest; };
      if (i >= 0) return s.v[i]; if (name === 'set') { s.v = k.slice(0, s.v.length); return s; }
      if (name === 'add') return into(s.v.map((v, n) => v + k[n])); if (name === 'sub') return into(s.v.map((v, n) => v - k[n])); if (name === 'mul') return into(s.v.map((v, n) => v * k[n])); if (name === 'div') return into(s.v.map((v, n) => v / k[n]));
      if (name === 'lerp' && x instanceof Vec) { const t = num(args[1]); return into(s.v.map((v, n) => v + (x.v[n] - v) * t)); }
      if (name === 'negate') return into(s.v.map((v) => -v)); if (name === 'length') return Math.hypot(...s.v);
    }
    if (owner.endsWith('StringBuilder') && s instanceof Blank) return new Blank('StringBuilder');
    if (short === 'Random' || short === 'RandomSource') return back === 'F' ? 0.5 : usual(back);
    void z;
    return this.blank(r, back);
  }
  private *both(f: Val, g: Val, v: Val[]): Run { return yield* this.fn(g, [yield* this.fn(f, v)]); }
  private blank(r: Ref, back: string): Val { const k = `${r.owner}.${r.name}`; this.missing.set(k, (this.missing.get(k) ?? 0) + 1); return back === 'V' ? null : /^[L[]/.test(back) ? new Blank(k) : usual(back); }
  private *text(v: Val): Generator<string, string, Cls | null> {
    if (v instanceof JObject) { const hit = yield* this.find(v.c, 'toString()Ljava/lang/String;'); return hit ? String(yield* this.invoke(hit[0], hit[1], [v])) : String(v.f.$n ?? v.c.name); }
    return v instanceof Dbl ? String(v.d) : v instanceof JClass ? v.name : v instanceof Blank ? v.of : String(v);
  }
  private fresh(name: string): Val {
    const s = name.slice(name.lastIndexOf('/') + 1);
    if (/^org\/joml\//.test(name)) return new Vec(/^Vector2/.test(s) ? [0, 0] : /^Vector3/.test(s) ? [0, 0, 0] : [0, 0, 0, s === 'Quaternionf' ? 1 : 0]);
    if (/Map$|MapBuilder$/.test(s)) return new JMap(); if (/Set$/.test(s)) return new JSet(); if (/List$|Deque$/.test(s)) return new JList(); if (/^Atomic|^Mutable/.test(s)) return new Box(0);
    return new Blank(name);
  }

  private ref(c: Cls, i: number): Ref {
    const [o, n] = c.pool[i].v as number[], [name, desc] = c.pool[n].v as number[], t = (k: number) => c.pool[k].v as string;
    return { owner: c.pool[i].t === 18 ? '' : t(c.pool[o].v as number), name: t(name), desc: t(desc) };
  }
  private constant(c: Cls, i: number): Val { const k = c.pool[i], t = (n: Val) => c.pool[n as number].v as string; return k.t === 8 ? t(k.v) : k.t === 7 ? new JClass(t(k.v)) : k.t === 15 ? { kind: (k.v as number[])[0], ref: this.ref(c, (k.v as number[])[1]) } : k.t === 16 ? t(k.v) : k.v; }
  private *dynamic(c: Cls, i: number, args: Val[]): Run {
    const boot = c.boots[(c.pool[i].v as number[])[0]], r = this.ref(c, i), how = (this.constant(c, boot.ref) as { ref: Ref }).ref, rest = boot.args.map((k) => this.constant(c, k));
    if (how.owner.endsWith('LambdaMetafactory')) {
      const { kind, ref } = rest[1] as { kind: number; ref: Ref }, self = this;
      return new Lambda(r.name, function* (given) {
        const all = [...args, ...given];
        if (kind === 6) return yield* self.invokeStatic(ref, all);
        if (kind === 8) { const k = yield* self.cls(ref.owner); if (!k) { const o = self.fresh(ref.owner); yield* self.native(ref, [o, ...all], false); return o; } yield* self.init(k); const o = yield* self.create(k); yield* self.invoke(k, k.methods.get(ref.name + ref.desc)!, [o, ...all]); return o; }
        return yield* self.dispatch(ref, all, kind === 7);
      });
    }
    if (how.owner.endsWith('StringConcatFactory')) {
      let out = '', n = 0, k = 1;
      for (const ch of String(rest[0] ?? '\u0001'.repeat(args.length))) { if (ch === '\u0001') { const t = argsOf(r.desc)[n], v = args[n++]; out += t === 'Z' ? (v ? 'true' : 'false') : t === 'C' ? String.fromCharCode(num(v)) : yield* this.text(v); } else out += ch === '\u0002' ? yield* this.text(rest[k++]) : ch; }
      return out;
    }
    if (how.owner.endsWith('ObjectMethods')) return r.name === 'toString' ? Object.values((args[0] as JObject).f).map(String).join(':') : r.name === 'equals' ? yield* this.native({ owner: 'java/lang/Object', name: 'equals', desc: '(Ljava/lang/Object;)Z' }, args, false) : 0;
    if (how.owner.endsWith('SwitchBootstraps')) {
      const v = args[0];
      if (v === null) return -1;
      for (let k = num(args[1]); k < rest.length; k++) { const l = rest[k]; if (l instanceof JClass ? yield* this.is(v, l.name) : v instanceof JObject ? v.f.$n === l : v === l) return k; }
      return rest.length;
    }
    return this.blank({ ...r, owner: how.owner }, r.desc.slice(r.desc.indexOf(')') + 1));
  }

  private *invoke(c: Cls, m: Method, args: Val[]): Run {
    try { return yield* this.body(c, m, args); } catch (e) { (e as Error).message += ` < ${c.name}.${m.name}${m.desc}`; throw e; }
  }
  private *body(c: Cls, m: Method, args: Val[]): Run {
    const code = m.code;
    if (!code) return this.blank({ owner: c.name, name: m.name, desc: m.desc }, m.desc.slice(m.desc.indexOf(')') + 1));
    const local: Val[] = new Array<Val>(m.locals), st: Val[] = [], d = new DataView(code.buffer, code.byteOffset, code.byteLength);
    let n = 0;
    if (!(m.flags & 8)) { local[0] = args[0]; n = 1; }
    for (let i = 0, k = n; i < m.args.length; i++) { local[n] = args[k + i]; n += m.args[i] === 'J' || m.args[i] === 'D' ? 2 : 1; }
    const wideTop = (k = 1) => { const v = st[st.length - k]; return typeof v === 'bigint' || v instanceof Dbl; };
    const pop = () => st.pop(), pn = () => num(st.pop()), pl = () => st.pop() as bigint, push = (v: Val) => { st.push(v); };
    const arr = (t: number, l: number): Val => (t === 7 ? new Array<bigint>(l).fill(0n) : t === 6 ? Array.from({ length: l }, () => new Dbl(0)) : new Array<number>(l).fill(0));
    for (let p = 0; ;) {
      if (++this.steps > MAX_STEPS) throw new Error('Zu viele Schritte');
      const at = p, op = code[p++], s2 = () => { p += 2; return d.getInt16(p - 2); }, u2 = () => { p += 2; return d.getUint16(p - 2); }, jump = (yes: boolean) => { const o = s2(); if (yes) p = at + o; };
      if (op <= 1) { if (op) push(null); }
      else if (op <= 8) push(op - 3);
      else if (op <= 10) push(BigInt(op - 9));
      else if (op <= 13) push(op - 11);
      else if (op <= 15) push(new Dbl(op - 14));
      else if (op === 16) push(d.getInt8(p++));
      else if (op === 17) push(s2());
      else if (op <= 20) push(this.constant(c, op === 18 ? code[p++] : u2()));
      else if (op <= 25) push(local[code[p++]]);
      else if (op <= 45) push(local[(op - 26) & 3]);
      else if (op <= 53) { const i = pn(), a = pop() as Val[]; if (!a || i < 0 || i >= a.length) throw new Error(`Feldgrenze in ${c.name}.${m.name}`); push(a[i]); }
      else if (op <= 58) local[code[p++]] = pop();
      else if (op <= 78) local[(op - 59) & 3] = pop();
      else if (op <= 86) { const v = pop(), i = pn(), a = pop() as Val[]; if (!a || i < 0 || i >= a.length) throw new Error(`Feldgrenze in ${c.name}.${m.name}`); a[i] = v; }
      else switch (op) {
        case 87: pop(); break;
        case 88: if (!wideTop()) pop(); pop(); break;
        case 89: push(st[st.length - 1]); break;
        case 90: { const a = pop(), b = pop(); st.push(a, b, a); break; }
        case 91: { const a = pop(), b = pop(); if (typeof b === 'bigint' || b instanceof Dbl) st.push(a, b, a); else { const e = pop(); st.push(a, e, b, a); } break; }
        case 92: if (wideTop()) push(st[st.length - 1]); else st.push(st[st.length - 2], st[st.length - 1]); break;
        case 93: { if (wideTop()) { const a = pop(), b = pop(); st.push(a, b, a); } else { const a = pop(), b = pop(), e = pop(); st.push(b, a, e, b, a); } break; }
        case 94: { const a = pop(); if (typeof a === 'bigint' || a instanceof Dbl) { const b = pop(); if (typeof b === 'bigint' || b instanceof Dbl) st.push(a, b, a); else { const e = pop(); st.push(a, e, b, a); } } else { const b = pop(), e = pop(); if (typeof e === 'bigint' || e instanceof Dbl) st.push(b, a, e, b, a); else { const g = pop(); st.push(b, a, g, e, b, a); } } break; }
        case 95: { const a = pop(), b = pop(); st.push(a, b); break; }
        case 96: { const b = pn(); push((pn() + b) | 0); break; } case 100: { const b = pn(); push((pn() - b) | 0); break; } case 104: { const b = pn(); push(Math.imul(pn(), b)); break; }
        case 108: case 112: { const b = pn(), a = pn(); if (!b) throw new Error(`Division durch null in ${c.name}.${m.name}`); push(op === 108 ? (a / b) | 0 : a % b | 0); break; }
        case 97: { const b = pl(); push(BigInt.asIntN(64, pl() + b)); break; } case 101: { const b = pl(); push(BigInt.asIntN(64, pl() - b)); break; } case 105: { const b = pl(); push(BigInt.asIntN(64, pl() * b)); break; } case 109: { const b = pl(); push(pl() / b); break; } case 113: { const b = pl(); push(pl() % b); break; }
        case 98: { const b = pn(); push(Math.fround(pn() + b)); break; } case 102: { const b = pn(); push(Math.fround(pn() - b)); break; } case 106: { const b = pn(); push(Math.fround(pn() * b)); break; } case 110: { const b = pn(); push(Math.fround(pn() / b)); break; } case 114: { const b = pn(); push(Math.fround(pn() % b)); break; }
        case 99: { const b = pn(); push(new Dbl(pn() + b)); break; } case 103: { const b = pn(); push(new Dbl(pn() - b)); break; } case 107: { const b = pn(); push(new Dbl(pn() * b)); break; } case 111: { const b = pn(); push(new Dbl(pn() / b)); break; } case 115: { const b = pn(); push(new Dbl(pn() % b)); break; }
        case 116: push(-pn() | 0); break; case 117: push(-pl()); break; case 118: push(-pn()); break; case 119: push(new Dbl(-pn())); break;
        case 120: { const b = pn(); push(pn() << b); break; } case 122: { const b = pn(); push(pn() >> b); break; } case 124: { const b = pn(); push((pn() >>> b) | 0); break; }
        case 121: { const b = BigInt(pn() & 63); push(BigInt.asIntN(64, pl() << b)); break; } case 123: { const b = BigInt(pn() & 63); push(pl() >> b); break; } case 125: { const b = BigInt(pn() & 63); push(BigInt.asIntN(64, BigInt.asUintN(64, pl()) >> b)); break; }
        case 126: { const b = pn(); push(pn() & b); break; } case 128: { const b = pn(); push(pn() | b); break; } case 130: { const b = pn(); push(pn() ^ b); break; }
        case 127: { const b = pl(); push(pl() & b); break; } case 129: { const b = pl(); push(pl() | b); break; } case 131: { const b = pl(); push(pl() ^ b); break; }
        case 132: local[code[p]] = (num(local[code[p]]) + d.getInt8(p + 1)) | 0; p += 2; break;
        case 133: case 140: case 143: push(BigInt(Math.trunc(pn()) || 0)); break;
        case 134: case 137: case 144: push(Math.fround(pn())); break; case 135: case 138: case 141: push(new Dbl(pn())); break;
        case 136: push(Number(BigInt.asIntN(32, pl()))); break; case 139: case 142: push(int(pn())); break;
        case 145: push((pn() << 24) >> 24); break; case 146: push(pn() & 65535); break; case 147: push((pn() << 16) >> 16); break;
        case 148: { const b = pl(), a = pl(); push(a < b ? -1 : a > b ? 1 : 0); break; }
        case 149: case 150: case 151: case 152: { const b = pn(), a = pn(); push(a < b ? -1 : a > b ? 1 : a === b ? 0 : op & 1 ? -1 : 1); break; }
        case 153: jump(pn() === 0); break; case 154: jump(pn() !== 0); break; case 155: jump(pn() < 0); break; case 156: jump(pn() >= 0); break; case 157: jump(pn() > 0); break; case 158: jump(pn() <= 0); break;
        case 159: case 160: case 161: case 162: case 163: case 164: { const b = pn(), a = pn(); jump([a === b, a !== b, a < b, a >= b, a > b, a <= b][op - 159]); break; }
        case 165: { const b = pop(); jump(pop() === b); break; } case 166: { const b = pop(); jump(pop() !== b); break; }
        case 167: jump(true); break;
        case 170: { p = (at + 4) & ~3; const low = d.getInt32(p + 4), high = d.getInt32(p + 8), v = pn(); p = at + d.getInt32(v < low || v > high ? p : p + 12 + (v - low) * 4); break; }
        case 171: { p = (at + 4) & ~3; const v = pn(), l = d.getInt32(p + 4); let to = d.getInt32(p); for (let i = 0; i < l; i++) if (d.getInt32(p + 8 + i * 8) === v) to = d.getInt32(p + 12 + i * 8); p = at + to; break; }
        case 172: case 173: case 174: case 175: case 176: return pop();
        case 177: return null;
        case 178: case 179: {
          const r = this.ref(c, u2());
          let k = yield* this.cls(r.owner);
          const top = k;
          if (k) yield* this.init(k);
          while (k && !(r.name in k.statics && k.fields.some((f) => f.name === r.name && f.desc === r.desc))) { for (const f of k.faces) { const i: Cls | null = yield* this.cls(f); if (i) { yield* this.init(i); if (r.name in i.statics) { k = i; break; } } } if (k && r.name in k.statics) break; k = k!.parent ? yield* this.cls(k!.parent) : null; if (k) yield* this.init(k); }
          if (op === 179) { (k ?? top)!.statics[r.name] = pop(); break; }
          push(k ? k.statics[r.name] : r.desc === 'F' || r.desc === 'D' ? usual(r.desc) : new Blank(`${r.owner}.${r.name}`));
          break;
        }
        case 180: { const r = this.ref(c, u2()), o = pop(); if (o === null || o === undefined) throw new Error(`Leeres Ziel bei ${r.owner}.${r.name} in ${c.name}.${m.name}`); push(o instanceof JObject ? o.f[r.name] : o instanceof Vec && 'xyzw'.includes(r.name) ? o.v['xyzw'.indexOf(r.name)] : /^[L[]/.test(r.desc) ? new Blank(`${r.owner}.${r.name}`) : usual(r.desc)); break; }
        case 181: { const r = this.ref(c, u2()), v = pop(), o = pop(); if (o instanceof JObject) o.f[r.name] = v; else if (o instanceof Vec) o.v['xyzw'.indexOf(r.name)] = num(v); break; }
        case 182: case 183: case 184: case 185: {
          const r = this.ref(c, u2()); if (op === 185) p += 2;
          const count = argsOf(r.desc).length + (op === 184 ? 0 : 1), given = count ? st.splice(-count) : [];
          const v = op === 184 ? yield* this.invokeStatic(r, given) : yield* this.dispatch(r, given, op === 183);
          if (!r.desc.endsWith(')V')) push(v);
          break;
        }
        case 186: { const i = u2(); p += 2; const count = argsOf(this.ref(c, i).desc).length; push(yield* this.dynamic(c, i, count ? st.splice(-count) : [])); break; }
        case 187: { const name = (this.constant(c, u2()) as JClass).name, k = yield* this.cls(name); if (k) { yield* this.init(k); push(yield* this.create(k)); } else push(this.fresh(name)); break; }
        case 188: { const t = code[p++]; push(arr(t, Math.min(pn(), 1e6))); break; }
        case 189: u2(); push(new Array<Val>(Math.min(pn(), 1e6)).fill(null)); break;
        case 190: push((pop() as Val[] | null)?.length ?? 0); break;
        case 191: { const e = pop(); throw new Error(`Ausnahme ${e instanceof JObject ? e.c.name : e instanceof Blank ? `${e.of} ${e.note}` : ''} in ${c.name}.${m.name}`); }
        case 192: p += 2; break;
        case 193: { const name = (this.constant(c, u2()) as JClass).name; push((yield* this.is(pop(), name)) ? 1 : 0); break; }
        case 194: case 195: pop(); break;
        case 196: { const w = code[p++], i = u2(); if (w === 132) local[i] = (num(local[i]) + s2()) | 0; else if (w <= 25) push(local[i]); else local[i] = pop(); break; }
        case 197: { const desc = (this.constant(c, u2()) as JClass).name, l = code[p++], size = st.splice(-l).map(num), leaf = usual(desc.slice(desc.lastIndexOf('[') + 1)), make = (k: number): Val[] => Array.from({ length: size[k] }, () => (k + 1 < l ? make(k + 1) : desc.lastIndexOf('[') + 1 > l ? null : leaf)); push(make(0)); break; }
        case 198: jump(pop() === null); break; case 199: jump(pop() !== null); break;
        case 200: p = at + d.getInt32(p); break;
        default: throw new Error(`Unbekannter Befehl ${op}`);
      }
    }
  }
}

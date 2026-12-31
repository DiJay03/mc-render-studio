/** Liest NBT, das Dateiformat von Minecraft. Zahlen als number, 64-Bit-Listen als BigUint64Array. */
export type Nbt = number | bigint | string | Uint8Array | Int32Array | BigUint64Array | Nbt[] | { [key: string]: Nbt };
export type NbtObject = { [key: string]: Nbt };

export function parseNbt(bytes: Uint8Array): NbtObject {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), utf8 = new TextDecoder();
  let at = 0;
  const skip = (n: number) => { const from = at; if (n < 0 || at + n > bytes.length) throw new Error('Die Datei ist unvollständig.'); at += n; return from; };
  const text = () => { const n = view.getUint16(skip(2)); return utf8.decode(bytes.subarray(skip(n), at)); };
  const read = (type: number, depth: number): Nbt => {
    if (depth > 512) throw new Error('Die Datei ist beschädigt.');
    switch (type) {
      case 1: return view.getInt8(skip(1));
      case 2: return view.getInt16(skip(2));
      case 3: return view.getInt32(skip(4));
      case 4: return view.getBigInt64(skip(8));
      case 5: return view.getFloat32(skip(4));
      case 6: return view.getFloat64(skip(8));
      case 7: { const n = view.getInt32(skip(4)); return bytes.slice(skip(n), at); }
      case 8: return text();
      case 9: {
        const kind = bytes[skip(1)], n = view.getInt32(skip(4)), out: Nbt[] = [];
        if (kind === 0) return out;
        for (let i = 0; i < n; i++) out.push(read(kind, depth + 1));
        return out;
      }
      case 10: {
        const out: NbtObject = Object.create(null);
        for (;;) { const kind = bytes[skip(1)]; if (kind === 0) return out; const name = text(); out[name] = read(kind, depth + 1); }
      }
      case 11: { const n = view.getInt32(skip(4)), from = skip(n * 4); return Int32Array.from({ length: n }, (_, i) => view.getInt32(from + i * 4)); }
      case 12: { const n = view.getInt32(skip(4)), from = skip(n * 8), out = new BigUint64Array(n); for (let i = 0; i < n; i++) out[i] = view.getBigUint64(from + i * 8); return out; }
      default: throw new Error('Die Datei ist beschädigt.');
    }
  };
  if (bytes[0] !== 10) throw new Error('Das ist keine Minecraft-Datei.');
  at = 1;
  text();
  return read(10, 0) as NbtObject;
}

/** Entpackt gzip oder zlib, wenn die Datei gepackt ist. */
export async function unpack(bytes: Uint8Array): Promise<Uint8Array> {
  const format = bytes[0] === 0x1f && bytes[1] === 0x8b ? 'gzip' : bytes[0] === 0x78 ? 'deflate' : null;
  if (!format) return bytes;
  try {
    return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer());
  } catch { throw new Error('Die Datei ist beschädigt und lässt sich nicht entpacken.'); }
}

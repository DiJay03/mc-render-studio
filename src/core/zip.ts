/** Liest ZIP-Dateien, ohne alles auf einmal zu entpacken. */
export interface ZipEntry { method: number; at: number; packed: number; size: number }
const MAX_FILE = 64 * 1024 * 1024;

export function readZip(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), bad = () => new Error('Das ist keine lesbare ZIP-Datei.');
  // Das Verzeichnis steht hinten; danach kann nur noch ein Kommentar kommen.
  let end = bytes.length - 22;
  while (end >= 0 && end > bytes.length - 65558 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw bad();
  const count = view.getUint16(end + 10, true), out = new Map<string, ZipEntry>(), text = new TextDecoder();
  let p = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) throw bad();
    const name = view.getUint16(p + 28, true), more = view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    const path = text.decode(bytes.subarray(p + 46, p + 46 + name)).replace(/\\/g, '/');
    if (!path.endsWith('/')) out.set(path, { method: view.getUint16(p + 10, true), packed: view.getUint32(p + 20, true), size: view.getUint32(p + 24, true), at: view.getUint32(p + 42, true) });
    p += 46 + name + more;
  }
  return out;
}

export async function unzip(bytes: Uint8Array, e: ZipEntry, max = MAX_FILE): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), broken = () => new Error('Eine Datei im Pack ist beschädigt.');
  if (e.at + 30 > bytes.length || view.getUint32(e.at, true) !== 0x04034b50 || e.size > max) throw broken();
  const from = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true), data = bytes.subarray(from, from + e.packed);
  if (e.method === 0) return data;
  if (e.method !== 8) throw broken();
  const out = new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer().catch(() => { throw broken(); }));
  if (out.length !== e.size) throw broken();
  return out;
}

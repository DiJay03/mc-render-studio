/** Fester Zufall aus Koordinaten (0–1): gleiche Eingabe, gleiches Ergebnis, in jedem Browser. */
export function hash(x: number, y: number, z = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul((z | 0) + 11, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Weiche Hügel: verbindet die Zufallswerte ganzzahliger Punkte. */
export function smooth(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(x - ix), v = ease(y - iy), row = (dy: number) => hash(ix, iy + dy, seed) * (1 - u) + hash(ix + 1, iy + dy, seed) * u;
  return row(0) * (1 - v) + row(1) * v;
}

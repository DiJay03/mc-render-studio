import { expect, it } from 'vitest';

it('keine zwei Dateien, die Windows verwechselt: Groß- und Kleinschreibung zählt dort nicht', () => {
  // Ohne Endung, denn so stehen die Namen in den Importen.
  const names = Object.keys(import.meta.glob('../src/**/*.{ts,tsx}')).map((f) => f.replace(/\.tsx?$/, '').toLowerCase());
  expect(names.length).toBeGreaterThan(50);
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
});

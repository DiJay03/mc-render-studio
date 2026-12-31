import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Der Fenstertitel nennt die Version, dieselbe wie beim Update. */
const { version } = JSON.parse(readFileSync(new URL('./desktop/package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  plugins: [react(), { name: 'version', transformIndexHtml: (html) => html.replace(/<title>(.*?)<\/title>/, `<title>$1 ${version}</title>`) }],
  build: { chunkSizeWarningLimit: 2000 },
});

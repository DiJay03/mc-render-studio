import { cpSync, rmSync } from 'node:fs';
rmSync(new URL('app', import.meta.url), { recursive: true, force: true });
cpSync(new URL('../dist', import.meta.url), new URL('app', import.meta.url), { recursive: true });

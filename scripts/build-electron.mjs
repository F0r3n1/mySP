import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';

mkdirSync('dist-electron', { recursive: true });

await Promise.all([
  build({
    entryPoints: ['electron/main.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: 'dist-electron/main.cjs',
    external: ['electron'],
    sourcemap: true,
  }),
  build({
    entryPoints: ['electron/preload.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: 'dist-electron/preload.cjs',
    external: ['electron'],
    sourcemap: true,
  }),
]);

console.log('Electron main and preload built -> dist-electron/');

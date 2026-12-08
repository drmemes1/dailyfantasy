// Builds src/engine into one plain script, .stage/engine.js, that sets window.GrooEngine.
// It is a plain script (not a module) so it runs before the game script in index.html, which still uses page globals.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/engine/index.ts'), name: 'GrooEngine', formats: ['iife'], fileName: () => 'engine.js' },
  },
});

// Builds the Tesla layer (src/tesla) into .stage/tesla.js, which sets window.GrooTesla. index.html never lists it:
// GrooEngine.loadTesla() fetches it only when the teslaLink flag is on (docs/TESLA.md).
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/tesla/index.ts'), name: 'GrooTesla', formats: ['iife'], fileName: () => 'tesla.js' },
  },
});

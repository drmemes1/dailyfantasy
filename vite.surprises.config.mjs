// Builds the surprise layer (src/surprises) into .stage/surprises.js, which sets window.GrooSurprises. index.html never lists it:
// GrooEngine.loadSurprises() fetches it only when the surprises flag is on (docs/SURPRISES.md).
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/surprises/index.ts'), name: 'GrooSurprises', formats: ['iife'], fileName: () => 'surprises.js' },
  },
});

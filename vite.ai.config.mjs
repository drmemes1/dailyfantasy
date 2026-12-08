// Builds Juniper's AI layer (src/engine/ai) into .stage/ai.js, which sets window.GrooAi. index.html never lists it:
// GrooEngine.loadAi() fetches it only when the voiceAi flag is on, so cars without AI answers never download it.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/engine/ai/index.ts'), name: 'GrooAi', formats: ['iife'], fileName: () => 'ai.js' },
  },
});

// Builds src/voiceplay into .stage/voiceplay.js, which sets window.GrooVoicePlay. index.html never lists it: it is fetched only when needed
// (RULES.md section 2, Start-up code: it holds only what every trip needs in its first seconds).
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/voiceplay/index.ts'), name: 'GrooVoicePlay', formats: ['iife'], fileName: () => 'voiceplay.js' },
  },
});

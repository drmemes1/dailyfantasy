// Builds the on-device recognizer's main-thread half (src/hear) into .stage/hear.js, which sets window.GrooHear.
// index.html never lists it: GrooEngine.onDeviceSpeech() fetches it only when onDeviceListening is on (docs/LISTENING.md).
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/hear/index.ts'), name: 'GrooHear', formats: ['iife'], fileName: () => 'hear.js' },
  },
});

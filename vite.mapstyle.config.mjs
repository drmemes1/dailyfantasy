// Builds the sharper map (src/mapstyle) into .stage/mapstyle.js, which sets window.GrooMapStyle. index.html never lists it:
// map.js fetches it only when the map_style_v2 flag is on.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/mapstyle/index.ts'), name: 'GrooMapStyle', formats: ['iife'], fileName: () => 'mapstyle.js' },
  },
});

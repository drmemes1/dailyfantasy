// Builds src/screens (the parked screens, in React) into one plain script, .stage/screens.js, that sets window.GrooScreens.
// index.html never lists it: GrooEngine.loadScreens() fetches it the first time a parked screen is drawn (step F5, decision D1).
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/screens/index.tsx'), name: 'GrooScreens', formats: ['iife'], fileName: () => 'screens.js' },
  },
});

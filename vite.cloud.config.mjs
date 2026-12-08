// Builds src/backend/cloud into one plain script, .stage/cloud.js (F7). engine.js adds it to the page only when the
// cloudSync or devicePairing flag is on, so nobody else downloads the Supabase client.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2020',
    sourcemap: true,
    lib: { entry: resolve(import.meta.dirname, 'src/backend/cloud/main.ts'), name: 'GrooCloudBundle', formats: ['iife'], fileName: () => 'cloud.js' },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

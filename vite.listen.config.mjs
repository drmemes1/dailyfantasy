// Builds the on-device speech worker (src/listen/worker.ts) into .stage/listen-worker.js, an ES module worker.
// Nothing at start-up loads it: the tester page (and later the game, with onDeviceListening on) starts it when needed.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  // onnxruntime-web's runtime (.mjs and .wasm) stays a separate file in /vendor/ort/ (build.py copies it), not inlined.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'import', 'default'] },
  build: {
    outDir: '.stage',
    emptyOutDir: false,
    target: 'es2022',
    sourcemap: false,
    lib: { entry: resolve(import.meta.dirname, 'src/listen/worker.ts'), formats: ['es'], fileName: () => 'listen-worker.js' },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

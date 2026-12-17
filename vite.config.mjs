// Vite builds the pages (index.html, diagnostics.html, test.html) into public/, the folder Vercel serves.
// Scripts, data and Juniper's recordings are put in .stage/ by build.py and copied in as they are.
// Step F1 of docs/MIGRATION.md: the game is unchanged; engines written in TypeScript under src/ arrive from F2.
// account.html and admin.html (step F7) are separate pages; the Supabase client loads only there.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { minifySync } from 'rolldown/utils';

// Minify the game page's own script and front.js in the build only; the source in the repository keeps its comments.
// Script mode, top-level names untouched: book.js and the page's onclick handlers use the page's globals.
const MIN = { module: false, compress: { target: 'es2020' }, mangle: { toplevel: false } };
const min = (name, code) => {
  const r = minifySync(name, code, MIN);
  if (r.errors?.length) throw new Error(`${name}: ${r.errors[0].message}`);
  return r.code;
};
const minifyGame = {
  name: 'groo-minify-game',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html, ctx) => ctx.path === '/index.html'
      ? html.replace(/<script>([\s\S]*?)<\/script>/g, (_, js) => `<script>${min('index.inline.js', js)}</script>`)
      : html,
  },
  closeBundle() {
    for (const name of ['front.js', 'tiles.js', 'cars.js', 'book.js', 'map.js']) {
      const f = resolve(import.meta.dirname, 'public', name);
      writeFileSync(f, min(name, readFileSync(f, 'utf8')));
    }
  },
};

export default defineConfig({
  plugins: [minifyGame],
  publicDir: '.stage',
  build: {
    outDir: 'public',
    emptyOutDir: true,
    target: 'es2020',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        contribute: resolve(import.meta.dirname, 'contribute.html'),
        playtest: resolve(import.meta.dirname, 'playtest.html'),
        diagnostics: resolve(import.meta.dirname, 'diagnostics.html'),
        test: resolve(import.meta.dirname, 'test.html'),
        account: resolve(import.meta.dirname, 'account.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
        tester: resolve(import.meta.dirname, 'tester.html'),
        home: resolve(import.meta.dirname, 'home.html'),
      },
    },
  },
  server: { port: 8123 },
  test: {
    include: ['tests/unit/**/*.test.{js,ts}'],
    globals: true,
  },
});

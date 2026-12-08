// Tests for the game's content provider and feature flags (content.js). Run: npx vitest run
import { checkBundle } from '../../src/content/schema';
const assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'content.js'), 'utf8');

function world({ bundle = null, bundleFails = false, cached = null, flags = {}, search = '' } = {}) {
  const store = new Map(); if (cached) store.set('bundle', JSON.stringify(cached));
  const json = v => ({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(v)) });
  const ctx = {
    URLSearchParams, location: { search }, GrooEngine: { checkBundle }, console: { warn: () => {} },
    fetch: async url => {
      if (url.startsWith('content/')) { if (bundleFails || !bundle) throw new Error('offline'); return json(bundle); }
      if (url === 'flags.json') return json({ flags });
      throw new Error('unexpected ' + url);
    },
    Response: class { constructor(b) { this.b = b; } async json() { return JSON.parse(this.b); } },
    caches: { open: async () => ({ match: async k => store.has(k) ? { json: async () => JSON.parse(store.get(k)) } : undefined, put: async (k, r) => store.set(k, r.b) }) },
  };
  vm.createContext(ctx); vm.runInContext(SRC + '\nthis.Content = Content; this.Flags = Flags;', ctx);
  ctx.store = store; return ctx;
}
// A complete item, as the content build makes it.
const item = (id, type, extra = {}) => ({ id, type, ages: ['all'], topic: null, theme: null, place: null, text: id, answer: type === 'trivia' ? 'yes' : null,
  accept: [], fact: type === 'trivia' ? 'A fact.' : null, rarity: null, status: 'published', credit: null, source: null, lang: 'en', version: 1,
  created: '2026-12-07', updated: '2026-12-07', origin: 'team', reviewed: [], voice: {}, data: {}, ...extra });
const B = (version, items) => ({ schema: 1, version, built: version, items, config: { far: [1, 2] } });

test('loads the bundled content and answers queries', async () => {
  const w = world({ bundle: B('2026-12-07', [item('qa', 'trivia', { ages: ['4-6'] }), item('qb', 'trivia', { ages: ['7-10'] }), item('qc', 'trivia'), item('ld', 'line')]) });
  assert.ok(await w.Content.load());
  assert.strictEqual(JSON.stringify(w.Content.query('trivia', { ages: '4-6' }).map(i => i.id)), '["qa","qc"]');   // 'all' always fits
  assert.strictEqual(w.Content.query('line').length, 1);
  assert.strictEqual(w.Content.get('ld').type, 'line');
  assert.strictEqual(JSON.stringify(w.Content.config('far')), '[1,2]');
  assert.strictEqual(w.Content.source(), 'bundled');
});

test('keeps working offline with the last bundle it had', async () => {
  const w = world({ bundleFails: true, cached: B('2026-12-01', [item('old', 'trivia')]) });
  assert.ok(await w.Content.load());
  assert.strictEqual(w.Content.source(), 'cache');
  assert.ok(w.Content.get('old'));
});

test('saves a fresh bundle for next time', async () => {
  const w = world({ bundle: B('2026-12-07', [item('a', 'trivia')]) });
  await w.Content.load(); await new Promise(r => setTimeout(r, 0));
  assert.ok(w.store.has('bundle'));
});

test('prefers the newer of bundled and cached', async () => {
  const w = world({ bundle: B('2026-12-01', [item('older', 'trivia')]), cached: B('2026-12-09', [item('newer', 'trivia')]) });
  await w.Content.load();
  assert.ok(w.Content.get('newer')); assert.strictEqual(w.Content.get('older'), null);
});

test('ignores a broken bundle', async () => {
  const w = world({ bundle: { nonsense: true }, cached: B('2026-12-01', [item('ok', 'trivia')]) });
  await w.Content.load();
  assert.ok(w.Content.get('ok'));
});

test('never shows unpublished items', async () => {
  const w = world({ bundle: B('2026-12-07', [item('draft', 'trivia', { status: 'draft' }), item('live', 'trivia')]) });
  await w.Content.load();
  assert.strictEqual(w.Content.get('draft'), null);
  assert.strictEqual(w.Content.query('trivia').length, 1);
});

test('flags come from flags.json and can be overridden for testing', async () => {
  const w = world({ flags: { rollCall: false, energy: true }, search: '?flags=rollCall,-energy' });
  await w.Flags.load();
  assert.strictEqual(w.Flags.on('rollCall'), true);
  assert.strictEqual(w.Flags.on('energy'), false);
  assert.strictEqual(w.Flags.on('unknown'), false);
});

test('features stay off when flags.json cannot be read', async () => {
  const w = world({ search: '' }); w.fetch = async () => { throw new Error('offline'); };
  await w.Flags.load();
  assert.strictEqual(w.Flags.on('rollCall'), false);
});

test('drops an item that fails the content schema, and keeps the rest', async () => {
  const w = world({ bundle: B('2026-12-08', [item('good', 'trivia'), item('nolink', 'trivia', { fact: 'See www.example.com' }), item('Bad Id', 'line'),
    item('unreviewed', 'trivia', { origin: 'ai' }), item('noanswer', 'trivia', { answer: null })]) });
  assert.ok(await w.Content.load());
  assert.strictEqual(JSON.stringify(w.Content.query('trivia').map(i => i.id)), '["good"]');
  assert.strictEqual(w.Content.query('line').length, 0);
});

test('refuses a bundle that is not a bundle', async () => {
  const w = world({ bundle: { schema: 1, version: 3, items: [] } });
  assert.ok(!(await w.Content.load()));
});

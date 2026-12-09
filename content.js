// content.js: where the game gets everything Juniper can say or show, and which features are switched on.
//
// Content.load() reads content bundles from a list of sources and keeps the newest good one. Today the only source is the
// bundle that ships with the game (content/bundle.json, made by tools/build_content.py). Later a published bundle from the
// Groo server can be added as another source; the game never queries a database itself.
// The last good bundle is kept in this browser's cache, so the game keeps working with it when the connection drops.
//
// Flags.on(name) says whether a feature is live. Flags come from flags.json; for testing, ?flags=name,-other turns them on or off.
const Content = (() => {
  const CACHE = 'groo-content-1', KEY = 'bundle';
  let bundle = null, byId = new Map(), byType = new Map(), from = 'none';

  const sources = [
    { name: 'bundled', fetch: () => fetch('content/bundle.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('bundle ' + r.status); return r.json(); }) },
    // Later: { name: 'published', fetch: () => fetch(PUBLISHED_URL + '/latest.json').then(...) }, switched on by the remoteContent flag.
  ];

  // Every bundle is checked with the content schema (src/content/schema.ts); an item that fails is dropped, never shown.
  function valid(b) {
    if (!(b && b.schema === 1 && Array.isArray(b.items) && typeof b.version === 'string')) return false;
    const r = GrooEngine.checkBundle(b);
    if (r.dropped.length) console.warn('Groo dropped content that failed the schema:', r.dropped);
    if (!r.ok) return false;
    b.items = r.items;
    return true;
  }
  const newer = (a, b) => !b || (a && String(a.built || a.version) > String(b.built || b.version));

  async function fromCache() {
    try { const c = await caches.open(CACHE), hit = await c.match(KEY); return hit ? await hit.json() : null; } catch (e) { return null; }
  }
  async function toCache(b) {
    try { const c = await caches.open(CACHE); await c.put(KEY, new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } })); } catch (e) {}
  }

  function use(b, name) {
    bundle = b; from = name; byId = new Map(); byType = new Map();
    for (const it of b.items) {
      if (it.status && it.status !== 'published') continue;
      byId.set(it.id, it);
      if (!byType.has(it.type)) byType.set(it.type, []);
      byType.get(it.type).push(it);
    }
  }

  // Loads the newest good bundle from the sources, falling back to the cached one. Never throws.
  async function load(extra = []) {
    let best = null, bestName = 'none';
    for (const s of [...sources, ...extra]) {
      try { const b = await s.fetch(); if (valid(b) && newer(b, best)) { best = b; bestName = s.name; } } catch (e) {}
    }
    const cached = await fromCache();
    if (valid(cached) && newer(cached, best)) { best = cached; bestName = 'cache'; }
    if (best) { use(best, bestName); if (bestName !== 'cache') toCache(best); }
    return !!best;
  }

  // Items of one type that fit a filter. ages: an age band ('4-6', '7-10', 'grown-up'); items for 'all' always fit.
  function query(type, f = {}) {
    let list = byType.get(type) || [];
    if (f.ages) { const want = [].concat(f.ages); list = list.filter(i => !i.ages || i.ages.includes('all') || i.ages.some(a => want.includes(a))); }
    if (f.theme) list = list.filter(i => i.theme === f.theme);
    if (f.topic) list = list.filter(i => i.topic === f.topic);
    if (f.place) list = list.filter(i => i.place && i.place.kind === f.place);
    return list;
  }
  const get = id => byId.get(id) || null;
  const text = id => (byId.get(id) || {}).text || '';           // the words of one of Juniper's lines
  const config = k => bundle && bundle.config ? bundle.config[k] : undefined;
  return { load, query, get, text, config, version: () => bundle && bundle.version, source: () => from, _use: use };
})();

const TESTER_FLAGS = ['surprises', 'chestGames', 'energy', 'familyGames', 'turnTaking', 'rollCall', 'collection', 'economy',
  'welcomeTiers', 'onDeviceListening'];
const Flags = (() => {
  let flags = {};
  async function load() {
    try { flags = (await (await fetch('flags.json', { cache: 'no-cache' })).json()).flags || {}; } catch (e) { flags = {}; }
    const q = new URLSearchParams(location.search).get('flags');
    if (q) for (const f of q.split(',')) { const n = f.trim(); if (n) flags[n.replace(/^-/, '')] = !n.startsWith('-'); }
    // Tester mode (the owner's, set on tester.html, this device only, until it expires): the finished layers, so the owner
    // can try the whole game in the car. Never any cloud speech for children (childVoiceCloud, voiceCloud stay as they are).
    try { if (GrooEngine.saved.get("tester").until > Date.now()) for (const f of TESTER_FLAGS) flags[f] = true } catch (e) { }
    return flags;
  }
  return { load, on: name => !!flags[name], all: () => ({ ...flags }), _set: f => { flags = f; } };
})();

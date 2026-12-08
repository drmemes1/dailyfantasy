// Upgrading a browser with data from before F3 (the snapshot in tests/fixtures): nothing is lost, and it all reaches IndexedDB.
const snapshot = require('../fixtures/saved-before-f3.json');
const { parked, HERE } = require('./lib');

const idbDump = () => new Promise((ok, no) => {
  const r = indexedDB.open('groo');
  r.onerror = () => no(r.error);
  r.onsuccess = () => {
    const s = r.result.transaction('saved').objectStore('saved'), out = {};
    s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } else { r.result.close(); ok(out); } };
  };
});

module.exports = [
  ['saved data: upgrading keeps the family, rides, moments and progress', async (b, U, c) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: HERE, permissions: ['geolocation'] });
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    // Leave the old data in localStorage the way the version before F3 did, before the game has ever opened.
    await p.goto(U + 'audio/format.json');
    await p.evaluate(s => { for (const [k, v] of Object.entries(s)) if (!k.startsWith('_')) localStorage.setItem(k, v); }, snapshot);

    const look = async () => {
      await p.goto(U + '?flags=rollCall,familyGames');
      await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved.backend() === 'indexeddb', null, { timeout: 20000 });
      // Home, then Grown-ups (Part A): what each shows comes from the saved data.
      await p.waitForSelector('#play', { timeout: 20000 }); await parked(p);
      const home = await p.evaluate(() => ({
        treasures: document.querySelector('#homecounts [aria-label="Treasures found"]').parentElement.textContent,
        crew: [...document.querySelectorAll('#riding .fr-tile b')].map(b => b.textContent),
      }));
      await p.click('#grownups'); await p.waitForSelector('#gudone');
      return { ...home, ...(await p.evaluate(() => ({
        nick: document.querySelector('#nickon').getAttribute('aria-checked') === 'true',
        style: document.querySelector('[aria-label="Map detail"] [aria-pressed=true]').dataset.v,
        moments: document.querySelectorAll('#momentlist .moment').length,
        ride: Cars.ride(),
        journal: (document.querySelector('#journal') || {}).textContent || '',
      }))) };
    };
    const check = (s, when) => {
      c.ok(s.treasures === '7', `${when}: progress is kept (${s.treasures} treasures on Home)`);
      c.ok(s.crew.join(',') === 'Mia,Dad', `${when}: the family is kept (${s.crew})`);
      c.ok(s.moments === 1, `${when}: the family moment is kept`);
      c.ok(s.ride.shape === 'sedan' && s.ride.paint === '#3b82f6', `${when}: the ride is kept`);
      c.ok(!s.nick && s.style === 'simple' && /Golden Gate Park/.test(s.journal), `${when}: settings and the travel journal are kept`);
    };

    check(await look(), 'after the upgrade');
    const db = await p.evaluate(idbDump);
    c.ok(db._version === 1 && db.found.length === 7 && db.family.riders.length === 2 && db.moments.length === 1, 'everything is in IndexedDB, at schema version 1');
    c.ok(await p.evaluate(() => localStorage.getItem('groo_family') !== null), 'the old keys are still there, for a rollback');

    // If the browser later drops localStorage, IndexedDB still has it all.
    await p.evaluate(() => localStorage.clear());
    check(await look(), 'with localStorage cleared');
    c.ok(errs.length === 0, 'no script errors ' + errs.join(' | '));
    await ctx.close();
  }],
];

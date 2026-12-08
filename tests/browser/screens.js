// Browser checks of the screens: Ask Groo while parked, the map switched off, phone layouts and the diagnostics page.
const { open, startTrip } = require('./lib');

module.exports = [
  ['Ask Groo while parked', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4'); await startTrip(p);
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
    await p.click('#askbtn');
    c.ok(await p.isVisible('#ask'), 'the panel opens');
    const texts = {};
    for (const id of ['sky', 'bridge', 'water', 'far', 'joke']) { await p.click(`#askgrid button[data-id="${id}"]`); await p.waitForTimeout(600); texts[id] = await p.textContent('#askans'); }
    c.ok(Object.values(texts).every(t => t.length > 20), 'each button shows an answer');
    await p.evaluate(() => { nextAt = 0; lastT = 0; }); await p.waitForTimeout(2500);
    c.ok(!(await p.evaluate(() => Groo.engine.session.round())), 'no treasure starts while Ask Groo is open');
    await p.evaluate(() => { const s = pos, w = Groo.engine.world; for (let i = 1; i <= 3; i++) w.push({ lat: s.la + i * 0.0001, lon: s.lo, accuracy: 8, speed: 10, heading: 0, at: Groo.engine.clock.now() }); });
    await p.waitForTimeout(300);
    c.ok(!(await p.isVisible('#ask')) && !(await p.isVisible('#askbtn')), 'moving off closes Ask Groo and hides the button');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['map switched off: nothing is fetched from the map server', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=10'); await startTrip(p, { mode: 'e', map: false });
    await p.waitForTimeout(8000);
    c.ok(![...p.hosts].some(h => /openfreemap/.test(h)), 'no requests to OpenFreeMap');
    c.ok((await p.textContent('#notetitle')) === 'The map is off', 'the note says the map is off');
    await p.close();
  }],

  ['phone layouts: nothing overlaps, buttons are big enough', async (b, U, c) => {
    for (const [name, width, height] of [['phone', 390, 844], ['phone sideways', 844, 390]]) {
      const p = await open(b, U, '?sim=park&speed=4', { viewport: { width, height } }); await startTrip(p);
      await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
      await p.waitForTimeout(600);
      const o = await p.evaluate(() => {
        const r = id => document.querySelector(id).getBoundingClientRect();
        const hit = (x, y) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
        const a = r('#lines'), k = r('#askbtn'), n = r('#next');
        return hit(a, k) || hit(k, n) || hit(a, n);
      });
      c.ok(!o, `${name}: nothing overlaps`);
      await p.click('#askbtn');
      const m = await p.evaluate(() => Math.min(...[...document.querySelectorAll('#askgrid button,#askclose')].map(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); })));
      c.ok(m >= 52, `${name}: Ask Groo buttons at least 52 px (${Math.round(m)})`);
      await p.close();
    }
  }],

  ['diagnostics page', async (b, U, c) => {
    const p = await open(b, U, 'diagnostics');
    await p.waitForFunction(() => window.GrooDiagnostics && window.GrooDiagnostics.done, null, { timeout: 30000 });
    const d = await p.evaluate(() => window.GrooDiagnostics.results);
    const names = d.map(r => r.name);
    for (const want of ['Browser', 'WebGL 1', 'WebGL 2', 'IndexedDB', 'Cache Storage', 'Audio', 'Online']) c.ok(names.includes(want), `reports ${want}`);
    c.ok(d.every(r => ['ok', 'warn', 'fail', 'info'].includes(r.state)), 'every check has a result');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

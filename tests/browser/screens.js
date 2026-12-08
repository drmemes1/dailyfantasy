// Browser checks of the screens: Ask Groo while parked, the map switched off, phone layouts and the diagnostics page.
const { open, startTrip } = require('./lib');

module.exports = [
  // Step F5 (decision D1): the parked screens are React, in screens.js. index.html never lists it; it is fetched the first
  // time a parked screen is drawn (the garage, before every trip), once, and the car view's own scripts do not grow.
  ['parked screens: not in the start-up scripts, fetched once when a parked screen is drawn', async (b, U, c) => {
    const scripts = p => p.evaluate(() => ({
      files: performance.getEntriesByType('resource').filter(e => e.initiatorType === 'script').map(e => [e.name.split('/').pop(), e.decodedBodySize]),
      inline: [...document.scripts].filter(x => !x.src).reduce((n, x) => n + x.text.length, 0) }));
    const count = s => s.files.filter(([f]) => f === 'screens.js').length;
    const p = await open(b, U, '?sim=park&speed=4&flags=collection');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved.backend() !== 'none', null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const s = await scripts(p), bytes = s.files.filter(([f]) => !/maplibre/.test(f)).reduce((n, f) => n + f[1], 0) + s.inline;
    c.ok(count(s) === 0, 'the start screen with nothing to show does not load the parked screens');
    // The game's own start-up scripts before F5 were 164,672 bytes; React must never add to them. Lower this as screens move out.
    c.ok(bytes <= 164672, `the start-up scripts did not grow (${bytes} bytes)`);
    await startTrip(p);
    c.ok(count(await scripts(p)) === 1, 'the garage fetched them');
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
    await p.evaluate(() => Book.collection().discover('c-cow', 'test:1'));
    await p.click('#askbtn'); await p.click('#bookbtn');
    await p.waitForSelector('#bookcards .cardx', { timeout: 10000 });
    c.ok(count(await scripts(p)) === 1, 'the card book uses the same copy: fetched once in all');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['roll call: add, change and remove riders on the start screen (React)', async (b, U, c) => {
    const p = await open(b, U, '?flags=rollCall');
    await p.waitForSelector('#crewadd', { timeout: 20000 });
    c.ok((await p.textContent('#crewlist')).includes('Nobody yet'), 'an empty car says so');
    await p.click('#crewadd'); await p.fill('#cfname', 'Mia'); await p.click('#crewform [aria-label="owl"]'); await p.click('#crewform .chips button:has-text("4 to 6")');
    await p.click('#cfsave');
    await p.click('#crewadd'); await p.fill('#cfname', 'Dad'); await p.click('#crewform .chips button:has-text("Grown-up")');
    c.ok(!(await p.isVisible('#cfjoins')), 'plays along shows only for the driver');
    await p.check('#cfdriver'); await p.check('#cfjoins'); await p.click('#cfsave');
    let rs = await p.evaluate(() => Family.riders().map(r => [r.name, r.band, r.avatar, r.driver, r.joins]));
    c.ok(JSON.stringify(rs) === JSON.stringify([['Mia', '4-6', 'owl', false, false], ['Dad', 'grown-up', rs[1] && rs[1][2], true, true]]), `riders are saved as chosen (${JSON.stringify(rs)})`);
    c.ok((await p.$$eval('#crewlist .rider b', x => x.map(b => b.textContent))).join() === 'Mia,Dad', 'the list shows both');
    c.ok((await p.textContent('#crewlist .rider:nth-child(2) small')).startsWith('Driver · plays along'), 'the driver is marked');
    await p.click('#crewlist .rider:has-text("Mia")'); c.ok((await p.inputValue('#cfname')) === 'Mia', 'tapping a rider opens their details');
    await p.fill('#cfname', 'Mia Rose'); await p.click('#cfsave');
    await p.click('#crewlist .rider:has-text("Dad")'); await p.click('#cfremove');
    rs = await p.evaluate(() => Family.riders().map(r => r.name));
    c.ok(rs.join() === 'Mia Rose' && !(await p.isVisible('#crewform')), `changes and removals are kept (${rs})`);
    await p.reload(); await p.waitForSelector('#crewlist .rider', { timeout: 20000 });
    c.ok((await p.textContent('#crewlist')).includes('Mia Rose'), 'and still there after a reload');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['garage (React): paint, shape, and a drawing kept only after a grown-up holds yes', async (b, U, c) => {
    const p = await open(b, U, '');
    await p.click('button[data-m="m"]');
    await p.waitForSelector('#shapes button[data-id="suv"]', { timeout: 20000 });
    await p.click('#paints button[aria-label="Blue"]'); await p.click('#shapes button[data-id="suv"]');
    c.ok((await p.textContent('#rideName')) === 'Roamer · SUV' && (await p.textContent('#paintName')) === 'Blue', 'the chosen shape and paint show');
    c.ok(JSON.stringify(await p.evaluate(() => Cars.ride())) === JSON.stringify({ shape: 'suv', paint: '#1F5FD0' }), 'and are kept');
    await p.waitForFunction(() => document.querySelector('#sideCar').width > 0, null, { timeout: 10000 });
    await p.click('#shapes button[data-id="draw"]');
    c.ok(await p.isVisible('#pad') && !(await p.isVisible('#gate')), 'My drawing opens the pad');
    const box = await p.locator('#padCanvas').boundingBox();
    await p.mouse.move(box.x + 60, box.y + 60); await p.mouse.down(); await p.mouse.move(box.x + 300, box.y + 150, { steps: 8 }); await p.mouse.up();
    await p.click('#padDone');
    c.ok(await p.isVisible('#gate'), 'using the drawing asks a grown-up first');
    await p.click('#gateNo');
    c.ok(!(await p.isVisible('#gate')) && !(await p.evaluate(() => Cars.drawing())), 'not now: nothing is kept');
    await p.click('#padDone');
    const hold = await p.locator('#hold').boundingBox();
    await p.mouse.move(hold.x + 20, hold.y + 20); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up();
    c.ok(await p.isVisible('#gate') && !(await p.evaluate(() => Cars.drawing())), 'a short press is not a yes');
    await p.mouse.down(); await p.waitForTimeout(2400); await p.mouse.up();
    const r = await p.evaluate(() => ({ ride: Cars.ride().shape, kept: /^data:image\/png/.test(Cars.drawing() || '') }));
    c.ok(!(await p.isVisible('#gate')) && !(await p.isVisible('#pad')) && r.ride === 'draw' && r.kept, 'holding for two seconds keeps the drawing and uses it');
    c.ok((await p.textContent('#rideName')) === 'My drawing', 'the hero shows the drawing');
    await p.click('#startTrip');
    await p.waitForFunction(() => getComputedStyle(document.querySelector('#game')).display === 'block', null, { timeout: 10000 });
    c.ok(!(await p.isVisible('#garage')), 'Start the trip leaves the garage');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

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

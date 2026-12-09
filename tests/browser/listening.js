// On-device listening, part one (docs/LISTENING.md): owner tester mode and the speech bench on tester.html.
// The bench must load every file from our own domain, and nothing it hears may reach the network or storage.
const { open, startTrip } = require('./lib');

const setTester = (p, t) => p.evaluate(async t => { if (GrooEngine.saved.ready) await GrooEngine.saved.ready; GrooEngine.saved.set('tester', t); }, t);

module.exports = [
  ['listening: in the game, tester mode understands answers on the device; without it nothing loads', async (b, U, c) => {
    // Without tester mode: no recognizer, no model download.
    let p = await open(b, U, '?sim=park&speed=4');
    let files = [];
    p.on('request', r => files.push(new URL(r.url()).pathname));
    await startTrip(p, { map: false });
    await p.waitForTimeout(1500);
    c.ok(!files.some(f => /listen-worker|\/models\//.test(f)), 'without tester mode the game loads no recognizer');
    await p.close();
    // With tester mode: the worker and model come from our own domain, and nothing is sent anywhere.
    p = await open(b, U, '?sim=park&speed=4');
    const hosts = new Set(), posts = []; files = [];
    p.on('request', r => { const u = new URL(r.url()); hosts.add(u.host); files.push(u.pathname); if (r.method() !== 'GET') posts.push(r.url()); });
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await setTester(p, { uid: 'test-owner', until: Date.now() + 864e5 });
    await p.reload();
    await startTrip(p, { map: false });
    await p.waitForFunction(() => typeof onDev !== 'undefined' && onDev && onDev.state() !== 'loading', null, { timeout: 120000 });
    c.ok(await p.evaluate(() => onDev.state()) === 'ready', 'the recognizer is ready in the game');
    c.ok(files.some(f => f.endsWith('/listen-worker.js')) && files.some(f => f.startsWith('/models/moonshine-base/')), 'it loaded the worker and the Moonshine base model');
    c.ok([...hosts].every(h => h.startsWith('127.0.0.1')), 'every file came from our own domain: ' + [...hosts].join(', '));
    c.ok(posts.length === 0, 'nothing was sent: no POST or other upload ' + posts.join(' '));
    await p.close();
  }],
  ['listening: tester tools stay hidden without tester mode', async (b, U, c) => {
    const p = await open(b, U, 'tester.html?sim=1');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await p.waitForFunction(() => !/Checking/.test(document.querySelector('#mode-state').textContent), null, { timeout: 20000 });
    c.ok(await p.evaluate(() => document.querySelector('#bench').hidden && document.querySelector('#try').hidden), 'no bench and no voice test without tester mode');
    await setTester(p, { uid: 'someone', until: Date.now() - 1000 });
    await p.reload(); await p.waitForFunction(() => !/Checking/.test(document.querySelector('#mode-state').textContent), null, { timeout: 20000 });
    c.ok(await p.evaluate(() => document.querySelector('#bench').hidden), 'an expired tester mode is off');
    c.ok(await p.evaluate(() => fetch('flags.json').then(r => r.json()).then(f => f.flags.onDeviceListening === false && f.flags.childVoiceCloud !== true)), 'onDeviceListening is off for everyone; childVoiceCloud is not on');
    await p.close();
  }],
  ['listening: the speech bench runs on the device, from our own domain only', async (b, U, c) => {
    const p = await open(b, U, 'tester.html?sim=1');
    const hosts = new Set(), posts = [];
    p.on('request', r => { hosts.add(new URL(r.url()).host); if (r.method() !== 'GET') posts.push(r.url()); });
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await setTester(p, { uid: 'test-owner', until: Date.now() + 864e5 });
    await p.reload(); await p.waitForSelector('#bench:not([hidden])', { timeout: 20000 }); await p.waitForSelector('#models input');
    await p.evaluate(() => { for (const i of document.querySelectorAll('#models input')) i.checked = i.value === 'moonshine-tiny'; document.querySelector('#noise').checked = false; });
    const before = await p.evaluate(() => ({ ls: Object.keys(localStorage).sort().join(','), ss: Object.keys(sessionStorage).length }));
    await p.click('#run');
    await p.waitForFunction(() => window.__bench, null, { timeout: 300000 });
    const r = await p.evaluate(() => window.__bench);
    const row = r.rows[0];
    c.ok(row && row.clips.length === 12, `Moonshine tiny recognized all 12 clips (${row ? row.clean : 0} heard right, ${row ? (row.avgMs / 1000).toFixed(2) : '?'} s each)`);
    c.ok(row && row.maxMs < 3000, 'every clip within the 3-second hard limit');
    c.ok([...hosts].every(h => h.startsWith('127.0.0.1')), 'every file came from our own domain: ' + [...hosts].join(', '));
    c.ok(posts.length === 0, 'nothing was sent: no POST or other upload ' + posts.join(' '));
    const after = await p.evaluate(async () => ({
      ls: Object.keys(localStorage).sort().join(','), ss: Object.keys(sessionStorage).length,
      caches: (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(q => new URL(q.url).pathname)))).flat(),
    }));
    c.ok(after.ls === before.ls && after.ss === before.ss, 'no audio or words were written to local or session storage');
    c.ok(after.caches.length > 0 && after.caches.every(u => u.startsWith('/models/') || u.startsWith('/vendor/')), 'the browser cache holds only the model and runtime files: ' + after.caches.length + ' files');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['pacing: on a normal Lively trip Juniper is never quiet for more than 30 s; tester mode turns the finished layers on and shows the overlay', async (b, U, c) => {
    // A normal trip: no flags, Lively (the default). Beats are timed from the end of one to the start of the next, at real
    // speed, since Juniper's lines play in real time.
    let p = await open(b, U, '?sim=sample');
    await startTrip(p, { map: false });
    await p.waitForFunction(() => /Watching for treasure/.test(document.querySelector('#jtext').textContent), null, { timeout: 120000 });   // after the welcome
    const gaps = await p.evaluate(async () => {
      const E = Groo.engine, T = () => E.clock.now(), out = [];
      let end = T(), talking = false;
      E.bus.on('ENCOUNTER_STARTED', e => { if (!talking) out.push(e.at - end); talking = true; });
      E.bus.on('CHALLENGE_COMPLETED', e => { talking = false; end = e.at; });
      const t0 = T(); while (T() - t0 < 90000) await new Promise(r => setTimeout(r, 200));
      if (!talking) out.push(T() - end);
      return out;
    });
    c.ok(gaps.length >= 2, `beats kept coming: ${gaps.length} in 90 s (${gaps.map(g => Math.round(g / 1000)).join(', ')} s)`);
    c.ok(Math.max(...gaps) <= 31000, `no gap over 30 s on Lively (longest ${Math.round(Math.max(...gaps) / 1000)} s)`);
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
    // Tester mode: the finished layers are on, the overlay shows the gaps, and cloud speech for children stays off.
    p = await open(b, U, '?sim=sample&speed=8');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await setTester(p, { uid: 'test-owner', until: Date.now() + 864e5 });
    await p.reload();
    const f = await p.evaluate(async () => { await Flags.load(); return Flags.all(); });
    const want = ['surprises', 'chestGames', 'energy', 'familyGames', 'turnTaking', 'collection', 'economy', 'welcomeTiers', 'onDeviceListening'];
    c.ok(want.every(k => f[k]), 'tester mode: ' + want.filter(k => !f[k]).join(', ') + (want.every(k => f[k]) ? 'all on: ' + want.join(', ') : ' still off'));
    c.ok(!f.childVoiceCloud && !f.voiceCloud && !f.childCloudSync, 'tester mode never turns on cloud speech or children\'s cloud sync');
    await startTrip(p, { map: false });
    await p.waitForSelector('#tov', { timeout: 120000 });
    c.ok(/Since last beat/.test(await p.textContent('#tov')) && /Longest gap/.test(await p.textContent('#tov')), 'the tester overlay shows the seconds since the last beat and the longest gap');
    await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.active(), null, { timeout: 60000 });
    c.ok(true, 'the surprise layer runs');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

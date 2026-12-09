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
];

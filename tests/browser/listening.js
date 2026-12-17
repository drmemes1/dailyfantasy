// On-device listening, part one (docs/LISTENING.md): owner tester mode and the speech bench on tester.html.
// The bench must load every file from our own domain, and nothing it hears may reach the network or storage.
const { open, startTrip } = require('./lib');

const setTester = (p, t) => p.evaluate(async t => { if (GrooEngine.saved.ready) await GrooEngine.saved.ready; GrooEngine.saved.set('tester', t); }, t);

module.exports = [
  ['Studio voice check: three samples, deployed files and no automatic recording', async (b, U, c) => {
    const p = await open(b, U, 'admin?demo#/voice');
    await p.waitForSelector('#pilot-record');
    const requests = [];
    p.on('request', r => { if (r.method() === 'POST') requests.push(r.url()); });
    await p.click('#review-discoveries');
    const discovery=await p.textContent('.modal');
    c.ok(discovery.includes('3 lines,')&&['mg_extra_897a903a','mg_bingo_tip4','mg_extra_024783b4'].every(k=>discovery.includes(k)),
      'discovery review isolates the three approved samples');
    await p.click('.modal footer button:has-text("Cancel")');
    await p.click('#review-categories');
    c.ok(/31 lines,/.test(await p.textContent('.modal')), 'category announcements have their own review, separate from the family scripts');
    await p.click('.modal footer button:has-text("Cancel")');
    await p.click('#review-family');
    c.ok(/75 lines, 3,834 characters/.test(await p.textContent('.modal')), 'only reviewed family scripts are offered');
    await p.click('.modal footer button:has-text("Cancel")');
    await p.click('#pilot-record');
    const terms = await p.textContent('.modal');
    c.ok(/3 lines, 169 characters/.test(terms) && terms.includes('What sound does a cow make?'), 'sample confirmation contains only the three pilot lines');
    await p.click('.modal footer button:has-text("Cancel")');
    await p.route('**/audio/format.json', r => r.fulfill({ json: { ext: 'mp3' } }));
    await p.route('**/audio/w_first1.mp3', r => r.fulfill({ status: 404 }));
    await p.route('**/audio/t-bdb59f23_q.mp3', r => r.fulfill({ body: 'bad audio' }));
    // A short synthetic WAV. The game decodes from the bytes, independent of the extension.
    const wav = Buffer.alloc(44 + 1600);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(1600, 40);
    for (let j = 0; j < 800; j++) wav.writeInt16LE(Math.round(5000 * Math.sin(j / 3)), 44 + 2 * j);
    await p.route('**/audio/star_won.mp3', r => r.fulfill({ body: wav, contentType: 'audio/wav' }));
    await p.click('#pilot-play');
    await p.waitForSelector('#pilot-play:enabled');
    const report = await p.textContent('#pilot-result');
    c.ok(report.includes('HTTP 404') && report.includes('Could not load or play') && report.includes('Star reward · Played'), 'missing and invalid audio are distinguished from successful playback: ' + report);
    c.ok(!requests.length, 'sample review and playback made no paid requests');
    // Only the in-memory Studio demo may exercise confirmation here.
    if (await p.isVisible('.demo-note')) {
      await p.click('#pilot-record');
      await p.click('.modal footer button.primary');
      await p.click('.progress button:has-text("Refresh")');
      await p.waitForSelector('#pilot-record:has-text("20")');
      await p.click('#pilot-record');
      c.ok(/20 lines, 1,471 characters/.test(await p.textContent('.modal')), 'the remaining pilot excludes the seven retired announcements');
      await p.click('.modal footer button:has-text("Cancel")');
      await p.click('#review-discoveries');
      await p.click('.modal footer button.primary');
      await p.click('.progress button:has-text("Refresh")');
      await p.waitForSelector('#review-discoveries:has-text("remaining")');
      await p.click('#review-discoveries');
      c.ok((await p.textContent('.modal')).includes('76 lines,') && (await p.locator('audio[aria-label^=mg_]').count())===3,
        'the remaining review excludes all three saved previews');
      c.ok(!requests.length, 'demo recording stays local');
    } else c.ok(false, 'expected a demo session');
    await p.close();
  }],
  ['listening: on for everyone, the recognizer downloads on the start screen, from our own domain, and nothing is sent', async (b, U, c) => {
    // No tester mode: on-device listening is on by default (owner's decision, December 2026). The model starts
    // downloading on the start screen, while parked, and answers are loudness-only until it is ready.
    const p = await open(b, U, '?sim=park&speed=4');
    const hosts = new Set(), posts = [], files = [];
    p.on('request', r => { const u = new URL(r.url()); hosts.add(u.host); files.push(u.pathname); if (r.method() !== 'GET') posts.push(r.url()); });
    await p.waitForSelector('#play', { timeout: 20000 });
    const early = await p.waitForFunction(() => typeof onDev !== 'undefined' && onDev && onDev.state() !== 'idle', null, { timeout: 30000 }).then(() => true, () => false);
    c.ok(early, 'the recognizer starts loading on the start screen, before the trip');
    await startTrip(p, { map: false });
    await p.waitForFunction(() => typeof onDev !== 'undefined' && onDev && onDev.state() !== 'loading', null, { timeout: 120000 });
    c.ok(await p.evaluate(() => onDev.state()) === 'ready', 'the recognizer is ready in the game');
    c.ok(await p.evaluate(() => performance.getEntriesByType('resource').some(e => /\/models\/moonshine-base\//.test(e.name)) ) || files.some(f => f.startsWith('/models/moonshine-base/')), 'it loaded the Moonshine base model');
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
    c.ok(await p.evaluate(() => fetch('flags.json').then(r => r.json()).then(f => f.flags.onDeviceListening === true && f.flags.childVoiceCloud !== true && f.flags.voiceCloud !== true)), 'onDeviceListening is on for everyone; cloud speech is not');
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
  ['voice: an unrecorded line never plays in the old voice: live once on the tester car and kept there, skipped elsewhere', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await startTrip(p, { map: false });
    // The player exists before audio/format.json has finished setting fill. Wait for the
    // subsequent world load so startup cannot replace the test's synthetic voice mid-clip.
    await p.waitForFunction(() => typeof player !== 'undefined' && player && W, null, { timeout: 60000 });
    const r = await p.evaluate(async () => {
      // a short tone as WAV: what "ElevenLabs" sends back here
      const rate = 8000, n = 2400, w = new DataView(new ArrayBuffer(44 + n * 2)), put = (o, t) => { for (let i = 0; i < t.length; i++) w.setUint8(o + i, t.charCodeAt(i)); };
      put(0, 'RIFF'); w.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 1, true);
      w.setUint32(24, rate, true); w.setUint32(28, rate * 2, true); w.setUint16(32, 2, true); w.setUint16(34, 16, true); put(36, 'data'); w.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) w.setInt16(44 + i * 2, Math.round(Math.sin(i / 3) * 5000), true);
      const sent = [], real = window.fetch;
      window.fetch = async (u, o) => {
        const s = String(u);
        if (s.includes('audio/zz_unrec') || s.includes('audio/name_zz')) return new Response('', { status: 404 });
        if (s.endsWith('voice/unrecorded.json')) return new Response(JSON.stringify({ zz_unrec: 'A line nobody recorded yet.' }));
        if (s.endsWith('/api/tts')) { sent.push(JSON.parse(o.body)); return new Response(w.buffer.slice(0), { headers: { 'content-type': 'audio/wav', 'x-groo-voice': 'elevenlabs:eleven_v4_turbo' } }); }
        return real(u, o);
      };
      fill = (await Together.voicePlay()).fill({ pass: heyPass, voice: 'JuniperVoice0001', model: 'eleven_v4_turbo' });   // as format.json gives them
      await caches.delete('groo-voice-fill');
      const before = E.saved.get('tester');
      E.saved.set('tester', {});
      const t0 = performance.now(); await clip('zz_unrec'); const skipMs = performance.now() - t0, skipSent = sent.length;   // not the tester car
      E.saved.set('tester', { uid: 'owner', until: Date.now() + 864e5, car: 'a'.repeat(64) });
      await clip('zz_unrec'); await clip('zz_unrec');   // live once, then from this browser's cache
      await clip('name_zz');   // not in unrecorded.json (names never are): skipped, nothing sent
      const kept = (await (await caches.open('groo-voice-fill')).keys()).map(q => decodeURIComponent(new URL(q.url).pathname));
      E.saved.set('tester', before || {});
      window.fetch = real;
      return { skipMs, skipSent, sent, kept };
    });
    c.ok(r.skipSent === 0 && r.skipMs < 2000, `without the tester car the line is skipped (a ${Math.round(r.skipMs)} ms pause), nothing sent`);
    c.ok(r.sent.length === 1, 'on the tester car the line is said live once, then played from the cache: ' + r.sent.length + ' calls');
    c.ok(r.sent[0] && r.sent[0].model === 'eleven_v4_turbo' && r.sent[0].text === 'A line nobody recorded yet.', 'live with the fast model, the line\'s own words: ' + JSON.stringify(r.sent[0]));
    c.ok(r.kept.length === 1 && r.kept[0].includes('JuniperVoice0001|eleven_v4_turbo|zz_unrec'), 'kept under the voice, model and line: ' + r.kept.join(' '));
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['tester: compare voice models shows every model with credits and dollars, and plays the chosen one', async (b, U, c) => {
    const p = await open(b, U, 'tester.html?sim=1');
    const asked = [];
    await p.route('**/api/tts', async r => {
      const body = JSON.parse(r.request().postData() || '{}');
      if (body.models) return r.fulfill({ json: [
        { model_id: 'eleven_v4', name: 'Eleven v4', credits_per_char: 1, usd_per_1k_chars: 0.2 },
        { model_id: 'eleven_flash_v2_5', name: 'Eleven Flash v2.5', credits_per_char: 0.5, usd_per_1k_chars: 0.1 }] });
      asked.push(body.model || '');
      return r.fulfill({ body: Buffer.from([0xff, 0xf3]), headers: { 'content-type': 'audio/mpeg', 'x-groo-voice': 'elevenlabs:' + body.model, 'x-groo-credits': String(body.text.length / 2) } });
    });
    await p.route('**/api/credits', r => r.fulfill({ json: { remaining: 29000, limit: 30000, used: 1000, reserve: 3000, source: 'estimate', usd_per_1k_credits: 0.2, models: { best: 'eleven_v4', fast: 'eleven_v4_turbo' } } }));
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await setTester(p, { uid: 'test-owner', until: Date.now() + 864e5, car: 'a'.repeat(64) });
    await p.reload(); await p.waitForSelector('#compare:not([hidden]) table', { timeout: 20000 });
    const t = await p.evaluate(() => document.querySelector('#compare').textContent);
    c.ok(/Eleven v4/.test(t) && /Eleven Flash v2\.5/.test(t), 'both models are listed');
    c.ok(/now: recorded lines/.test(t), 'the model in use for recorded lines is marked');
    c.ok(/\$0\.20/.test(t) && /\$0\.10/.test(t), 'dollars per 1,000 characters for each model');
    c.ok(/credits/.test(t) && /month/.test(t), 'library cost in credits and months of the plan');
    const btn = await p.$$('#compare .voice button');
    c.ok(btn.length === 6, 'three sample lines for each model: ' + btn.length);
    await btn[3].click();
    await p.waitForFunction(() => /Flash v2\.5|eleven_flash_v2_5/.test(document.querySelector('#compare-msg').textContent), null, { timeout: 10000 });
    c.ok(asked.length === 1 && asked[0] === 'eleven_flash_v2_5', 'the sample asked for the chosen model: ' + asked.join(','));
    c.ok(/credits/.test(await p.evaluate(() => document.querySelector('#compare-msg').textContent)), 'the sample says what it cost in credits');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['pacing: on a normal Lively trip Juniper is never quiet for more than 30 s; the finished layers are on for everyone; tester mode adds the overlay', async (b, U, c) => {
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
    // Everyone: the finished layers are on without tester mode, and cloud speech for children stays off.
    p = await open(b, U, '?sim=sample&speed=8');
    const f = await p.evaluate(async () => { await Flags.load(); return Flags.all(); });
    const want = ['surprises', 'chestGames', 'energy', 'familyGames', 'turnTaking', 'rollCall', 'collection', 'economy', 'welcomeTiers', 'map_style_v2', 'onDeviceListening'];
    c.ok(want.every(k => f[k]), 'on for everyone: ' + (want.every(k => f[k]) ? want.join(', ') : want.filter(k => !f[k]).join(', ') + ' still off'));
    c.ok(!f.childVoiceCloud && !f.voiceCloud && !f.childCloudSync, 'cloud speech and children\'s cloud sync stay off');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await setTester(p, { uid: 'test-owner', until: Date.now() + 864e5 });
    await p.reload();
    const g = await p.evaluate(async () => { await Flags.load(); return Flags.all(); });
    c.ok(JSON.stringify(g) === JSON.stringify(f), 'tester mode changes no flags');
    await startTrip(p, { map: false });
    await p.waitForSelector('#tov', { timeout: 120000 });
    c.ok(/Since last beat/.test(await p.textContent('#tov')) && /Longest gap/.test(await p.textContent('#tov')), 'the tester overlay shows the seconds since the last beat and the longest gap');
    await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.active(), null, { timeout: 60000 });
    c.ok(true, 'the surprise layer runs');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['hey groo: only with the tester pass; the wake phrase, names out, the Tester pass on api/ai and api/tts, nothing else sent', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
    await startTrip(p, { map: false });
    await p.waitForFunction(() => typeof voice !== 'undefined' && voice, null, { timeout: 60000 });
    c.ok(await p.evaluate(() => !window.GrooHeyGroo), 'without the pass heygroo.js is never fetched');
    const r = await p.evaluate(async () => {
      const H = await GrooEngine.loadHeyGroo(), pass = 'a'.repeat(64), sent = [], said = [];
      const real = window.fetch;
      window.fetch = async (u, o) => {
        if (/\/api\/(ai|tts)$/.test(String(u))) { sent.push({ u: String(u), auth: o.headers.authorization, body: o.body });
          return String(u).endsWith('/api/ai') ? new Response(JSON.stringify({ say: 'Sunlight scatters in the air. Blue scatters most!', verdict: 'none', end: true })) : new Response(new Blob([new Uint8Array(10)]), { headers: { 'content-type': 'audio/mpeg' } }); }
        return real(u, o);
      };
      const oldJ = window.juniper, oldC = window.clip;
      // Hey Groo keeps the clip and juniper it was created with: forward them, so a later scenario can watch them too.
      window.__j = async (t, v) => { said.push([t, !!(v && v.speak)]); }; window.__c = oldC;
      window.juniper = (t, v) => window.__j(t, v); window.clip = id => window.__c(id);
      const h = H.create(pass); window.__heyTest = h;
      const w = [h.wake('hey grew why is the sky blue'), h.wake('Juniper, how far is the moon?'), h.wake('a whale'), h.wake('hey groo')];
      const heardType = typeof (await Promise.race([h.listen(500), new Promise(r => setTimeout(() => r('timeout'), 8000))]));
      Family.riders = () => [{ name: 'Mia' }];
      await h.answer('why does Mia see a blue sky');
      const before = sent.length;
      await h.more('tell me more about Mia\'s sky', { q: 'why does friend see a blue sky', say: 'Sunlight scatters in the air. Blue scatters most!' });
      const follow = sent.slice(before).find(x => x.u.endsWith('/api/ai'));
      window.fetch = real; window.juniper = oldJ; window.clip = oldC;
      return { w, heardType, sent, said, follow: follow && follow.body };
    });
    c.ok(JSON.stringify(r.w) === JSON.stringify(['why is the sky blue', 'how far is the moon?', null, '']), 'the wake phrase is found and the question kept: ' + JSON.stringify(r.w));
    c.ok(r.heardType === 'string', 'its listening window uses the game\'s listener');
    const ai = r.sent.find(x => x.u.endsWith('/api/ai'));
    c.ok(ai && ai.auth === 'Tester ' + 'a'.repeat(64) && /"ask":"question"/.test(ai.body), 'the question goes to api/ai with the tester pass');
    c.ok(ai && !/Mia/.test(ai.body) && /friend/.test(ai.body), 'riders\' names are taken out before it is sent');
    c.ok(r.said.length >= 1 && r.said[0][1], 'Juniper says the answer with the cloud voice');
    c.ok(r.follow && /"ask":"followup"/.test(r.follow) && /Blue scatters most/.test(r.follow) && !/Mia/.test(r.follow), '"tell me more" sends the last answer, names out: ' + r.follow);
    // No ElevenLabs credits left: the recorded "can't answer that one right now" line, never another voice.
    const out = await p.evaluate(async () => {
      const real = window.fetch, clips = [], said = [], h = window.__heyTest;
      window.fetch = async (u, o) => {
        if (String(u).endsWith('/api/ai')) return new Response(JSON.stringify({ say: 'Cows moo to talk to friends.', verdict: 'none', end: true }));
        if (String(u).endsWith('/api/tts')) return new Response(JSON.stringify({ error: 'no credits left', fallback: 'hey_sorry' }), { status: 402 });
        return real(u, o);
      };
      const oldJ = window.__j, oldC = window.__c;
      window.__j = async t => { said.push(t); }; window.__c = async id => { clips.push(id); };
      await h.answer('why do cows moo');
      window.fetch = real; window.__j = oldJ; window.__c = oldC;
      return { clips, said };
    });
    c.ok(out.clips.includes('hey_sorry') && out.said.length === 0, 'out of credits: the recorded line plays and nothing is spoken in another voice: ' + JSON.stringify(out));
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

// Exercise the real recognizer, microphone window and answer matcher offline.
// Feed only synthetic bench audio, with both the main model and MediaRecorder absent.
module.exports.push(['offline answers with the compact model and Web Audio', async (b,U,c) => {
  const p=await b.newPage();
  const requests=[];
  try {
    await p.context().route('**/*',r=>{
      const url=r.request().url();
      if(url===U)return r.fulfill({contentType:'text/html',body:'<html></html>'});
      if(!url.startsWith(U)||r.request().method()!=='GET'){
        requests.push('blocked');return r.abort();
      }
      if(url.includes('/moonshine-base/'))return r.abort();
      return r.continue();
    });
    await p.goto(U);
    await p.addScriptTag({url:'/engine.js'});
    const ready=await p.evaluate(async()=>{
      window.MediaRecorder=undefined;
      const ctx=new AudioContext();
      await ctx.resume();
      const dest=ctx.createMediaStreamDestination();
      navigator.mediaDevices.getUserMedia=async()=>dest.stream;
      const mic=await GrooEngine.openMicrophone(ctx);
      const stt=GrooEngine.onDeviceSpeech();
      const voice=GrooEngine.createVoice({bus:GrooEngine.createBus(),now:Date.now,
        mic:mic.asMicrophone(()=>'grown-up'),stt,timeoutMs:12000,firstTimeoutMs:16000,
        gate:GrooEngine.createGate({flag:()=>false,consent:()=>false,online:()=>false})});
      const sample=await ctx.decodeAudioData(await (await fetch('/bench/elephant.mp3')).arrayBuffer());
      window.tryAnswer=async speak=>{
        if(speak){
          const source=ctx.createBufferSource();
          source.buffer=sample;source.connect(dest);source.start(ctx.currentTime+0.4);
        }
        const result=await voice.listen({maxMs:4200,expect:{answer:'elephant'},audience:{bands:['4-6'],known:true}});
        return result.verdict || result.kind;
      };
      return mic.canRecord() && await stt.load();
    });
    c.ok(ready,'fallback recognizer and microphone are ready');
    await p.context().setOffline(true);
    c.ok(await p.evaluate(()=>tryAnswer(true))==='right','synthetic answer recognized offline');
    c.ok(await p.evaluate(()=>tryAnswer(false))==='unclear','silence receives no credit');
    c.ok(!requests.length,'no uploads or external providers');
  } finally {await p.close();}
}]);

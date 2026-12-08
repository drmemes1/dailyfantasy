// Voice in a simulated drive (F8, behind the voice flag). Players "speak" through a scripted provider: nothing is recorded
// and nothing leaves the page. Checks answers by meaning, commands, the privacy gate, and that voice off changes nothing.
const { open, startTrip } = require('../browser/lib');

const understood = () => Groo.engine.bus.log().filter(e => e.type === 'VOICE_UNDERSTOOD').map(e => e.kind + ':' + e.detail);
const ready = p => p.waitForFunction(() => typeof voice !== 'undefined' && voice, null, { timeout: 30000 });   // the game has made its own voice
const firstTreasure = p => p.waitForFunction(() => Groo.engine.bus.log().some(e => e.type === 'CHALLENGE_COMPLETED' && e.kind === 'treasure'), null, { timeout: 240000 });

// A player who answers each question correctly, in a sentence ("I think it is ..."), heard by an on-device provider.
const ECHO = `voice=GrooEngine.createVoice({bus:Groo.engine.bus,now:Groo.engine.clock.now,
  mic:async()=>{await wait(800);return{spoke:true,clip:{audio:new Blob(),mime:'',ms:800}}},
  stt:{name:'echo',onDevice:true,transcribe:async(c,h)=>({text:'um I think it is '+h.expected[0].toLowerCase(),alternatives:[],provider:'echo',ms:0})},
  gate:GrooEngine.createGate({flag:f=>Flags.on(f),consent:()=>false,online:()=>true})});`;

module.exports = [
  ['voice: a right answer in a sentence is understood and praised', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&seed=5&flags=voice'); await startTrip(p); await ready(p);
    await p.evaluate(ECHO);
    const seen = [];
    await p.exposeFunction('__st', t => seen.push(t));
    await p.evaluate(() => new MutationObserver(() => __st(document.querySelector('#sttext').textContent)).observe(document.querySelector('#sttext'), { childList: true, characterData: true, subtree: true }));
    await firstTreasure(p);
    const u = await p.evaluate(understood);
    c.ok(u[0] === 'answer:right', `the answer is understood as right (${u})`);
    c.ok(seen.includes('You got it!'), 'Juniper says you got it');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['voice: commands ("say that again", "I don\'t know") and the listening indicator', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&seed=5&flags=voice&say=' + encodeURIComponent("can you say that again|I don't know")); await startTrip(p); await ready(p);
    const shown = [];
    await p.exposeFunction('__on', v => shown.push(v));
    await p.evaluate(() => Groo.engine.bus.on('VOICE_LISTENING', e => { if (e.open) setTimeout(() => __on(document.querySelector('#card').classList.contains('listening')), 0); }));
    await firstTreasure(p);
    const u = await p.evaluate(understood);
    c.ok(u.slice(0, 2).join() === 'command:repeat,command:dont_know', `heard a repeat, then "I don't know" (${u})`);
    c.ok(shown.filter(Boolean).length >= 2, 'the microphone indicator shows in every window');
    const events = await p.evaluate(() => JSON.stringify(Groo.engine.bus.log()));
    c.ok(!/say that again|don't know/i.test(events), 'events never hold what was said');
    await p.close();
  }],

  ['voice: the privacy gate keeps a child\'s voice on the device', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&seed=5&flags=voice,voiceCloud'); await startTrip(p); await ready(p);
    await p.evaluate(() => {
      window.__sent = 0; window.__asked = [];
      voice = GrooEngine.createVoice({ bus: Groo.engine.bus, now: Groo.engine.clock.now,
        mic: async ({ record }) => { __asked.push(record); await wait(500); return { spoke: true, clip: record ? { audio: new Blob(), mime: '', ms: 500 } : null }; },
        stt: { name: 'cloud', onDevice: false, transcribe: async () => { __sent++; return { text: 'x', alternatives: [], provider: 'cloud', ms: 0 }; } },
        gate: GrooEngine.createGate({ flag: f => Flags.on(f), consent: () => false, online: () => true }) });
    });
    await firstTreasure(p);
    const r = await p.evaluate(() => ({ sent: __sent, asked: __asked }));
    c.ok(r.asked.length > 0 && r.asked.every(x => x === false), 'nobody known in the car: nothing is even recorded');
    c.ok(r.sent === 0, 'and nothing is sent');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['voice off (the default): no voice windows', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&seed=5'); await startTrip(p);
    await firstTreasure(p);
    c.ok(!(await p.evaluate(() => Groo.engine.bus.log().some(e => e.type.startsWith('VOICE_')))), 'no voice events: loudness as before');
    await p.close();
  }],

  ['voice: Juniper\'s AI answers (mock): a hint, then "tell me more", with the AI notice first', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&seed=5&flags=voice,voiceAi&ai=mock'); await startTrip(p); await ready(p);
    const audio = [], status = [];
    p.on('request', r => { const m = r.url().match(/audio\/([\w-]+)\./); if (m) audio.push(m[1]); });
    await p.exposeFunction('__st', t => status.push(t));
    await p.evaluate(() => new MutationObserver(() => __st(document.querySelector('#sttext').textContent)).observe(document.querySelector('#sttext'), { childList: true, characterData: true, subtree: true }));
    await p.evaluate(() => {
      let n = 0;
      voice = GrooEngine.createVoice({ bus: Groo.engine.bus, now: Groo.engine.clock.now,
        mic: async () => { await wait(500); return { spoke: true, clip: { audio: new Blob(), mime: '', ms: 500 } }; },
        stt: { name: 'echo', onDevice: true, transcribe: async (cl, h) => ({ text: [`can you give me a hint`, `I think it's ${(h.expected || ['x'])[0]}`, 'tell me more about that'][n++ % 3], alternatives: [], provider: 'echo', ms: 0 }) },
        gate: GrooEngine.createGate({ flag: f => Flags.on(f), consent: () => false, online: () => true }) });
    });
    await firstTreasure(p);
    const u = await p.evaluate(understood);
    c.ok(u.slice(0, 3).join() === 'command:hint,answer:right,command:more', `hint, then the answer, then "tell me more" (${u})`);
    const hello = audio.indexOf('v_ai_hello');
    c.ok(hello >= 0 && audio.filter(a => a === 'v_ai_hello').length === 1, 'Juniper says she is a computer helper, once');
    c.ok(status.some(t => /clue/i.test(t)), 'the hint is shown');
    c.ok(status.includes('You got it!'), 'the answer after the hint is praised');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];


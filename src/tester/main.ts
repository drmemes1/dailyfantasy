// Tester tools (tester.html, docs/LISTENING.md): the owner's tester mode and the on-device speech bench.
// Parked only, like every grown-up screen. Nothing here records to storage or sends audio or words anywhere: clips are
// synthetic voices shipped with the game; "Try your own voice" keeps three seconds in memory and forgets them.
import { trimSilence } from '../engine/voice/ondevice';
import { getClient, sendSignInCode, verifySignInCode } from '../backend/client';
import MODELS from '../../listen/models.json';
import { inBatch, priceModel, type PricePlan, type VoiceLine } from '../voice/plan';

declare global { interface Window { GrooEngine?: any; __bench?: unknown } }
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const P = new URLSearchParams(location.search);
const G = window.GrooEngine;
const DAYS = 30;   // tester mode lasts this long on a device; any visit by the owner renews it

// ---------------------------------------------------------------- parked only
function guardParked() {
  if (P.get('sim') || !G?.parkedWatch) return;   // simulated drives are desk tests (as on the front page)
  const w = G.parkedWatch();
  const check = () => {
    const ok = w.parked(); $('#parkwait').hidden = ok; ($('#page') as any).inert = !ok;
    const st = w.status(); $('#pwwhy').textContent = st.source === 'denied' || st.source === 'unavailable' ? st.reason : '';
  };
  check(); setInterval(check, 500);
}

// ---------------------------------------------------------------- tester mode
type Tester = { uid?: string; until?: number; car?: string };
const saved = () => G?.saved;
const testerOn = (t: Tester) => !!t.uid && (t.until ?? 0) > Date.now();

async function ownerId(): Promise<string | null> {
  const sb = await getClient();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const { data: perms, error } = await sb.rpc('my_admin_permissions');
  return !error && Array.isArray(perms) && perms.includes('*') ? data.user.id : null;   // the owner's role holds every permission
}

async function drawMode() {
  const s = saved(); if (s?.ready) await s.ready;
  const t: Tester = s ? s.get('tester') : {};
  const sb = await getClient();
  const { data } = sb ? await sb.auth.getUser() : { data: { user: null } };
  const user = data.user;
  // Another account signed in on this device: tester mode never applies to it.
  if (testerOn(t) && user && user.id !== t.uid) { s.set('tester', {}); return drawMode(); }
  const on = testerOn(t);
  $('#mode-state').textContent = on ? `On for this device until ${new Date(t.until!).toLocaleDateString()}.` : 'Off.';
  $('#mode-signin').hidden = !!user || on || !sb;
  $('#mode-on').hidden = on || !user;
  $('#mode-off').hidden = !on;
  if (!sb) $('#mode-msg').textContent = 'Accounts are not configured on this copy of Groo, so tester mode cannot be checked.';
  $('#bench').hidden = $('#try').hidden = !on;
  if (on && user && user.id === t.uid) s.set('tester', { ...t, until: Date.now() + DAYS * 864e5 });   // the owner was here: renew
  $('#hey').hidden = !on;
  $('#hey-state').textContent = t.car ? 'On for this car.' : 'Off.';
  $('#hey-on').hidden = !on || !!t.car || !user;
  $('#hey-off').hidden = !t.car;
  $('#voices').hidden = !on || !t.car;
  if (on && t.car) drawVoices(t.car);
  $('#compare').hidden = !on || !t.car;
  if (on && t.car) drawCompare(t.car);
  if (on) drawBench();
}

// ---------------------------------------------------------------- voice samples
// Juniper's ElevenLabs voice saying the same three lines with the best model and the fast model (api/tts, the car's pass).
const SAMPLE_MODES: [string, 'recorded' | 'live'][] = [['Best model (recorded lines)', 'recorded'], ['Fast model (live answers)', 'live']];
const SAMPLE_LINES: [string, string][] = [
  ['Greeting', "Hi, explorers! I'm Juniper. Ready for an adventure? Let's see what we can find out there today."],
  ['Question', "Ooh, here's a good one. Which animal can sleep standing up? Is it a horse, a fish, or a snake?"],
  ['Silly gag', 'Uh-oh. I think a cow just winked at me. Did anyone else see that? No? Just me, then!'],
];
const sampleCache = new Map<string, { url: string; voice: string; credits?: number }>();
let voicesDrawn = false;
function drawVoices(pass: string) {
  if (voicesDrawn) return; voicesDrawn = true;
  const list = $('#voice-list');
  for (const [title, mode] of SAMPLE_MODES) {
    const row = document.createElement('div'); row.className = 'voice';
    const h = document.createElement('h3'); h.textContent = title; row.appendChild(h);
    for (const [label, text] of SAMPLE_LINES) {
      const b = document.createElement('button'); b.className = 'quiet'; b.textContent = '▶ ' + label;
      b.addEventListener('click', () => playSample(pass, mode, text, b)); row.appendChild(b);
    }
    list.appendChild(row);
  }
}
let playing: HTMLAudioElement | null = null;
async function playSample(pass: string, mode: string, text: string, b: HTMLButtonElement, msg = $('#voice-msg')) {
  const key = mode + '|' + text, model = mode.startsWith('model:') ? mode.slice(6) : '';
  let hit = sampleCache.get(key);
  if (!hit) {
    b.disabled = true; msg.textContent = 'Making the sample…';
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Tester ' + pass }, body: JSON.stringify(model ? { text, model, character: 'juniper' } : { text, mode, character: 'juniper' }) });
      if (!r.ok) { msg.textContent = r.status === 429 ? 'The monthly cap is reached.' : r.status === 401 ? 'Turn Hey Groo on for this car again.' : 'Could not make the sample (' + r.status + ').'; return; }
      hit = { url: URL.createObjectURL(await r.blob()), voice: r.headers.get('x-groo-voice') || '', credits: Number(r.headers.get('x-groo-credits') || 0) }; sampleCache.set(key, hit);
    } catch { msg.textContent = 'No connection.'; return; }
    finally { b.disabled = false; }
  }
  msg.textContent = hit.voice.startsWith('elevenlabs') ? 'Spoken by ElevenLabs (' + hit.voice.split(':')[1] + ')' + (hit.credits ? ', ' + fmtN(hit.credits) + ' credits.' : '.') : 'Spoken by the OpenAI fallback: ElevenLabs is not set up yet.';
  if (playing) playing.pause();
  playing = new Audio(hit.url); playing.play().catch(() => { msg.textContent += ' Tap again to play.'; });
}

// ---------------------------------------------------------------- compare models
// Every ElevenLabs speech model, in Juniper's voice, priced in credits and dollars (api/tts {models:true} and {model},
// the tester car only; api/credits for the plan and the price of a credit; voice/lines.json for the library's size).
const LIVE_CHARS = 150, LIVE_ANSWERS = 100;   // a typical Hey Groo answer, and a month of them for one family
type Model = { model_id: string; name: string; description?: string; credits_per_char: number };
type Plan = PricePlan & { models?: { best: string; fast: string } };
let compareDrawn = false;
const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');
const fmtUsd = (n: number) => '$' + (n < 100 ? n.toFixed(2) : Math.round(n).toLocaleString('en-US'));
async function drawCompare(pass: string) {
  if (compareDrawn) return; compareDrawn = true;
  const box = $('#compare-table'), msg = $('#compare-msg'), auth = { authorization: 'Tester ' + pass };
  try {
    const [mr, cr, lr] = await Promise.all([
      fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body: '{"models":true}' }),
      fetch('/api/credits', { headers: auth }),
      fetch('/voice/lines.json').catch(() => null),
    ]);
    if (!mr.ok || !cr.ok) { box.textContent = mr.status === 401 || cr.status === 401 ? 'Turn Hey Groo on for this car again.' : 'Could not read the models (' + (mr.ok ? cr.status : mr.status) + ').'; compareDrawn = false; return; }
    const models = await mr.json() as Model[], plan = await cr.json() as Plan & { remaining: number; source: string };
    const lines = lr && lr.ok ? ((await lr.json()) as { lines: VoiceLine[] }).lines : [];
    const libChars = lines.filter(inBatch).reduce((a, l) => a + l.text.length, 0);
    const farChars = lines.filter(l => !inBatch(l)).reduce((a, l) => a + l.text.length, 0);
    const tag = (id: string) => id === plan.models?.best ? ' · now: recorded lines' : id === plan.models?.fast ? ' · now: live answers' : '';
    const esc = (t: string) => t.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
    box.innerHTML = `<p class="muted">Your plan: ${fmtN(plan.limit)} credits a month, ${fmtN(plan.reserve)} kept back for live answers; ${fmtN(plan.remaining)} left now${plan.source === 'estimate' ? ' (Groo’s estimate)' : ''}. ` +
      (libChars ? `The library this month’s plan records is ${fmtN(libChars)} characters` + (farChars ? `; landmarks far from home add ${fmtN(farChars)} more, recorded the first time the car nears each.` : '.') : 'The library’s size is not in this copy of the game yet.') + `</p>
      <div style="overflow-x:auto"><table><thead><tr><th>Model</th><th class="n">Credits a character</th><th class="n">$ per 1,000 characters</th>${libChars ? '<th class="n">Whole library</th>' : ''}<th class="n">${LIVE_ANSWERS} live answers</th></tr></thead><tbody>${
      models.map(m => { const p = priceModel(m.credits_per_char, plan, libChars, LIVE_ANSWERS * LIVE_CHARS); return `<tr><td><strong>${esc(m.name)}</strong><small class="muted" style="display:block">${esc(m.model_id)}${tag(m.model_id)}</small></td>` +
        `<td class="n">${m.credits_per_char}</td><td class="n">${fmtUsd(p.per1k)}</td>` +
        (libChars ? `<td class="n">${fmtN(p.lib)} credits<br>${fmtUsd(p.libUsd)} · ${p.months} month${p.months === 1 ? '' : 's'}</td>` : '') +
        `<td class="n">${fmtN(p.live)} credits<br>${fmtUsd(p.liveUsd)}</td></tr>`; }).join('')
      }</tbody></table></div>
      <p class="muted">“Whole library” is every line recorded with that one model; “months” is how many months of Starter that takes, keeping ${fmtN(plan.reserve)} credits back each month. A live answer is about ${LIVE_CHARS} characters.</p>`;
    const list = document.createElement('div');
    for (const m of models) {
      const row = document.createElement('div'); row.className = 'voice';
      const h = document.createElement('h3'); h.textContent = m.name + tag(m.model_id); row.appendChild(h);
      for (const [label, text] of SAMPLE_LINES) {
        const b = document.createElement('button'); b.className = 'quiet'; b.textContent = '▶ ' + label;
        b.addEventListener('click', () => playSample(pass, 'model:' + m.model_id, text, b, msg)); row.appendChild(b);
      }
      list.appendChild(row);
    }
    box.appendChild(list);
  } catch { box.textContent = 'No connection.'; compareDrawn = false; }
}

function wireMode() {
  let email = '';
  $('#email-form').addEventListener('submit', async e => {
    e.preventDefault(); email = ($('#email') as HTMLInputElement).value.trim();
    const r = await sendSignInCode(email, '/tester.html');
    $('#mode-msg').textContent = r.ok ? 'Check your email for the code.' : 'Could not send the code: ' + r.error;
    if (r.ok) { $('#email-form').hidden = true; $('#code-form').hidden = false; }
  });
  $('#code-form').addEventListener('submit', async e => {
    e.preventDefault();
    const r = await verifySignInCode(email, ($('#code') as HTMLInputElement).value);
    $('#mode-msg').textContent = r.ok ? '' : 'That code did not work: ' + r.error;
    drawMode();
  });
  $('#mode-on').addEventListener('click', async () => {
    const id = await ownerId();
    if (!id) { $('#mode-msg').textContent = 'Tester mode is only for the owner\'s account.'; return; }
    saved().set('tester', { uid: id, until: Date.now() + DAYS * 864e5 }); $('#mode-msg').textContent = 'Tester mode is on for this device.'; drawMode();
  });
  // Hey Groo: the owner, signed in, issues this car a pass (only its hash is kept on the server). Off revokes it.
  $('#hey-on').addEventListener('click', async () => {
    const sb = await getClient(), id = await ownerId();
    if (!sb || !id) { $('#mode-msg').textContent = 'Hey Groo can only be turned on by the owner\'s account.'; return; }
    const { data, error } = await sb.rpc('tester_car_issue');
    if (error || typeof data !== 'string') { $('#mode-msg').textContent = 'Could not turn Hey Groo on: ' + (error?.message || 'no pass'); return; }
    saved().set('tester', { ...saved().get('tester'), car: data }); $('#mode-msg').textContent = 'Hey Groo is on for this car.'; drawMode();
  });
  $('#hey-off').addEventListener('click', async () => {
    const sb = await getClient();
    if (sb) await sb.rpc('tester_car_revoke').then(() => {}, () => {});
    const { car: _gone, ...rest } = saved().get('tester') as Tester; saved().set('tester', rest); $('#mode-msg').textContent = 'Hey Groo is off.'; drawMode();
  });
  $('#mode-off').addEventListener('click', () => { saved().set('tester', {}); $('#mode-msg').textContent = 'Tester mode is off.'; drawMode(); });
}

// ---------------------------------------------------------------- the speech worker
type Msg = { t: string; [k: string]: any };
let worker: Worker | null = null, loaded = '';
function rpc(send: Msg, until: (m: Msg) => boolean, onMsg?: (m: Msg) => void): Promise<Msg> {
  worker = worker || new Worker('/listen-worker.js', { type: 'module' });
  return new Promise((ok, no) => {
    const h = (ev: MessageEvent<Msg>) => {
      const m = ev.data; onMsg?.(m);
      if (m.t === 'error') { worker!.removeEventListener('message', h); no(new Error(m.message)); }
      else if (until(m)) { worker!.removeEventListener('message', h); ok(m); }
    };
    worker!.addEventListener('message', h);
    worker!.postMessage(send, send.audio ? [send.audio.buffer] : []);
  });
}
async function gpu(): Promise<boolean> {
  try { return !!(navigator as any).gpu && !!(await (navigator as any).gpu.requestAdapter()); } catch { return false; }
}
async function load(id: string, device: 'webgpu' | 'wasm', onBytes: (got: number) => void) {
  const m = MODELS.models.find(x => x.id === id)!;
  const files: Record<string, number> = {};
  const r = await rpc({ t: 'load', model: id, dtype: m.dtype, device }, x => x.t === 'ready',
    x => { if (x.t === 'progress') { files[x.file] = x.loaded; onBytes(Object.values(files).reduce((a, b) => a + b, 0)); } });
  loaded = id; return r.ms as number;
}
let req = 0;
async function recognize(audio: Float32Array): Promise<{ text: string; ms: number; wall: number }> {
  const t0 = performance.now(), id = ++req;
  const r = await rpc({ t: 'run', req: id, audio }, x => x.t === 'result' && x.req === id);
  return { text: r.text, ms: r.ms, wall: Math.round(performance.now() - t0) };
}

// ---------------------------------------------------------------- audio helpers
async function decode16k(buf: ArrayBuffer): Promise<Float32Array> {
  const probe = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf.slice(0));
  const ctx = new OfflineAudioContext(1, Math.ceil(probe.duration * 16000), 16000);
  const src = ctx.createBufferSource(); src.buffer = probe; src.connect(ctx.destination); src.start();
  return (await ctx.startRendering()).getChannelData(0).slice();
}
/** Road noise for the bench: low rumble (brown noise) and an engine hum, at about 5 dB below the voice. Seeded. */
function withRoadNoise(a: Float32Array, snrDb = 5): Float32Array {
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  const n = new Float32Array(a.length); let b = 0;
  for (let i = 0; i < a.length; i++) { b = (b + 0.02 * rnd()) / 1.02; n[i] = b * 3.5 + 0.3 * Math.sin(2 * Math.PI * 85 * i / 16000) * (0.6 + 0.4 * Math.sin(i / 9000)); }
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((t, v) => t + v * v, 0) / x.length) || 1e-9;
  const voice = rms(a.filter(v => Math.abs(v) > 0.01)), k = voice / rms(n) / Math.pow(10, snrDb / 20);
  return a.map((v, i) => Math.max(-1, Math.min(1, v + n[i] * k)));
}
export { trimSilence };
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
const heard = (text: string, accept: string[]) => accept.some(a => (' ' + norm(text) + ' ').includes(' ' + norm(a) + ' ') || norm(text).includes(norm(a)));

/** Frame timing on this page while the worker recognizes: the map runs on the same main thread in the car. */
function frameWatch() {
  const gaps: number[] = []; let last = performance.now(), on = true;
  const f = (t: number) => { gaps.push(t - last); last = t; if (on) requestAnimationFrame(f); };
  requestAnimationFrame(f);
  return () => { on = false; const g = gaps.slice(1); const avg = g.length ? 1000 / (g.reduce((a, b) => a + b, 0) / g.length) : 0;
    return { fps: Math.round(avg), worstMs: Math.round(Math.max(0, ...g)), long: g.filter(x => x > 100).length }; };
}
const heap = () => { const m = (performance as any).memory; return m ? Math.round(m.usedJSHeapSize / 1e6) : null; };

// ---------------------------------------------------------------- the bench
const RUNTIME_MB = 26;   // ort-wasm-simd-threaded.asyncify.wasm, shared by all models
let sizes: Record<string, number> = {};
async function drawBench() {
  try { sizes = (await (await fetch('/models/sizes.json')).json()).sizes; } catch { sizes = {}; }
  const hasGpu = await gpu();
  $('#env').innerHTML = `<p class="muted">This device: <b>${hasGpu ? 'WebGPU available' : 'no WebGPU, so WASM (the processor)'}</b> · ${navigator.hardwareConcurrency || '?'} cores${(navigator as any).deviceMemory ? ' · ' + (navigator as any).deviceMemory + ' GB memory' : ''} · ${self.crossOriginIsolated ? 'multi-threaded' : 'single-threaded (no cross-origin isolation)'}</p>
    <label for="device">Run on</label><select id="device"><option value="auto">Automatic (${hasGpu ? 'WebGPU' : 'WASM'})</option><option value="wasm">WASM only</option>${hasGpu ? '<option value="both">Both, to compare</option>' : ''}</select>`;
  $('#models').innerHTML = MODELS.models.map((m, i) => `<label class="tick"><input type="checkbox" value="${m.id}" ${i < 3 ? 'checked' : ''}><span>${m.name}<small>${sizes[m.id] ? Math.round(sizes[m.id] / 1e6) + ' MB' : '?'} (plus the ${RUNTIME_MB} MB runtime, downloaded once for all)</small></span></label>`).join('');
}

type Row = { model: string; device: string; downloadMB: number; loadMs: number; firstMs: number; avgMs: number; maxMs: number;
  clean: string; noisy: string; fps: number; worstFrameMs: number; heapMB: number | null; verdict: string; clips: { id: string; noisy: boolean; text: string; ms: number; ok: boolean }[] };

async function runBench() {
  const ids = [...document.querySelectorAll<HTMLInputElement>('#models input:checked')].map(x => x.value);
  if (!ids.length) return;
  const mode = ($('#device') as HTMLSelectElement).value, hasGpu = await gpu();
  const devices: ('webgpu' | 'wasm')[] = mode === 'both' ? ['webgpu', 'wasm'] : mode === 'wasm' || !hasGpu ? ['wasm'] : ['webgpu'];
  const noise = ($('#noise') as HTMLInputElement).checked;
  ($('#run') as HTMLButtonElement).disabled = true; $('#progress').hidden = false; $('#bench-msg').textContent = '';
  const say = (t: string, frac: number) => { $('#progress-text').textContent = t; $('#progress-bar').style.width = Math.round(frac * 100) + '%'; };
  const meta = await (await fetch('/bench/clips.json')).json();
  const clips: { id: string; accept: string[]; audio: Float32Array }[] = [];
  for (const c of meta.clips) clips.push({ id: c.id, accept: c.accept, audio: await decode16k(await (await fetch(`/bench/${c.id}.mp3`)).arrayBuffer()) });
  const rows: Row[] = [];
  try {
    for (const id of ids) for (const device of devices) {
      const name = MODELS.models.find(m => m.id === id)!.name, total = (sizes[id] || 0) / 1e6;
      say(`${name}: loading on ${device}…`, 0);
      const loadMs = await load(id, device, got => say(`${name}: downloading ${Math.round(got / 1e6)} of ${Math.round(total)} MB (kept on this device afterwards)`, total ? got / 1e6 / total : 0));
      const first = await recognize(trimSilence(clips[0].audio));   // the first run warms the model up; reported on its own
      const runs: Row['clips'] = [], stop = frameWatch();
      const jobs = clips.flatMap(c => noise ? [{ c, noisy: false }, { c, noisy: true }] : [{ c, noisy: false }]);
      for (const [i, j] of jobs.entries()) {
        say(`${name} on ${device}: clip ${i + 1} of ${jobs.length}`, (i + 1) / jobs.length);
        const r = await recognize(trimSilence(j.noisy ? withRoadNoise(j.c.audio) : j.c.audio.slice()));
        runs.push({ id: j.c.id, noisy: j.noisy, text: r.text, ms: r.wall, ok: heard(r.text, j.c.accept) });
      }
      const fr = stop(), ms = runs.map(r => r.ms), avg = Math.round(ms.reduce((a, b) => a + b, 0) / ms.length), max = Math.max(...ms);
      const c = runs.filter(r => !r.noisy), n = runs.filter(r => r.noisy);
      const smooth = fr.long === 0;
      const verdict = max > 3000 || !smooth ? 'FAIL' : avg > 1500 ? 'PASS (slower than the 1.5 s target)' : 'PASS';
      rows.push({ model: name, device, downloadMB: Math.round(total), loadMs, firstMs: first.wall, avgMs: avg, maxMs: max,
        clean: `${c.filter(r => r.ok).length}/${c.length}`, noisy: n.length ? `${n.filter(r => r.ok).length}/${n.length}` : '-',
        fps: fr.fps, worstFrameMs: fr.worstMs, heapMB: heap(), verdict, clips: runs });
      drawResults(rows);
      await rpc({ t: 'unload' }, x => x.t === 'unloaded'); loaded = '';
    }
    say('Done.', 1);
  } catch (e) {
    $('#bench-msg').textContent = 'The bench stopped: ' + (e as Error).message; $('#bench-msg').className = 'msg bad';
  }
  ($('#run') as HTMLButtonElement).disabled = false;
  window.__bench = { env: { webgpu: hasGpu, cores: navigator.hardwareConcurrency, isolated: self.crossOriginIsolated, ua: navigator.userAgent }, rows };
}

function drawResults(rows: Row[]) {
  const cell = (v: unknown, c = 'n') => `<td class="${c}">${v}</td>`;
  $('#results').innerHTML = `<table><thead><tr><th>Model</th><th>On</th><th class="n">Download</th><th class="n">Load</th><th class="n">First</th><th class="n">Per clip</th><th class="n">Slowest</th><th class="n">Heard right</th><th class="n">With noise</th><th class="n">Screen</th><th>Result</th></tr></thead><tbody>${
    rows.map(r => `<tr><td>${r.model}</td><td>${r.device === 'webgpu' ? 'WebGPU' : 'WASM'}</td>${cell(r.downloadMB + ' MB')}${cell((r.loadMs / 1000).toFixed(1) + ' s')}${cell((r.firstMs / 1000).toFixed(2) + ' s')}${cell((r.avgMs / 1000).toFixed(2) + ' s')}${cell((r.maxMs / 1000).toFixed(2) + ' s')}${cell(r.clean)}${cell(r.noisy)}${cell(r.fps + ' fps, worst ' + r.worstFrameMs + ' ms')}<td class="${r.verdict.startsWith('FAIL') ? 'fail' : 'pass'}">${r.verdict}</td></tr>`).join('')
  }</tbody></table><p class="muted">Limits: a result within 1.5 s of the end of a 3-second clip (3 s at most), and no frame longer than 100 ms on this page while it works.${rows[0]?.heapMB != null ? ' Page memory now: ' + rows[rows.length - 1].heapMB + ' MB (the worker\'s own memory is not counted).' : ''}</p>
  <details><summary>What each clip was heard as (synthetic voices)</summary>${rows.map(r => `<h3>${r.model} · ${r.device}</h3><ul>${r.clips.map(c => `<li>${c.ok ? '✓' : '✗'} ${c.id}${c.noisy ? ' (noise)' : ''}: “${c.text.replace(/[<>&]/g, '')}” · ${(c.ms / 1000).toFixed(2)} s</li>`).join('')}</ul>`).join('')}</details>`;
  $('#copy').hidden = false;
}

function copyResults() {
  const b = window.__bench as any; if (!b) return;
  const lines = [`Groo speech bench · ${new Date().toLocaleString()}`, `WebGPU: ${b.env.webgpu ? 'yes' : 'no'} · cores ${b.env.cores} · ${b.env.isolated ? 'multi' : 'single'}-threaded`, b.env.ua,
    ...b.rows.map((r: Row) => `${r.model} (${r.device}): download ${r.downloadMB} MB, load ${(r.loadMs / 1000).toFixed(1)} s, first ${(r.firstMs / 1000).toFixed(2)} s, per clip ${(r.avgMs / 1000).toFixed(2)} s, slowest ${(r.maxMs / 1000).toFixed(2)} s, heard ${r.clean} clean / ${r.noisy} noisy, ${r.fps} fps worst ${r.worstFrameMs} ms, ${r.verdict}`)];
  navigator.clipboard.writeText(lines.join('\n')).then(() => { $('#bench-msg').textContent = 'Copied.'; }, () => { $('#bench-msg').textContent = 'Copy is not allowed here; the table above has everything.'; });
}

// ---------------------------------------------------------------- try your own voice (grown-ups; in memory only)
async function tryVoice() {
  const out = $('#try-out');
  try {
    if (!loaded) { out.textContent = 'Loading Moonshine tiny…'; await load('moonshine-tiny', (await gpu()) ? 'webgpu' : 'wasm', () => {}); }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const rec = new MediaRecorder(stream), parts: Blob[] = [];
    rec.ondataavailable = e => parts.push(e.data);
    out.textContent = 'Listening for 3 seconds…';
    const done = new Promise(ok => { rec.onstop = ok; });
    rec.start(); setTimeout(() => rec.stop(), 3000); await done;
    stream.getTracks().forEach(t => t.stop());
    const audio = await decode16k(await new Blob(parts).arrayBuffer()); parts.length = 0;
    const r = await recognize(trimSilence(audio));
    out.textContent = `Heard: “${r.text.trim()}” in ${(r.wall / 1000).toFixed(2)} s (${loaded}). Nothing was kept.`;
  } catch (e) { out.textContent = 'Could not listen: ' + (e as Error).message; }
}

guardParked(); wireMode(); drawMode();
$('#run').addEventListener('click', runBench);
$('#copy').addEventListener('click', copyResults);
$('#try-go').addEventListener('click', tryVoice);

// together.js: the family layer of the drive. Roll call while parked, whose turn it is, Juniper's little lines between
// treasures, family games in the quiet gaps, and family moment cards.
//
// Everything here stays on this device. Riders' names and moment cards live in this browser's storage. No voice is recorded:
// the microphone only tells Juniper that somebody has spoken. Each part is switched on by a flag in flags.json.
// It uses the game's own helpers from index.html (clip, listen, say, card, reward, chime and friends)
// and the engines: S (the session, which decides what may talk) and E (game time and seeded randomness).
const Together = (() => {
  const EMOJI = { fox: '🦊', bear: '🐻', owl: '🦉', turtle: '🐢', rabbit: '🐰', dolphin: '🐬', lion: '🦁', panda: '🐼', frog: '🐸', unicorn: '🦄', octopus: '🐙', dino: '🦕' };
  const BAND_NAMES = { '4-6': '4 to 6', '7-10': '7 to 10', 'grown-up': 'Grown-up' };
  const MOMENTS = 'groo_moments', USED = 'groo_used';
  let turns = null, pace = null, pack = null, log = [], t0 = 0, gameTurn = 0, logOn = false;
  const on = f => Flags.on(f);
  const RL = E.rng.fork('family');
  const pickOne = a => RL.pick(a);
  const store = () => { try { return localStorage; } catch (e) { return null; } };
  const used = (() => { try { return new Set(JSON.parse(store().getItem(USED) || '[]')); } catch (e) { return new Set(); } })();
  const markUsed = id => { used.add(id); try { store().setItem(USED, JSON.stringify([...used].slice(-300))); } catch (e) {} };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // The layer log: what fired and when. Shown on screen in simulated drives (&log=1), and kept in window.GrooLog for tests.
  function note(layer, what) {
    const e = { t: Math.round((T() - t0) / 1000), layer, what };
    log.push(e); window.GrooLog = log;
    if (logOn) {
      const el = $('#layerlog'); el.style.display = 'block';
      el.innerHTML = log.slice(-12).map(x => `<div><b>${Math.floor(x.t / 60)}:${String(x.t % 60).padStart(2, '0')}</b> ${esc(x.layer)} <span>${esc(x.what)}</span></div>`).join('');
    }
  }

  // ---------------------------------------------------------------- saying a rider's name
  // Juniper says the first name if the names pack is on and the name is on her list; otherwise she says the rider's callsign.
  const key = n => String(n || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  async function loadPack() {
    if (!on('namesPack') || !Family.namesOn()) { pack = null; return; }
    try {
      const c = await caches.open('groo-names-1');
      let r = await c.match('pack');
      if (!r) { const f = await fetch('names/pack.json'); if (!f.ok) throw 0; await c.put('pack', f.clone()); r = f; }
      pack = (await r.json()).names || null;
    } catch (e) { try { pack = (await (await fetch('names/pack.json')).json()).names; } catch (x) { pack = null; } }
  }
  async function playData(b64) {
    try {
      if (ctx.state !== 'running') await ctx.resume();
      const bin = atob(b64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const b = await ctx.decodeAudioData(u.buffer);
      await new Promise(res => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(out); s.onended = () => { if (playing === s) playing = null; res(); }; playing = s; s.start(); });
    } catch (e) {}
  }
  const spoken = r => (pack && pack[key(r.name)] ? 'name' : r.callsign ? 'callsign' : null);
  async function sayName(r) {
    if (!r) return;
    if (pack && pack[key(r.name)]) return playData(pack[key(r.name)]);
    if (r.callsign) return clip(r.callsign);
  }
  const callName = r => { const c = r.callsign && Content.get(r.callsign); return c ? c.text : null; };

  // ---------------------------------------------------------------- start of the trip
  function begin() {
    t0 = T();
    if (SIM && P.get('riders')) {   // simulated family: &riders=Mia:4-6,Leo:7-10,Dad:grown-up:driver&energy=calm
      Family.useTemporary(Family.parse(P.get('riders')));
      const f = Flags.all();
      for (const n of ['rollCall', 'turnTaking', 'energy', 'familyGames']) if (!(P.get('flags') || '').includes('-' + n)) f[n] = true;
      Flags._set(f);
      logOn = true;
      const cs = Content.query('callsign');
      Family.useTemporary(Family.riders().map((r, i) => (r.callsign ? r : { ...r, callsign: (cs[i] || {}).id || null })));
    } else Family.load();
    if (SIM && P.get('energy')) Family.setEnergy(P.get('energy'));
    if (P.get('log') === '1') logOn = true;
    turns = on('turnTaking') ? makeTurns(Family) : null;
    if (on('energy') || on('familyGames')) pace = Pace.make({ energy: on('energy') ? Family.energy() : 'lively', now: T(), rand: E.rng.fork('pace').next });
    note('start', `seed ${E.seed} · energy ${pace ? pace.energy() : 'off'} · ${Family.riders().map(r => r.name + (r.driver ? ' (driver)' : '')).join(', ') || 'no riders'}`);
    buildFamilyPanel();
    return loadPack();
  }
  async function rollCall() {
    const rs = Family.riders();
    if (!on('rollCall') || !rs.length) return;
    say('Roll call'); await clip('crew_intro');
    let i = 0;
    for (const r of rs) {
      say((EMOJI[r.avatar] || '') + ' ' + r.name + (r.driver ? ' · driver' : ''));
      await sayName(r);
      await clip(r.driver ? 'hello_driver' : 'hello' + (i++ % 3 + 1));
      note('roll call', r.name + (r.driver ? ' (driver, ' + (r.joins ? 'plays along' : 'never asked') + ')' : '') + ' · ' + (spoken(r) || 'no name said'));
    }
    await clip('hello_all');
  }

  // ---------------------------------------------------------------- who a treasure question is for
  function choose() {
    if (!turns || !Family.eligible().length) return null;
    const t = turns.target();
    if (!t) return null;
    if (t.tier === 'g' && !D.questions.some(q => q.tier === 'g')) t.tier = 'b';   // no grown-up questions yet
    t.label = t.kind === 'one' ? t.who[0].name + "'s turn" : t.kind === 'kids' ? "Kids' turn" : t.kind === 'grownups' ? "Grown-ups' turn" : 'Everybody!';
    return t;
  }
  async function announce(t) {
    say(t.label);
    note('turn', t.label + ' · ' + { e: 'little', b: 'big', g: 'grown-up' }[t.tier] + ' question');
    if (t.kind === 'one') { await sayName(t.who[0]); await clip(spoken(t.who[0]) ? 'to_you' + (1 + RL.int(3)) : 'to_you2'); }
    else await clip('to_' + t.kind);
  }

  // ---------------------------------------------------------------- pacing
  // Called by the drive's tick. When pacing is on it decides when a treasure may come; otherwise the old rule stays.
  function encounterOk(now, dueByRoad, legacy) {
    if (pace && pace.quiet()) return false;
    if (pace && on('familyGames') && pace.game(now)) return false;   // a family game that is due gets this gap
    if (pace && on('energy')) return pace.encounter(now, dueByRoad);
    return legacy;
  }
  function fired(layer, what) {
    if (pace) pace.fired(layer, T());
    if (layer === 'encounter') note('encounter', what || 'treasure');
  }
  const spotted = () => { if (pace) pace.fired('ambient', T()); };   // an I spy moment counts as Juniper's little line
  // Family games and little lines are encounter modules (src/engine/encounters): the engine runs them when the session is free.
  const lines = () => Content.query('line').filter(i => i.id.startsWith('amb_'));
  E.encounters.register({ kind: 'family_game', priority: 40, check: now => !!pace && on('familyGames') && pace.game(now) && games().length > 0 && 'next', run: k => runGame(k === 'next' ? null : k) });
  E.encounters.register({ kind: 'ambient', priority: 50, check: now => !!pace && on('energy') && pace.ambient(now) && lines().length > 0 && 'line', run: () => ambient() });
  E.encounters.register({ kind: 'notice', priority: 99, check: () => null, run: async v => { say(v ? 'Quiet time' : 'Watching for treasure'); await clip(v ? 'quiet_on' : 'quiet_off'); } });
  async function ambient() {
    const all = lines();
    let pool = all.filter(i => !used.has(i.id));
    if (!pool.length) { all.forEach(i => used.delete(i.id)); pool = all; }
    const it = pickOne(pool);
    pace.fired('ambient', T()); markUsed(it.id); note('ambient', it.id);
    say(it.text.length > 60 ? 'Juniper says…' : it.text);
    await clip(it.voice.say);
    say('Watching for treasure');
  }
  function setQuiet(v, speak = true) {
    if (!pace) pace = Pace.make({ energy: Family.energy(), now: T(), rand: E.rng.fork('pace').next });
    if (pace.quiet() === !!v) return;
    pace.setQuiet(v); note('quiet', v ? 'on' : 'off');
    const b = $('#famquiet'); if (b) { b.setAttribute('aria-pressed', !!v); b.querySelector('span').textContent = v ? 'Quiet time is on' : 'Quiet time'; }
    if (speak) E.encounters.trigger('notice', !!v);
  }

  // ---------------------------------------------------------------- family games
  const games = () => Content.query('game');
  const fits = (p, band) => !band || p.ages.includes('all') || p.ages.includes(band);
  function prompt(g, band) {
    const all = g.data.prompts.filter(p => fits(p, band));
    const list = all.length ? all : g.data.prompts.filter(p => p.ages.includes('all'));
    let pool = list.filter(p => !used.has(p.id));
    if (!pool.length) { list.forEach(p => used.delete(p.id)); pool = list; }
    const p = pickOne(pool); markUsed(p.id); return p;
  }
  function show(g, q, st) { card('ask', { where: 'Family game · ' + g.text, q, st }); $('#where2').textContent = ''; }
  async function turn(g, r, line, q, quietName) {
    show(g, q, r ? r.name + "'s turn" : 'Your turn');
    if (r && !quietName) { say(r.name + "'s turn"); await sayName(r); }
    if (line) await clip(line);
    show(g, q, micAn && !micSilent ? 'Listening…' : 'Say it out loud!');
    const heard = await listen(g.data.listen);
    if (heard) { show(g, q, 'Lovely!'); await clip('praise' + (1 + RL.int(6))); }
    note('game turn', (r ? r.name : 'someone') + (heard ? ' spoke' : ' (quiet)'));
    return heard;
  }
  // A family game on demand (the parked game buttons, or the voice hook): runs if nothing else is talking.
  function play(kind) {
    const all = games();
    if (!all.length || (kind && !all.some(x => x.data.kind === kind || x.id === kind))) return Promise.resolve(false);
    return E.encounters.trigger('family_game', kind || null);
  }
  async function runGame(kind) {
    const all = games();
    const g = kind ? all.find(x => x.data.kind === kind || x.id === kind) : all[gameTurn++ % all.length];
    if (!g) return 'skipped';
    if (pace) pace.fired('game', T());
    note('game', g.data.kind);
    $('#card').classList.add('on'); $('#game').classList.add('asking');
    show(g, g.text, ''); say('Family game');
    await chime(); await clip(g.voice.intro);
    let people = turns ? turns.order() : Family.eligible();
    people = people.slice(0, 5);
    const band = turns ? turns.bandOf(people) : null;
    const k = g.data.kind, players = people.length ? people : [null, null, null];   // no roll call: three open turns
    const opener = i => (people.length ? null : i ? 'next_person' : 'first_person');
    let shared = [];
    if (k === 'ask_each') {
      for (let i = 0; i < players.length; i++) {
        const a = players[i], b = people.length > 1 ? people[(i + 1) % people.length] : null;
        const p = prompt(g, b ? b.band : band);
        const q = a && b ? `${a.name}, ask ${b.name}: ${p.text}` : p.text;
        show(g, q, a ? a.name + "'s turn" : 'Your turn');
        if (a) { say(a.name + ' asks'); await sayName(a); await clip(b ? 'ask_ask' : 'ask_anyone'); if (b) await sayName(b); }
        else await clip(opener(i));
        await clip(p.voice);
        await turn(g, a, null, q, true);
      }
    } else {
      const p = prompt(g, band);
      show(g, p.text, ''); await clip(p.voice);
      const line = { share_moment: 'your_turn', story_chain: 'story_next', would_you_rather: 'wyr_next', memory_chain: 'memory_next' }[k];
      const rounds = k === 'story_chain' && players.length <= 2 ? 2 : 1;
      for (let n = 0; n < rounds; n++) for (let i = 0; i < players.length; i++) {
        const r = players[i];
        if (!r) await clip(opener(i));
        if (await turn(g, r, r ? line : null, p.text) && r) shared.push(r.name);
      }
      if (k === 'story_chain') { show(g, p.ending, 'The end'); await clip(p.endVoice); }
      if (g.data.reward === 'moment') {
        saveMoment({ date: new Date(T()).toISOString().slice(0, 10), title: g.text, prompt: p.text, who: [...new Set(shared)] });
        reward('star', 'A new family moment', p.text.length > 40 ? 'card saved' : p.text);
        await clip('moment_saved');
        note('moment', 'card saved');
      }
    }
    await clip('game_end');
    await wait(1500);
    $('#card').classList.remove('on'); $('#game').classList.remove('asking'); say('Watching for treasure');
    if (pace) pace.fired('game', T());
    return 'done';
  }

  // ---------------------------------------------------------------- family moment cards: date, question and who played. Never what was said.
  function moments() { try { return JSON.parse(store().getItem(MOMENTS) || '[]'); } catch (e) { return []; } }
  function saveMoment(m) {
    const list = moments(); list.push({ date: m.date, title: String(m.title).slice(0, 40), prompt: String(m.prompt).slice(0, 160), who: (m.who || []).slice(0, 8).map(n => String(n).slice(0, 20)) });
    try { store().setItem(MOMENTS, JSON.stringify(list.slice(-100))); } catch (e) {}
    showMoments();
  }
  function showMoments() {
    const box = $('#moments'); if (!box) return;
    const list = moments();
    box.style.display = on('familyGames') && list.length ? '' : 'none';
    $('#momentlist').innerHTML = list.slice(-12).reverse().map(m => `<div class="moment"><small>${esc(m.date)} · ${esc(m.title)}</small><b>${esc(m.prompt)}</b><span>${m.who.length ? esc(m.who.join(', ')) : 'The whole car'}</span></div>`).join('');
  }

  // ---------------------------------------------------------------- the family panel inside Ask Groo (parked only)
  function buildFamilyPanel() {
    const box = $('#famrow'); if (!box) return;
    box.style.display = on('familyGames') || on('energy') ? '' : 'none';
    const g = $('#famgames'); g.innerHTML = '';
    if (on('familyGames')) for (const x of games()) {
      const b = document.createElement('button'); b.textContent = x.text;
      b.onclick = () => { if (!parked()) return; closeAsk(); play(x.id); };
      g.appendChild(b);
    }
    const q = $('#famquiet'); q.style.display = on('energy') ? '' : 'none';
    q.onclick = () => { if (parked()) setQuiet(!(pace && pace.quiet())); };
  }

  // ---------------------------------------------------------------- roll call screen (start screen, parked)
  let editing = null;
  function setupUI() {
    const crew = $('#crew'); if (!crew) return;
    crew.style.display = on('rollCall') ? '' : 'none';
    $('#energyopt').style.display = on('energy') ? '' : 'none';
    $('#namesopt').style.display = on('rollCall') && on('namesPack') ? '' : 'none';
    Family.load();
    document.querySelectorAll('#energyopt button').forEach(b => {
      b.setAttribute('aria-pressed', b.dataset.e === Family.energy());
      b.onclick = () => { Family.setEnergy(b.dataset.e); document.querySelectorAll('#energyopt button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
    });
    $('#nameson').checked = Family.namesOn();
    $('#nameson').onchange = e => Family.setNames(e.target.checked);
    // the form
    $('#cfavatars').innerHTML = Family.AVATARS.map(a => `<button type="button" data-a="${a}" aria-label="${a}">${EMOJI[a]}</button>`).join('');
    $('#cfbands').innerHTML = Family.BANDS.map(b => `<button type="button" data-b="${b}">${BAND_NAMES[b]}</button>`).join('');
    $('#cfcall').innerHTML = Content.query('callsign').map(c => `<option value="${esc(c.id)}">${esc(c.text)}</option>`).join('');
    Cars.load().then(() => { $('#cfride').innerHTML = '<option value="">No favourite</option>' + Cars.SHAPES.filter(s => s.status === 'ready').map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.kind ? ' · ' + esc(s.kind) : ''}</option>`).join(''); });
    $('#cfavatars').onclick = e => { const b = e.target.closest('button'); if (b) pressOnly('#cfavatars', b); };
    $('#cfbands').onclick = e => { const b = e.target.closest('button'); if (b) pressOnly('#cfbands', b); };
    $('#cfdriver').onchange = e => { $('#cfjoinsrow').style.display = e.target.checked ? '' : 'none'; };
    $('#crewadd').onclick = () => edit(null);
    $('#cfcancel').onclick = () => { $('#crewform').style.display = 'none'; editing = null; };
    $('#cfremove').onclick = () => { if (editing) Family.remove(editing); $('#crewform').style.display = 'none'; editing = null; drawCrew(); };
    $('#cfsave').onclick = () => {
      const pressed = s => { const b = document.querySelector(s + ' [aria-pressed="true"]'); return b ? b.dataset.a || b.dataset.b : null; };
      Family.put({ id: editing, name: $('#cfname').value, band: pressed('#cfbands'), avatar: pressed('#cfavatars'), callsign: $('#cfcall').value, ride: $('#cfride').value, driver: $('#cfdriver').checked, joins: $('#cfjoins').checked });
      $('#crewform').style.display = 'none'; editing = null; drawCrew();
    };
    drawCrew(); showMoments();
    $('#momentclear').onclick = () => { try { store().removeItem(MOMENTS); } catch (e) {} showMoments(); };
  }
  function pressOnly(sel, b) { document.querySelectorAll(sel + ' button').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  function edit(id) {
    const r = Family.riders().find(x => x.id === id) || { band: '7-10', avatar: Family.AVATARS[Family.riders().length % 12], callsign: (Content.query('callsign')[Family.riders().length] || {}).id };
    editing = id;
    $('#cfname').value = id ? r.name : '';
    pressOnly('#cfavatars', document.querySelector(`#cfavatars [data-a="${r.avatar}"]`));
    pressOnly('#cfbands', document.querySelector(`#cfbands [data-b="${r.band}"]`));
    if (r.callsign) $('#cfcall').value = r.callsign;
    $('#cfride').value = r.ride || '';
    $('#cfdriver').checked = !!r.driver; $('#cfjoins').checked = !!r.joins; $('#cfjoinsrow').style.display = r.driver ? '' : 'none';
    $('#cfremove').style.display = id ? '' : 'none';
    $('#crewform').style.display = 'flex'; $('#cfname').focus();
  }
  function drawCrew() {
    const rs = Family.riders();
    $('#crewlist').innerHTML = rs.map(r => `<button class="rider" data-id="${r.id}"><span class="av">${EMOJI[r.avatar] || ''}</span><span><b>${esc(r.name)}</b><small>${r.driver ? 'Driver' + (r.joins ? ' · plays along' : '') : esc(BAND_NAMES[r.band])}${callName(r) ? ' · ' + esc(callName(r)) : ''}</small></span></button>`).join('') || '<span class="empty">Nobody yet. Add each person in the car.</span>';
    document.querySelectorAll('#crewlist .rider').forEach(b => b.onclick = () => edit(b.dataset.id));
    $('#crewadd').style.display = rs.length >= 8 ? 'none' : '';
  }
  async function init() {
    await Promise.all([Flags.load(), Content.load()]);
    setupUI();
  }

  // Voice hooks, for when Juniper can understand words on the device: window.Groo.quiet(true) and window.Groo.play('story_chain').
  if (window.Groo) { window.Groo.quiet = v => setQuiet(v); window.Groo.play = k => play(k); }
  return { init, begin, rollCall, choose, announce, encounterOk, fired, spotted, play, setQuiet, moments, log: () => log };
})();
Together.init();

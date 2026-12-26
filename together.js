// together.js: the family layer of the drive, loaded when the trip starts. Roll call while parked, whose turn it is, Juniper's little lines between
// treasures, family games in the quiet gaps, and family moment cards.
//
// Everything here stays on this device. Riders' names and moment cards live in this browser's storage. No voice is recorded:
// the microphone only tells Juniper that somebody has spoken. Each part is switched on by a flag in flags.json.
// It uses the game's own helpers from index.html (clip, listen, say, card, reward, chime and friends)
// and the engines: S (the session, which decides what may talk) and E (game time and seeded randomness).
const Together = (() => {
  let turns = null, pace = null, pack = null, log = [], t0 = 0, gameTurn = 0, logOn = false;
  const on = f => Flags.on(f);
  const RL = E.rng.fork('family');
  const pickOne = a => RL.pick(a);
  // Which family games have been played lately, so they don't repeat. Read again once IndexedDB is open.
  let used = new Set(E.saved.get('used'));
  E.saved.ready.then(() => { used = new Set([...E.saved.get('used'), ...used]); });
  const markUsed = id => { used.add(id); E.saved.set('used', [...used].slice(-300)); };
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
      await playBuf(u.buffer);   // the game's even player: same loudness, lead-in and crossfade as every clip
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
      say(r.name + (r.driver ? ' · driver' : ''));   // no emoji: the Tesla browser has no colour emoji font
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
    note('turn', t.label + ' · ' + (t.tier === 'g' ? 'grown-up question' : 'explorer question (Juniper\'s mix)'));
    if (t.kind === 'one') { await sayName(t.who[0]); await clip(spoken(t.who[0]) ? 'to_you' + (1 + RL.int(3)) : 'to_you2'); }
    else await clip('to_' + t.kind);
  }

  // ---------------------------------------------------------------- pacing
  // Called by the drive's tick. When pacing is on it decides when a treasure may come; otherwise the old rule stays.
  function encounterOk(now, dueByRoad, legacy) {
    if (pace && pace.quiet()) return false;
    if (pace && on('familyGames') && canNarrateGames() && pace.game(now)) return false;   // a family game that is due gets this gap
    return legacy;
  }
  function fired(layer, what) {
    if (pace) pace.fired(layer, T());
    if (layer === 'encounter') note('encounter', what || 'treasure');
  }
  const spotted = () => { if (pace) pace.fired('ambient', T()); };   // an I spy moment counts as Juniper's little line
  // Family games and little lines are encounter modules (src/engine/encounters): the engine runs them when the session is free.
  const lines = () => Content.query('line').filter(i => i.id.startsWith('amb_'));
  E.encounters.register({ kind: 'family_game', priority: 40, check: now => !!pace && on('familyGames') && canNarrateGames() && pace.game(now) && games().length > 0 && 'next', run: k => runGame(k === 'next' ? null : k) });
  E.encounters.register({ kind: 'ambient', priority: 50, check: now => !!pace && on('energy') && !globalThis.GrooSurprises?.active() && pace.ambient(now) && lines().length > 0 && 'line', run: () => ambient() });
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
  // Do not schedule an unvoiced activity on an audio-led ride. Keep manual play available.
  const canNarrateGames = () => !recordings || games().every(g =>
    recordings.has(g.voice.intro) && g.data.prompts.every(p=>recordings.has(p.voice)));
  function prompt(g, band) {
    const all = g.data.prompts.filter(p => fits(p, band));
    const list = all.length ? all : g.data.prompts.filter(p => p.ages.includes('all'));
    let pool = list.filter(p => !used.has(p.id));
    if (!pool.length) { list.forEach(p => used.delete(p.id)); pool = list; }
    const p = pickOne(pool); markUsed(p.id); return p;
  }
  function show(g, q, st) { card('ask', { where: 'Family game · ' + g.text, q, st }); }
  async function turn(g, r, line, q, quietName) {
    show(g, q, r ? r.name + "'s turn" : 'Your turn');
    if (r && !quietName) { say(r.name + "'s turn"); await sayName(r); }
    if (line) await clip(line);
    show(g, q, mic && !micSilent ? 'Listening…' : 'Say it out loud!');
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
    await clip(g.voice.intro);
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
  const moments = () => E.saved.get('moments');
  function saveMoment(m) {
    const list = moments(); list.push({ date: m.date, title: String(m.title).slice(0, 40), prompt: String(m.prompt).slice(0, 160), who: (m.who || []).slice(0, 8).map(n => String(n).slice(0, 20)) });
    E.saved.set('moments', list.slice(-100));
    showMoments();
  }
  function showMoments() { if (typeof Front !== 'undefined') Front.drawGrown(); }   // the moments list is in Grown-ups (front.js)

  // ---------------------------------------------------------------- the family games in the map menu (parked only)
  function buildFamilyPanel() {
    const box = $('#famrow'); if (!box) return;
    box.style.display = on('familyGames') || on('energy') ? '' : 'none';
    const g = $('#famgames'); g.innerHTML = '';
    if (on('familyGames')) for (const x of games()) {
      const b = document.createElement('button'); b.textContent = x.text;
      b.onclick = () => { if (!parked()) return; menu(false); play(x.id); };
      g.appendChild(b);
    }
    const q = $('#famquiet'); q.style.display = on('energy') ? '' : 'none';
    q.onclick = () => { if (parked()) setQuiet(!(pace && pace.quiet())); };
  }

  // Voice hooks, for when Juniper can understand words on the device: window.Groo.quiet(true) and window.Groo.play('story_chain').
  if (window.Groo) { window.Groo.quiet = v => setQuiet(v); window.Groo.play = k => play(k); }
  // How Juniper is played (voiceplay.js: every clip made even, unrecorded lines live on the tester car or skipped):
  // fetched with the family layer when the trip starts, so it is never part of the start-up code.
  let vp = null;
  const voicePlay = () => vp ??= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'voiceplay.js';
    s.onload = () => window.GrooVoicePlay ? ok(window.GrooVoicePlay) : no(new Error('voiceplay.js did not set GrooVoicePlay'));
    s.onerror = () => { vp = null; s.remove(); no(new Error('voiceplay.js did not load')); };
    document.head.appendChild(s);
  });
  // The original map symbol or Juniper stays visible until the local picture loads.
  function illustrate(el, kind) {
    const img = new Image();
    img.alt = ''; img.className = 'discovery'; img.hidden = true;
    img.onload = () => { img.hidden = false; };
    el.appendChild(img);
    img.src = 'assets/discoveries/' + encodeURIComponent(kind) + '.svg';
  }
  return { illustrate, begin, rollCall, choose, announce, encounterOk, fired, spotted, play, setQuiet, moments, log: () => log, sayName, spoken, voicePlay, quiet: () => !!pace && pace.quiet() };
})();
// Fetched when a trip starts (GrooEngine.loadTogether), never at start-up (RULES.md section 2, Start-up code).
window.GrooTogether = Together;

// I Spy presentation runs only during a trip.
// A ride-only cache. No town names, visited landmarks or coordinates are
// written to storage. Only the shared, public landmark catalogue is cacheable.
const townsTold=new Set(),storiesTold=new Set();
Together.toldLandmark=id=>!!id&&storiesTold.has(id);
let townPack;
function townName(value){
  return typeof value==='string' && value.length<=65 && !/[<>\x00-\x1f]/.test(value)?value.trim():'';
}
function townStory(town,places){
  const name=townName(town?.name);
  if(!name||!Number.isFinite(town.lat)||!Number.isFinite(town.lon))return;
  const candidates=[];
  for(const lm of places){
    const distance=miles({la:town.lat,lo:town.lon},{la:lm.lat,lo:lm.lon});
    if(!(distance<=.9)||!lm.fact||lm.fact.length>220||storiesTold.has(lm.id)||heardPlace({lm}))continue;
    const mentions=lm.fact.toLowerCase().includes(name.toLowerCase());
    candidates.push({id:lm.id,score:distance-(mentions?1:0),text:mentions?lm.fact:'Near '+name+'. '+lm.fact});
  }
  candidates.sort((a,b)=>a.score-b.score);
  const park=townName(town.park),water=townName(town.water);
  if(park&&park!==name)candidates.push({id:'park:'+park,text:'Near '+name+' you’ll find '+park+'. If you could invent a playground there, what would you build?'});
  if(water&&water!==name)candidates.push({id:'water:'+water,text:water+' flows near '+name+'. If we floated a tiny boat there, where do you think it would go?'});
  const fresh=candidates.filter(c=>!storiesTold.has(c.id));
  if(fresh.length)return fresh[(disc.town||0)%fresh.length];
}
async function tellTown(town){
  // Never query a place service, request location-specific audio, or send a
  // town to the live voice provider. Let navigation interrupt the local reader.
  if(!townPack)townPack=(window.GrooMapStyle?.loadPack?.() ??
    fetch('content/landmarks.json').then(r=>r.json())).catch(()=>null);
  const pack=await Promise.race([townPack,wait(1200)]);
  const story=townStory(town,pack?.places||[]);
  if(!story)return false;
  const next=$('#next'),copy=document.createElement('div');
  copy.className='town-copy';copy.textContent=story.text;
  next.append(copy);next.classList.add('telling');
  const allowed=()=>!Together.quiet()&&!guidance?.speaking()&&!document.hidden;
  try{
    const read=allowed()&&await reader?.readPrompt(story.text,allowed).catch(()=>false);
    if(read)lastNarration=performance.now();
    else if(!allowed())return false;
    // The card stays readable without holding up the next spoken encounter.
    else {
      setTimeout(()=>{copy.remove();if(!next.querySelector('.town-copy'))next.classList.remove('telling')},8000);
      copy.dataset.timed='yes';
    }
    storiesTold.add(story.id);
    return true;
  }finally{if(!copy.dataset.timed){next.classList.remove('telling');copy.remove()}}
}
// Ordinary scenery earns stamps without claiming an audio slot.
const sceneTimes=new Map();
function recordScenery(kind,name=''){
  if(!Object.hasOwnProperty.call(KINDS,kind)||Together.quiet())return;
  const now=T();
  if(now-(sceneTimes.get(kind)??-Infinity)<180000)return;
  sceneTimes.set(kind,now);
  const game=window.GrooSurprises;
  game?.inspire?.(kind);
  if(!S.round()&&!S.panel())game?.stamp($('#game'),kind,name);
  spotted++;save();draw();
}
async function spyMoment(kind,town){
  if(kind!=='town'){recordScenery(kind);return;}
  const name=townName(town?.name),key=name.toLowerCase();
  if(!name||townsTold.has(key)||Together.quiet())return;
  townsTold.add(key);
  recordScenery(kind,name);
  if(await tellTown(town)){Together.spotted();lastSpyT=T();}
  disc.town=(disc.town||0)+1;save();
}

async function discover(p){
  lastSpyT=T();Together.spotted();
  window.GrooSurprises?.stamp($('#game'),p.type,plabel(p));
  say('Discovered '+plabel(p)+'!',p.type);
  window.GrooSurprises?.inspire?.(p.type);
  // A real place: Juniper tells its fun fact straight away, unless the family has heard it already (their places, kept on
  // this device). Only a longer fact (one with a `more` part) ends with "Want to hear more?" and waits for a yes.
  // The discovery cooldown (lastSpyT, the queue in checkPois) still keeps places close together from all firing.
  if(!heardPlace(p)&&!window.GrooTogether?.toldLandmark(p.lm?.id)&&!Together.quiet()){
    say('Juniper is telling',p.type);await clip(factClip(p));collectPlace(p);
    const more=moreClip(p);
    if(more){
      if(await clip('fact_more_ask')!==false){
      card('ask',{where:plabel(p),q:'Want to hear more?',st:'Say yes!'});$('#card').classList.add('on');
      const r=await hear(5000,{answer:'yes'},null,'more:'+placeKey(p));$('#card').classList.remove('on');
      if(r.kind==='answer'?r.verdict==='right':r.kind==='command'?r.command==='more':r.spoke){say('Juniper is telling');await clip(more)}else await clip('fact_skip');
      }
    }
  }
  spotted++;disc[p.type]=(disc[p.type]||0)+1;save();draw();
  if(!passiveRide&&!guidedTrip&&journalOn){journal.push({name:plabel(p),type:p.type,date:new Date(T()).toISOString().slice(0,10)});saveJournal()}
  say('Watching for treasure');lastSpyT=T();
}

// One answer, heard with voice when it is on (behind the `voice` flag), otherwise loudness. "Say it again" repeats the question.
async function hear(max,expect,who,encId,again){
  if(!(voice&&(Flags.on('voice')||onDev||P.get('say'))))return{kind:'unclear',spoke:await listen(max)};
  const a=audience(who);hearAge=youngest(a);
  for(let n=0;;n++){
    const r=await voice.listen({maxMs:max,expect,audience:a,encounterId:encId});
    if(mic)micSilent=!!r.silentMic;
    if(window.GrooOverlay)GrooOverlay.heard(r,expect);   // tester overlay: what was heard, on screen only
    const w=hey&&r.transcript?hey.wake(r.transcript.text):null;   // "Hey Groo, …" inside an answer window
    if(w!=null&&n<3){await hey.answer(w);if(again)await clip(again);continue}
    if(r.kind==='command'&&r.command==='repeat'&&again&&n<2){card('ask',{st:'Here it is again'});await clip('v_again');await clip(again);continue}
    if(r.kind==='command'&&r.command==='howto'&&n<2&&Flags.on('welcomeTiers')){await GrooEngine.loadWelcome().then(w=>w.howto(clip),()=>{});if(again)await clip(again);continue}   // "how do I play?"
    return r;
  }
}

// The family layer is ready before encounters start.
async function treasure(enc){
  draw();setParked();
  let place=null,d=null;
  if(!enc?.scene&&navigator.onLine&&mapOn&&pos&&real()){try{d=await Promise.race([Around.here(pos.la,pos.lo),wait(2500)])||here;here=d;if(d.kind&&W&&W.places[d.kind]&&d.kind!==lastPlace)place=d.kind}catch(e){}}
  const closeQuestion=()=>{
    $('#card').classList.remove('on','listening');$('#game').classList.remove('asking');
    lastPlace=place;spot=null;prevAt=dist;nextAt=dist+SPACING;lastT=T();
    say('Watching for treasure');
  };
  const who=enc?.scene||rideAudio&&!navigator.onLine?null:Together.choose();   // with turn-taking on: one person, the kids, the grown-ups or the whole car
  const q=pick(place,who&&who.tier,enc?.scene);if(!q)return "empty";
  // the real name of where the treasure is (from the map), or a plain description: Groo uses only real places
  const where=enc?.scene?.name||(d&&d.name)||(place&&PLAIN[place])||(d&&d.town&&'Near '+d.town)||'Treasure ahead';
  const category='mg_category_'+(q.topic||'general'),label=Content.text(category)?.replace(/[.]$/,'')||'Trivia';
  card('ask',{where:label+' · '+where,q:q.q,st:'Listen…'});
  $('#card').classList.add('on');$('#game').classList.add('asking');
  say(enc?.scene?.name||'Treasure time');
  if(who){await Together.announce(who);card('ask',{st:who.label})}
  if(!Together.quiet()&&!guidance?.speaking()&&!(recordings?.has(category)&&await recorded(category)))
    await reader?.readPrompt(label+'.',()=>!Together.quiet()&&!guidance?.speaking());
  // Never ask for an answer when a fetch or playback failed and no reader could speak.
  if(await clip(q.vq)===false && !await reader?.readPrompt(q.q,()=>!Together.quiet()&&!guidance?.speaking())){
    card('answer',{a:q.a,fact:factOf(q),st:'Audio unavailable · Read along'});
    await wait(4000);
    closeQuestion();
    return 'skipped';
  }
  card('ask',{st:listenLabel()});
  const expect={answer:q.a,accept:q.accept};
  expect.age=youngest(audience(who));
  const phone=window.GrooPassenger?.ready()?window.GrooPassenger:null;
  const ask=async(ms,canRepeat=true)=>{
    if(phone?.ready()&&!micOff()&&!Together.quiet()){
      card('ask',{st:'Passenger phone listening…'});
      const result=await phone.ask(q.id,ms);
      if(result?.command==='repeat'&&canRepeat&&!Together.quiet()&&!guidance?.speaking()){
        await clip('v_again');await clip(q.vq);return ask(ms,false);
      }
      if(result)return result;
    }
    if(phone)return {kind:'unclear',spoke:false};
    const reply=await hear(ms,expect,who,enc&&enc.id,q.vq);
    if(!reply.command&&reply.transcript?.provider==='on-device'&&reader?.detailRequest?.(q.id,reply.transcript.text))
      return {kind:'command',command:'more',spoke:true};
    return reply;
  };
  let r=await ask(11000);
  const aiOn=!phone&&Flags.on('voiceAi')&&ai,turn=(ask,heard,hintsGiven)=>aiTurn({ask,heard,age:hearAge||'all',hintsGiven,
    encounter:{kind:'treasure',question:q.q,answer:q.a,accept:q.accept,fact:factOf(q)}});
  // One bounded retry. Never reopen a silent mic, interrupt guidance or retry a skip.
  const hint=r.kind==='command'&&r.command==='hint';
  const retry=r.kind==='unclear'&&r.spoke&&!r.silentMic&&r.why==='no words recognized';
  const partial=r.kind==='answer'&&r.verdict==='close';
  const misheard=!aiOn&&r.kind==='answer'&&r.verdict==='wrong'&&r.transcript?.provider==='on-device';
  if((hint||partial||retry||misheard)&&!r.silentMic&&!Together.quiet()&&!guidance?.speaking()){
    const h=hint&&aiOn?await turn('hint','',0):null;
    const first=q.a.replace(/^(a|an|the) /i,'').match(/^[a-z]/i)?.[0]?.toUpperCase();
    const clue=h?.say||(hint&&first?'The first letter is '+first+'.':partial?'Almost! Can you give me the whole answer?':'One more try. Say it together!');
    card('ask',{st:clue});
    const ok=h?await juniper(clue):hint&&first&&await reader?.readPrompt(clue,()=>!Together.quiet()&&!guidance?.speaking());
    if(!h&&!ok&&!Together.quiet()&&!guidance?.speaking()){
      card('ask',{st:hint&&first?clue:'One more try'});
      await clip('v_again');
      if(!Together.quiet()&&!guidance?.speaking())await clip(q.vq);
    }
    if(!Together.quiet()&&!guidance?.speaking()){
      card('ask',{st:listenLabel()});
      const second=await ask(7000);
      if(!partial||second.kind==='command'||second.verdict==='right')r=second;
    }
  }
  // A pass ends the question, including a retry. It isn't an answer, a
  // discovery, or a reason to launch a kindness mission or a follow-up.
  if(r.command==='skip'){
    card('ask',{st:'Skipped'});
    if(!Together.quiet()&&!guidance?.speaking()&&!await recorded('mg_skip'))await wait(650);
    closeQuestion();
    return 'skipped';
  }
  // Praise only: right gets "You got it!", nearly gets "So close!", anything else is still a good guess.
  let said=r.kind==='answer'?r.verdict:null;const gave=r.kind==='command'&&r.command==='dont_know';
  // Words the device could not settle ("the thing that swims and is really really big"): Juniper judges by meaning.
  if(aiOn&&!said&&r.kind==='unclear'&&r.transcript&&r.transcript.text){const j=await turn('judge',r.transcript.text);if(j&&(j.verdict==='right'||j.verdict==='close'))said=j.verdict}
  // Testing only (?why=1): why Juniper did or didn't understand, and the words the speech server heard.
  const why=P.get('why')?' ['+(r.why||'loudness only')+(r.transcript?': "'+r.transcript.text+'"':'')+']':'';
  card('ask',{st:(r.command==='more'?'Let’s find out more.':said==='right'?'You got it!':said==='close'?'So close!':r.spoke&&!gave&&r.command!=='more'?(r.transcript||said?'I heard your guess!':'I heard a sound, but missed the words.'):'Let\'s find out!')+why});
  await clip(said==='right'?(rnd()?'v_right1':'v_right2'):said==='close'?'v_close':r.spoke&&!gave&&r.command!=='more'?(rnd()?'heard1':'heard2'):(rnd()?'time1':'time2'));
  card('answer',{a:q.a,fact:factOf(q)});await clip(q.va);
  const extra='mg_extra_'+q.id.slice(2),note=Content.text(extra);
  if(note)E.saved.set('fieldNotes',[extra,...E.saved.get('fieldNotes').filter(id=>id!==extra)].slice(0,128));
  if(enc?.scene?.fact==='mg_extra_82c78ff8'&&!gave&&!hasReader()&&r.command!=='more'&&(!r.spoke||!phone&&!r.transcript)&&!Together.quiet()&&!guidance?.speaking()&&!document.hidden){
    if(note)card('answer',{a:q.a,fact:note});await recorded(extra);
  }
  if(!aiOn&&!gave&&(r.command==='more'||r.spoke&&(phone||r.transcript))&&!P.has('say'))await reader?.afterAnswer(q,D.questions,{
    ready:()=>!Together.quiet()&&!guidance?.speaking()&&!document.hidden&&!micOff()&&
      (r.command==='more'||(phone?phone.ready():mic?.active()&&mic.canRecord()&&onDev?.state()==='ready')),
    listen:()=>phone?phone.ask(q.id,6500):voice.listen({maxMs:6500,maxSpeechMs:6000,audience:{bands:['4-6'],known:false}}),
    direct:r.command==='more',available:note&&(recordings?.has(extra)||hasReader()),
    line:id=>Content.text(id),play:recorded,read:reader.readPrompt,wait
  }).catch(()=>{});
  // "Tell me more": a short window after the answer, only with AI answers on.
  if(aiOn){$('#sttext').textContent='Say "tell me more" to hear more';const m=await hear(5000,undefined,who,enc&&enc.id);
    if(m.kind==='command'&&m.command==='more'){const t=await turn('more','');if(t)await juniper(t.say)}}
  // Stars: one for a right answer (only right counts; every try still gets praise above). The reward key is this
  // treasure's encounter, so a replay never counts twice.
  found.push(found.length);save();
  const key=(enc&&enc.id)||('q'+q.id+':'+T());
  if(said==='right'){E.bus.emit({type:'ANSWER_RIGHT',rewardKey:'answer:'+key,questionId:String(q.id),at:T()});draw();reward('star','You earned a','star!');await clip('star_won')}
  if(found.length%5===0)await clip('mile');
  // A calm, smooth stretch since the last treasure (never about speed): a star for the driver.
  if(legGps>=.5&&!harsh){E.bus.emit({type:'CALM_LEG',rewardKey:'calm:'+key,at:T()});draw();reward('star','A calm star for','the driver');await clip('calm')}
  legGps=0;harsh=false;
  if(window.GrooPlan?.mode==='race')await window.GrooSurprises?.raceTurn(said==='right');
  else if(navigator.onLine&&!enc?.scene&&found.length%3===0&&D.missions?.length&&(!recordings||recordings.has(D.missions[(found.length/3-1)%D.missions.length].clip))){
    const mi=(found.length/3-1)%D.missions.length;
    await wait(1200);card('ask',{where:'Kindness mission',q:D.missions[mi].text,st:''});
    await clip(D.missions[mi].clip);card('ask',{st:'Listening. Say it out loud when you have done it.'});
    if(await listen(12000)){draw();card('ask',{st:'That was kind!'});
      E.bus.emit({type:'KINDNESS_DONE',rewardKey:'kind:'+key,at:T()});draw();   // stars for kindness
      reward('star','That was kind!','+'+GrooEngine.STARS.kindness+' stars');await clip('kind')}
    else{card('ask',{st:'We can try again later'});await clip('kindlater')}
  }
  await wait(2500);closeQuestion();
  Together.fired('encounter','treasure'+(who?' · '+who.label:''));
  return r.spoke&&r.kind!=='command'?'answered':'quiet';
}

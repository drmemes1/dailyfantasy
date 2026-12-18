// front.js: the front page (Part A), drawn while parked before the trip. The screens are src/screens/Front.tsx (Home,
// Grown-ups, the first visit), loaded with the other parked screens. This file gives them what to show and keeps the
// rules where they live: riders in family.js, rides in cars.js and garage.js, settings in the saved-data store.
// Nothing here runs once the trip has started: start() hides the front page, and nothing on it can be reached again.
const Front = (() => {
  let onStart = () => {}, view = 'home', started = false, ready = false;
  const on = f => Flags.on(f);
  // Bundled pictures, not emoji: the Tesla browser has no colour emoji font (vendor/avatars, Twemoji, CC-BY 4.0).
  const avatars = () => Family.AVATARS.map(a => ({ id: a, img: 'vendor/avatars/' + a + '.svg' }));

  // What every rider form needs: Family decides what a rider may hold, the one-driver rule and the limit of eight.
  function choices() {
    const rs = Family.riders(), calls = Content.query('callsign');
    return {
      canAdd: rs.length < 8,
      fresh: { band: '4-6', avatar: Family.AVATARS[rs.length % 12], callsign: (calls[rs.length] || {}).id || null, ride: null, driver: false, joins: false, away: false },
      avatars: avatars(),
      callsigns: calls.map(c => ({ id: c.id, text: c.text })),
      rides: (Cars.SHAPES || []).filter(s => s.status === 'ready').map(s => ({ id: s.id, text: s.name + (s.kind ? ' · ' + s.kind : '') })),
      onSave: r => { Family.put(r); draw(); },
      onRemove: id => { Family.remove(id); draw(); },
    };
  }

  // Today's ride for Home: its name and its picture, painted in the family's colour (or the family's own drawing).
  function today() {
    const r = Cars.ride(), shape = Cars.SHAPES.find(s => s.id === r.shape);
    const paint = (Cars.PAINTS.find(p => p.c.toLowerCase() === String(r.paint).toLowerCase()) || {}).name;
    if (r.shape === 'draw' && Cars.drawing()) return { name: 'My drawing', paint: () => new Promise(ok => {
      const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); ok(c); };
      img.onerror = () => ok(null); img.src = Cars.drawing();
    }) };
    if (!shape) return null;
    return { name: (paint ? paint + ' ' : '') + shape.name, paint: () => Cars.paint(shape.id, 'side', r.paint) };
  }

  // Explicit pre-trip check. No game events, cloud provider, transcript display or saved clip.
  let cancelCheck = () => {};
  async function checkVoice(status, more) {
    if (started || view !== 'grown' || E.saved.get('mic') === 'off' || watch?.driving()) return;
    let audio, input, cancelled = false, finish, timer;
    const stop = new Promise(resolve => { finish = resolve; });
    const release = () => {
      cancelled = true;
      input?.close();
      if (audio && audio.state !== 'closed') audio.close().catch(()=>{});
      clearTimeout(timer);
      finish();
    };
    cancelCheck = () => { status('Test stopped. Try again while parked.'); release(); };
    window.addEventListener('pagehide', cancelCheck);
    const run = async () => {
      const local = speech();
      if (local.state() === 'failed') local.unload();
      if (local.state() !== 'ready') {
        status('Preparing on-device speech. Wait for Ready and retry.');
        const ready = await local.load();
        if (cancelled) return;
        // Keep getUserMedia and AudioContext inside a fresh tap, even after a long download.
        return status(ready ? 'Ready. Tap either test.' : 'Speech model unavailable. Check your connection and retry.');
      }
      status('Allow microphone access to test an answer.');
      audio = new (window.AudioContext || window.webkitAudioContext)();
      audio.resume().catch(()=>{});
      let reason;
      input = await GrooEngine.openMicrophone(audio, message => { reason = message; });
      if (cancelled) { input?.close(); return; }
      if (!input) return status(reason || 'No microphone access. Check browser permissions and try again.');
      if (!input.canRecord()) return status('Sound only. Try a passenger phone.');
      status(more?'Listening now. Say “tell me more”.':'Listening now. Say “elephant”.');
      const result = await input.window({waitMs:7000, age:'grown-up', record:true});
      input.close();
      if (cancelled) return;
      if (result.silentMic) return status('No microphone signal. Try a passenger phone.');
      if (!result.spoke) return status('No voice heard. Try moving closer.');
      if (!result.clip) return status('Browser could not capture words.');
      status('Checking the answer on this device…');
      const heard = await local.transcribe(result.clip, {lang:'en'});
      if (cancelled) return;
      if (more) return status(GrooEngine.understand(heard.text).command==='more'
        ? 'Heard “tell me more”. Try it after a trivia answer!'
        : 'Sound detected. Try “tell me more” again.');
      status(GrooEngine.matchAnswer(heard.text,{answer:'elephant'}).verdict === 'right'
        ? 'Heard “elephant” on this device. Ready to play!'
        : 'Sound detected. Try saying “elephant” again.');
    };
    try {
      timer = setTimeout(()=>{status('Test timed out. Check permissions and connection, then retry.');release();}, speech().state()==='ready' ? 45000 : 180000);
      await Promise.race([run(),stop]);
    } catch { if (!cancelled) status('Could not check speech on this device. Try again.'); }
    finally {
      window.removeEventListener('pagehide', cancelCheck);
      cancelCheck = () => {};
      release();
    }
  }

  function show(which) {
    cancelCheck();
    view = which;
    $('#setup').style.display = 'block';
    $('#home').style.display = which === 'grown' ? 'none' : 'block';
    $('#grown').style.display = which === 'grown' ? 'block' : 'none';
  }

  async function drawHome() {
    if (started || !ready) return;
    const [ui] = await Promise.all([GrooEngine.loadScreens(), Cars.load()]);
    // The first visit: nobody added yet and never welcomed. Simulated drives (?sim=) skip it.
    if (!Family.riders().length && !E.saved.get('welcomed') && !P.get('sim')) {
      ui.firstVisit($('#home'), {
        avatars: avatars(), fresh: choices().fresh,
        paint: Cars.paint, shapes: Cars.SHAPES.filter(s => s.status === 'ready' && !s.price).map(s => ({ id: s.id, name: s.name, img: Cars.DIR + s.id + '-side.png' })),
        skip: () => { E.saved.set('welcomed','on'); draw(); },
        onDone: (r, shape) => {
          Family.put(r);
          if (shape) Cars.save({ ...Cars.ride(), shape });
          E.saved.set('welcomed', 'on');
          draw();
        },
      });
      return;
    }
    ui.home($('#home'), {
      ...choices(),
      riders: Family.riders(),
      ride: today(),
      plan: Flags.on('surprises') && Flags.on('chestGames') ? (window.GrooPlan ??= {mode:'adventure',theme:'Dinosaurs',game:''}) : undefined,
      enabled: Content.config('minigames')?.enabled,promptText:id=>Content.text(id),
      fieldNotes:E.saved.get('fieldNotes').map(id=>Content.text(id)).filter(Boolean),
      changePlan: p => { window.GrooPlan=p; drawHome(); },
      energy: Family.energy(), onEnergy: e => { Family.setEnergy(e); drawHome(); },
      counts: { stars: E.wallet.balance(), treasures: found.length },
      earth: E.saved.get('minigames').sets?.earth,
      cards: Book.count(),
      onToggle: id => { const r = Family.riders().find(x => x.id === id); if (r) Family.put({ ...r, away: !r.away }); drawHome(); },
      onCollection: () => Book.openFromHome(),
      onGarage: () => { $('#setup').style.display = 'none'; Garage.show(); },   // its Back button comes back here
      onPlay: () => play(),
      mapOff: !mapOn, onGuide: !SIM ? route => play(route) : undefined,
      currentFix: () => watch?.status().usable ? watch.fix() : null,
      onGrownUps: () => { show('grown'); drawGrown(); },
    });
  }

  async function drawGrown() {
    if (started || !ready) return;
    const ui = await GrooEngine.loadScreens();
    ui.grownUps($('#grown'), {
      ...choices(),
      riders: Family.riders(),
      names: on('rollCall') && on('namesPack') ? Family.namesOn() : null, onNames: v => { Family.setNames(v); drawGrown(); },
      loadPhone: on('onDeviceListening') ? GrooEngine.loadPassenger : undefined,
      checkVoice: on('onDeviceListening') ? checkVoice : undefined,
      autoMic:E.saved.get('autoMic')==='on',
      onAutoMic: on('onDeviceListening') ? v=>{
        if(started||view!=='grown'||watch?.driving()||document.hidden||micOff())return false;
        cancelCheck();
        if(v)E.saved.set('autoMic','on');else E.saved.remove('autoMic');
        drawGrown();return true;
      }:undefined,
      mic: E.saved.get('mic') !== 'off', onMic: v => { cancelCheck(); if(!v){window.GrooPassenger?.stop();E.saved.remove('autoMic');} v ? E.saved.remove('mic') : E.saved.set('mic', 'off'); drawGrown(); },
      silly: on('surprises') ? E.saved.get('surprises').silly === 'on' : null, onSilly: v => { E.saved.set('surprises', { ...E.saved.get('surprises'), silly: v ? 'on' : 'off' }); drawGrown(); },
      welcome: on('welcomeTiers'), onWelcome: a => GrooEngine.loadWelcome().then(w => w[a](E.saved)),
      tester: (t => t || on('accounts') || on('devicePairing') ? t : null)((E.saved.get('tester').until || 0) > Date.now()),   // tester mode
      treasures: on('surprises') ? E.saved.get('surprises').treasures || 'everywhere' : null, onTreasures: v => { E.saved.set('surprises', { ...E.saved.get('surprises'), treasures: v }); drawGrown(); },
      map: mapOn, onMap: v => { mapOn = v; E.saved.set('map', v ? 'on' : 'off'); drawGrown(); },
      detail: E.saved.get('mapstyle') || 'auto', onDetail: v => { E.saved.set('mapstyle', v); drawGrown(); },
      level: GrooEngine.levelOf(E.saved.get('level')), onLevel: v => { E.saved.set('level', v); drawGrown(); },
      journal: { on: journalOn, entries: journal.slice(-30).reverse().map(j => j.name + ' (' + j.date + ')') },
      onJournal: v => { journalOn = v; if (!v) journal = []; saveJournal(); },
      onJournalClear: () => { journal = []; saveJournal(); },
      moments: on('familyGames') ? E.saved.get('moments') : null,   // the family moment cards (kept by together.js during trips)
      onMomentsClear: () => { E.saved.remove('moments'); drawGrown(); },
      account: on('accounts'),
      onDone: () => { show('home'); drawHome(); },
    });
    // "Link this car" (devicePairing flag) is built once by the cloud script in #pairhost; it is shown here, with the grown-ups.
    const link = $('#carlink'), spot = $('#guextra');
    if (link && spot && link.parentElement !== spot) spot.appendChild(link);
  }

  // Setup opens without a location prompt. With existing GPS permission, pause
  // on observed movement and keep that pause through signal loss until parked.
  let watch = null, lockTimer = null, paused = false, gearUntil = 0, car = null;
  window.GrooTeslaImport=()=>on('teslaLink')&&window.GrooCloud?.link?.()?.token
    ? async()=> (await tesla())?.car.route() : null;
  function tesla() {
    if (!on('teslaLink')) return Promise.resolve(null);
    const token = () => { const l = window.GrooCloud && GrooCloud.link && GrooCloud.link(); return l && l.token ? 'Device ' + l.token : null; };
    return GrooEngine.loadTesla().then(X => ({ X, car: car = car || X.teslaCar({ token }) })).catch(() => null);
  }
  function lock(on) {
    $('#parkwait').hidden = !on;
    for (const id of ['#setup', '#garage']) { const el = $(id); if (el) el.inert = on; }
  }
  function unlocked() {
    if (watch.driving()) { paused = true; gearUntil = 0; }
    if (watch.parked()) paused = false;
    return !paused || Date.now() < gearUntil;
  }
  function check() {
    if (!watch) return;
    const locked=!unlocked();
    if (locked || watch.driving()) cancelCheck();
    // An automatic ride may reuse an explicitly enabled, already granted local mic.
    // It never opts into routing or a paid voice pass.
    if (locked && watch.driving() && watch.status().usable && watch.fix()?.mph >= 5
        && view==='home' && $('#play')?.getClientRects().length && !$('#home .fr-sheet')
        && $('#setupbook').style.display==='none' && E.saved.get('welcomed')) {
      begin(null,true);return;
    }
    lock(locked);
    $('#pwtesla').disabled = watch.driving();
  }
  async function guardParked() {
    if (P.get('sim') || watch) return;
    try {
      if ((await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return;
    } catch { return; } // Browsers without permission queries ask only at trip start.
    if (started || watch) return;
    watch = GrooEngine.parkedWatch();
    const gear = $('#pwtesla');
    tesla().then(t => t && watch && t.X.coverTap(gear, gear, t.car, () => { gearUntil = Date.now() + 60000; check(); }));
    check(); lockTimer = setInterval(check, 500);
  }
  function stopGuard() { clearInterval(lockTimer); if (watch) watch.stop(); watch = null; lock(false); }

  function draw() { if (!ready) return; if (view === 'grown') { drawGrown(); } else { show('home'); drawHome(); } }
  // Called once riders, flags and content are loaded, so the first visit is never shown by mistake.
  function init() { ready = true; guardParked(); draw(); }

  // "Let's play": the trip starts with today's riders. Only those riding today are asked anything.
  function play(route) { if (started || watch && !unlocked()) return; begin(route,false); }
  function begin(route,auto){ started=true;stopGuard();$('#setup').style.display='none';GrooScreens.clearHome($('#home'));onStart(route,auto); }

  return { init, draw, drawHome, drawGrown, startWith: f => { onStart = f; }, play, tesla };
})();
// Home's "Let's play" and the garage's "Start the trip" both start the trip (start() in index.html); the garage's Back returns here.
Front.startWith(start);
// The garage (garage.js) is fetched the first time it opens, never at start-up.
const Garage = {
  show: () => GrooEngine.loadGarage().then(G => { G.startWith(() => Front.play()); G.backTo(() => Front.draw()); return G.show(); }),
};

// Start the front page (riders, chattiness and the settings) once flags, content and saved data are ready.
// together.js used to start it; it now loads only when a trip starts.
Promise.all([Flags.load(), Content.load(), E.saved.ready]).then(() => { Family.load(); Front.init(); window.warmListening && warmListening(); });   // the speech model downloads on the start screen

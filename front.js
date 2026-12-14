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

  function show(which) {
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
        shapes: Cars.SHAPES.filter(s => s.status === 'ready' && !s.price).map(s => ({ id: s.id, name: s.name, img: Cars.DIR + s.id + '-side.png' })),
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
      enabled: Content.config('minigames')?.enabled,
      changePlan: p => { window.GrooPlan=p; drawHome(); },
      energy: Family.energy(), onEnergy: e => { Family.setEnergy(e); drawHome(); },
      counts: { stars: E.wallet.balance(), treasures: found.length },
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
      mic: E.saved.get('mic') !== 'off', onMic: v => { v ? E.saved.remove('mic') : E.saved.set('mic', 'off'); drawGrown(); },
      silly: on('surprises') ? E.saved.get('surprises').silly !== 'off' : null, onSilly: v => { E.saved.set('surprises', { ...E.saved.get('surprises'), silly: v ? 'on' : 'off' }); drawGrown(); },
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
    // Returning families can leave Home on screen and drive away. Never open a
    // microphone, accept routing consent or use a paid voice pass automatically.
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

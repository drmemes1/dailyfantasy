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
      energy: Family.energy(), onEnergy: e => { Family.setEnergy(e); drawHome(); },
      counts: { stars: E.wallet.balance(), treasures: found.length },
      cards: Book.count(),
      onToggle: id => { const r = Family.riders().find(x => x.id === id); if (r) Family.put({ ...r, away: !r.away }); drawHome(); },
      onCollection: () => Book.openFromHome(),
      onGarage: () => { $('#setup').style.display = 'none'; Garage.show(); },   // its Back button comes back here
      onPlay: () => play(),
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

  // RULES section 0: nobody touches the screen while the car is moving, and unknown speed counts as moving. Until the car
  // has been still for a few seconds (GrooEngine.parkedWatch, its own location watch), the front page and the garage are
  // covered by "Park to set up" and nothing under it takes a tap or a key. No location (refused, or no fix) stays covered.
  // Simulated drives (?sim=) are desk tests: their route starts with the trip, so before it there is no location at all.
  // With the family's Tesla linked (teslaLink flag), tapping the cover asks the car its gear (tesla.js, coverTap): 'P'
  // opens the page for a minute at a time; real movement covers it again at once.
  let watch = null, lockTimer = null, gearUntil = 0, car = null;
  function tesla() {
    if (!on('teslaLink')) return Promise.resolve(null);
    const token = () => { const l = window.GrooCloud && GrooCloud.link && GrooCloud.link(); return l && l.token ? 'Device ' + l.token : null; };
    return GrooEngine.loadTesla().then(X => ({ X, car: car = car || X.teslaCar({ token }) })).catch(() => null);
  }
  function lock(on) {
    $('#parkwait').hidden = !on;
    for (const id of ['#setup', '#garage']) { const el = $(id); if (el) el.inert = on; }
  }
  const unlocked = () => watch.parked() || (Date.now() < gearUntil && !watch.moving());
  const check = () => {
    if (started) { stopGuard(); return; }
    lock(!unlocked());
    const st = watch.status(), why = $('#pwwhy');   // why it can't lift: location blocked, missing or still on its way
    if (why) why.textContent = st.source === 'denied' || st.source === 'unavailable' ? st.reason : '';
  };
  function guardParked() {
    if (P.get('sim') || watch) return;
    watch = GrooEngine.parkedWatch();
    tesla().then(t => t && t.X.coverTap($('#parkwait'), $('#pwtesla'), t.car, () => { gearUntil = Date.now() + 60000; if (watch) check(); }));
    check(); lockTimer = setInterval(check, 500);
  }
  function stopGuard() { clearInterval(lockTimer); if (watch) watch.stop(); watch = null; lock(false); }

  function draw() { if (!ready) return; if (view === 'grown') { drawGrown(); } else { show('home'); drawHome(); } }
  // Called once riders, flags and content are loaded, so the first visit is never shown by mistake.
  function init() { ready = true; guardParked(); draw(); }

  // "Let's play": the trip starts with today's riders. Only those riding today are asked anything.
  function play() { if (watch && !unlocked()) return; started = true; stopGuard(); $('#setup').style.display = 'none'; onStart(); }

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

// family.js: who is riding, whose turn it is, and how often Juniper talks. Plain logic with no screen code, so it can be tested.
//
// Riders live only in this browser's storage. A rider has a first name or nickname (shown on screen, never sent anywhere),
// an age band, an avatar, a callsign Juniper says out loud, a favourite ride, and whether they are the driver.
// The driver is never asked anything, unless a grown-up ticks "the driver plays along" at roll call.
const Family = (() => {
  const BANDS = ['4-6', '7-10', 'grown-up'], ENERGIES = ['calm', 'lively', 'nonstop'];
  const AVATARS = ['fox', 'bear', 'owl', 'turtle', 'rabbit', 'dolphin', 'lion', 'panda', 'frog', 'unicorn', 'octopus', 'dino'];
  let riders = [], settings = { energy: 'lively', names: false }, temporary = false, n = 0;
  const saved = () => globalThis.GrooEngine.saved;   // the saved-data store; engine.js loads before anything calls load()

  // Keeps only what a profile is allowed to hold, so nothing else can slip into storage.
  function clean(r, i) {
    // Shown with a capital at the start of each word ("mia jo" reads "Mia Jo"); the rest stays as typed ("McKay").
    const name = String(r.name || '').replace(/[^\p{L}\p{M}' -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20)
      .replace(/(^|[\s-])(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
    return {
      id: /^[a-z0-9]{1,12}$/.test(r.id || '') ? r.id : 'r' + Date.now().toString(36).slice(-5) + (n++) + (i || 0),
      name: name || 'Explorer',
      // Part A: a rider is an Explorer (kept as '4-6': the longest listening pause, the most forgiving matching, and always a
      // child for the privacy gate) or a Grown-up. Riders saved as '7-10' before then become explorers.
      band: r.band === 'grown-up' ? 'grown-up' : '4-6',
      avatar: AVATARS.includes(r.avatar) ? r.avatar : AVATARS[(i || 0) % AVATARS.length],
      callsign: /^cs-[a-z0-9-]{1,40}$/.test(r.callsign || '') ? r.callsign : null,
      ride: /^[a-z0-9]{1,20}$/.test(r.ride || '') ? r.ride : null,
      driver: !!r.driver,
      joins: !!r.driver && !!r.joins,
      away: !!r.away,   // not riding today (Home's "Who's riding today?"); remembered for the next trip
    };
  }
  function load() {
    const d = saved().get('family');
    riders = (d.riders || []).slice(0, 8).map(clean);
    settings = { energy: ENERGIES.includes(d.energy) ? d.energy : 'lively', names: !!d.names };
    oneDriver();
    return riders;
  }
  function save() {
    if (temporary) return;
    saved().set('family', { riders, energy: settings.energy, names: settings.names });
  }
  function oneDriver(keep) {
    let seen = false;
    for (const r of riders) { if (r.driver && (keep ? r.id !== keep : seen)) { r.driver = false; r.joins = false; } if (r.driver) seen = true; }
  }
  function put(r) {
    const c = clean(r, riders.length), i = riders.findIndex(x => x.id === c.id);
    if (i >= 0) riders[i] = c; else if (riders.length < 8) riders.push(c); else return null;
    if (c.driver) oneDriver(c.id);
    save(); return c;
  }
  function remove(id) { riders = riders.filter(r => r.id !== id); save(); }
  function clear() { riders = []; saved().remove('family'); }

  // For simulated drives: "Mia:4-6,Leo:7-10:owl,Dad:grown-up:driver". Never saved.
  function parse(s) {
    return String(s || '').split(',').filter(Boolean).map((p, i) => {
      const [name, band, ...rest] = p.split(':');
      return clean({ name, band, driver: rest.includes('driver'), joins: rest.includes('joins'), avatar: rest.find(x => AVATARS.includes(x)), callsign: rest.find(x => x.startsWith('cs-')) }, i);
    });
  }
  function useTemporary(list) { temporary = true; riders = list.slice(0, 8); oneDriver(); }

  const eligible = () => riders.filter(r => !r.away && (!r.driver || r.joins));   // everyone riding today whom Juniper may ask
  const kids = () => eligible().filter(r => r.band !== 'grown-up');
  const grownups = () => eligible().filter(r => r.band === 'grown-up');
  return {
    BANDS, ENERGIES, AVATARS, load, save, put, remove, clear, parse, useTemporary, clean,
    riders: () => riders.slice(), eligible, kids, grownups, driver: () => riders.find(r => r.driver) || null,
    energy: () => settings.energy, setEnergy: e => { if (ENERGIES.includes(e)) { settings.energy = e; save(); } },
    namesOn: () => settings.names, setNames: v => { settings.names = !!v; save(); },
  };
})();

// Turn-taking. next() picks whoever was asked longest ago, so nobody is left out and nobody gets every turn.
// target() decides who a question is for: one person, the kids, the grown-ups, or the whole car.
// The difficulty follows the people asked: the youngest band among them, so everyone asked can answer.
function makeTurns(fam) {
  fam = fam || Family;
  const last = new Map(); let count = 0, step = 0;
  const PATTERN = ['one', 'one', 'kids', 'one', 'grownups', 'one', 'car'];
  const age = r => ({ '4-6': 0, '7-10': 1, 'grown-up': 2 })[r.band];
  const since = r => (last.has(r.id) ? last.get(r.id) : -1);
  function next(list) {
    const e = (list || fam.eligible()).slice();
    if (!e.length) return null;
    e.sort((a, b) => since(a) - since(b));
    last.set(e[0].id, ++count);
    return e[0];
  }
  // Everyone eligible, starting with whoever has waited longest. Marks them all as having had a turn, in that order.
  function order(list) {
    const e = (list || fam.eligible()).slice().sort((a, b) => since(a) - since(b));
    for (const r of e) last.set(r.id, ++count);
    return e;
  }
  const tierOf = list => {
    if (!list || !list.length) return null;
    const y = Math.min(...list.map(age));
    return ['e', 'b', 'g'][y];
  };
  const bandOf = list => (list && list.length ? Family.BANDS[Math.min(...list.map(age))] : null);
  function target() {
    const e = fam.eligible();
    if (!e.length) return null;
    const k = fam.kids(), g = fam.grownups();
    for (let tries = 0; tries < PATTERN.length; tries++) {
      const t = PATTERN[step++ % PATTERN.length];
      if (t === 'one') { const r = next(); return { kind: 'one', who: [r], tier: tierOf([r]) }; }
      if (t === 'kids' && k.length >= 2) { order(k); return { kind: 'kids', who: k, tier: tierOf(k) }; }
      if (t === 'grownups' && g.length && k.length) { order(g); return { kind: 'grownups', who: g, tier: 'g' }; }
      if (t === 'car' && e.length >= 2) { order(e); return { kind: 'car', who: e, tier: tierOf(e) }; }
    }
    const r = next(); return { kind: 'one', who: [r], tier: tierOf([r]) };
  }
  return { next, order, target, tierOf, bandOf };
}

// Pacing. Three layers, each with its own rhythm, scaled by the family's energy setting:
//   ambient   a little line every 30 to 60 seconds that never needs an answer
//   encounter a treasure question every 2 to 4 minutes (sooner if the road brings one, never closer than the minimum)
//   game      a family game in a quiet gap after an encounter; the next encounter then waits its full gap after the game
// Quiet time stops all three until it is switched off.
const Pace = (() => {
  const BASE = { ambient: [30, 60], encounter: [120, 240], game: [300, 480] };   // seconds
  const ENERGY = { calm: { ambient: 2, encounter: 1.5, game: 1.6 }, lively: { ambient: 1, encounter: 1, game: 1 }, nonstop: { ambient: 0.6, encounter: 0.6, game: 0.6 } };
  const AFTER_ENCOUNTER = 20000, GAME_AFTER = 45000;
  function make(o = {}) {
    let energy = ENERGY[o.energy] ? o.energy : 'lively', quiet = false;
    const rand = o.rand || Math.random, next = {}, last = { ambient: -1e12, encounter: -1e12, game: -1e12 };
    const span = (layer) => BASE[layer].map(s => s * ENERGY[energy][layer] * 1000);
    const plan = (layer, now) => { const [lo, hi] = span(layer); next[layer] = now + lo + (hi - lo) * rand(); };
    function start(now) { plan('ambient', now); plan('game', now); last.encounter = now - span('encounter')[0] * 0.5; }
    start(o.now || 0);
    const encounterMin = now => now - last.encounter >= span('encounter')[0];
    const encounterMax = now => now - last.encounter >= span('encounter')[1];
    return {
      // A treasure may come when the road brings one (dueByRoad) after the minimum gap, and always comes by the maximum.
      encounter: (now, dueByRoad) => !quiet && encounterMin(now) && (!!dueByRoad || encounterMax(now)),
      ambient: now => !quiet && now >= next.ambient && now - last.encounter >= AFTER_ENCOUNTER && now - last.game >= AFTER_ENCOUNTER,
      game: now => !quiet && now >= next.game && now - last.encounter >= GAME_AFTER,
      fired(layer, now) {
        last[layer] = now; plan(layer, now);
        if (layer === 'game') last.encounter = Math.max(last.encounter, now - span('encounter')[0] * 0.5);   // a game fills the encounter slot
        if (layer !== 'ambient') next.ambient = Math.max(next.ambient, now + AFTER_ENCOUNTER);
      },
      setEnergy(e) { if (ENERGY[e]) energy = e; },
      energy: () => energy,
      setQuiet(q) { quiet = !!q; },
      quiet: () => quiet,
      span,
    };
  }
  return { make, BASE, ENERGY };
})();

if (typeof module !== 'undefined') module.exports = { Family, makeTurns, Pace };

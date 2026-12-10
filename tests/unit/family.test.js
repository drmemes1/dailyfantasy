// Tests for family.js: profiles, turn-taking and pacing. Run with: npx vitest run
import { createSaved } from '../../src/engine/saved';
const assert = require('node:assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

function fresh() {
  const store = {};
  const local = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const ctx = { GrooEngine: { saved: createSaved({ idb: null, local }) }, Date, Math, JSON, String, Set, Map, console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'family.js'), 'utf8') + '\n;globalThis.Family=Family;globalThis.makeTurns=makeTurns;globalThis.Pace=Pace;', ctx);
  ctx.store = store;
  return ctx;
}
const crew = F => F.useTemporary(F.parse('Mia:4-6,Leo:7-10,Ava:7-10,Mum:grown-up,Dad:grown-up:driver'));

test('profiles keep only allowed fields and are stored on this device only', () => {
  const c = fresh();
  c.Family.put({ name: 'Mia <b>', band: '4-6', avatar: 'owl', email: 'x@y.z', callsign: 'cs-rocket', driver: false });
  const saved = JSON.parse(c.store.groo_family);
  assert.strictEqual(saved.riders[0].name, 'Mia B');   // tags stripped; each word starts with a capital
  assert.strictEqual(saved.riders[0].email, undefined);
  assert.deepStrictEqual(Object.keys(saved.riders[0]).sort(), ['avatar', 'away', 'band', 'callsign', 'driver', 'id', 'joins', 'name', 'ride']);
});

test('names show with a capital at the start of each word, the rest as typed', () => {
  const c = fresh();
  for (const [typed, shown] of [['mia', 'Mia'], ['anne-marie jo', 'Anne-Marie Jo'], ['McKay', 'McKay'], ['élodie', 'Élodie']]) {
    c.Family.put({ name: typed, band: '4-6' });
    assert.strictEqual(c.Family.riders().at(-1).name, shown);
  }
});

test('only one driver, and the driver is never asked unless they play along', () => {
  const c = fresh(), F = c.Family;
  F.put({ name: 'Mum', band: 'grown-up', driver: true });
  F.put({ name: 'Dad', band: 'grown-up', driver: true });
  assert.strictEqual(F.riders().filter(r => r.driver).length, 1);
  assert.strictEqual(F.driver().name, 'Dad');
  crew(F);
  const T = c.makeTurns(F);
  for (let i = 0; i < 60; i++) { const t = T.target(); assert.ok(t.who.every(r => !r.driver), 'driver was asked'); }
  F.useTemporary(F.parse('Mia:4-6,Dad:grown-up:driver:joins'));
  assert.ok(F.eligible().some(r => r.name === 'Dad'), 'a driver who plays along can be asked');
});

test('turns go round fairly: nobody gets a second turn before everyone has had one', () => {
  const c = fresh(), F = c.Family; crew(F);
  const T = c.makeTurns(F), seen = [];
  for (let i = 0; i < 8; i++) seen.push(T.next().name);
  assert.deepStrictEqual(seen.slice(0, 4).sort(), ['Ava', 'Leo', 'Mia', 'Mum']);
  assert.deepStrictEqual(seen.slice(4).sort(), ['Ava', 'Leo', 'Mia', 'Mum']);
});

test('targets cover one person, the kids, the grown-ups and the whole car, with fitting difficulty', () => {
  const c = fresh(), F = c.Family; crew(F);
  const T = c.makeTurns(F), kinds = {};
  for (let i = 0; i < 14; i++) {
    const t = T.target(); kinds[t.kind] = (kinds[t.kind] || 0) + 1;
    if (t.kind === 'kids') { assert.ok(t.who.every(r => r.band !== 'grown-up')); assert.strictEqual(t.tier, 'e'); }
    if (t.kind === 'grownups') { assert.ok(t.who.every(r => r.band === 'grown-up')); assert.strictEqual(t.tier, 'g'); }
    if (t.kind === 'car') assert.strictEqual(t.tier, 'e', 'the whole car gets a question the youngest can answer');
    if (t.kind === 'one') assert.strictEqual(t.tier, { '4-6': 'e', '7-10': 'b', 'grown-up': 'g' }[t.who[0].band]);
  }
  assert.deepStrictEqual(Object.keys(kinds).sort(), ['car', 'grownups', 'kids', 'one']);
  assert.ok(kinds.one > kinds.car, 'most questions go to one person');
});

test('with one child and the driver, every question goes to the child', () => {
  const c = fresh(), F = c.Family;
  F.useTemporary(F.parse('Leo:7-10,Mum:grown-up:driver'));
  const T = c.makeTurns(F);
  for (let i = 0; i < 10; i++) { const t = T.target(); assert.strictEqual(t.kind, 'one'); assert.strictEqual(t.who[0].name, 'Leo'); }
});

// A simulated hour of driving: counts how often each layer may fire at each energy level.
function hour(c, energy, quietFrom) {
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const p = c.Pace.make({ energy, rand, now: 0 }), n = { ambient: 0, encounter: 0, game: 0 }, gaps = [];
  let lastEnc = null;
  for (let t = 0; t < 3600e3; t += 1000) {
    if (quietFrom != null && t >= quietFrom) p.setQuiet(true);
    const byRoad = t % 36000 === 0;   // the road brings a treasure spot every 36 seconds (0.6 miles at 60 mph)
    if (p.encounter(t, byRoad)) { n.encounter++; if (lastEnc != null) gaps.push(t - lastEnc); lastEnc = t; p.fired('encounter', t); t += 40e3; continue; }
    if (p.game(t)) { n.game++; p.fired('game', t); t += 120e3; continue; }
    if (p.ambient(t)) { n.ambient++; p.fired('ambient', t); t += 6e3; }
  }
  return { n, gaps };
}

test('pacing: encounters every 2 to 4 minutes when lively, and never closer than the minimum', () => {
  const c = fresh(), { n, gaps } = hour(c, 'lively');
  assert.ok(n.encounter >= 12 && n.encounter <= 24, 'encounters per hour: ' + n.encounter);
  assert.ok(Math.min(...gaps) >= 120e3, 'closest encounters: ' + Math.min(...gaps));
  assert.ok(Math.max(...gaps) <= 240e3 + 160e3, 'longest gap: ' + Math.max(...gaps));
  assert.ok(n.ambient > n.encounter, 'little lines come more often than encounters');
  assert.ok(n.game >= 1, 'at least one family game in an hour');
});

test('pacing: calm talks least, non-stop most', () => {
  const c = fresh();
  const calm = hour(c, 'calm').n, lively = hour(c, 'lively').n, non = hour(c, 'nonstop').n;
  const total = x => x.ambient + x.encounter + x.game;
  assert.ok(total(calm) < total(lively) && total(lively) < total(non), JSON.stringify({ calm, lively, non }));
  assert.ok(calm.encounter < non.encounter);
  assert.ok(calm.ambient < non.ambient);
});

test('quiet time stops every layer', () => {
  const c = fresh();
  const all = hour(c, 'nonstop').n, quiet = hour(c, 'nonstop', 600e3).n, firstTen = hour(c, 'nonstop', 0).n;
  assert.ok(quiet.ambient < all.ambient && quiet.encounter < all.encounter);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(firstTen)), { ambient: 0, encounter: 0, game: 0 });
});

test('a family game starts in a gap after an encounter, and the next encounter waits after it', () => {
  const c = fresh(), p = c.Pace.make({ energy: 'lively', rand: () => 0, now: 0 });
  p.fired('encounter', 1000e3);
  assert.strictEqual(p.game(1000e3 + 10e3), false, 'not right after an encounter');
  assert.strictEqual(p.game(1000e3 + 60e3), true, 'in the gap');
  p.fired('game', 1000e3 + 180e3);   // the game ends three minutes later
  assert.strictEqual(p.encounter(1000e3 + 200e3, true), false, 'no treasure straight after a game');
  assert.strictEqual(p.encounter(1000e3 + 180e3 + 61e3, true), true, 'treasures come back after a short breather');
});

test('simulated riders parse from the address', () => {
  const c = fresh(), r = c.Family.parse('Mia:4-6:owl,Dad:grown-up:driver:joins');
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].avatar, 'owl');
  assert.ok(r[1].driver && r[1].joins);
});

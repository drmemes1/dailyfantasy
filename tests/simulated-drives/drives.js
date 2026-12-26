// Simulated drives: the real game on the routes in routes/, sped up. Each checks what happened on the drive.
const { open, startTrip } = require('../browser/lib');

module.exports = [
  ['whole drive: treasures, calm star, nothing to touch while moving', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20'); await startTrip(p);
    let rounds = 0, wasOn = false, asking = 0; const t0 = Date.now();
    while (Date.now() - t0 < 150000) {
      await p.waitForTimeout(400);
      const s = await p.evaluate(() => ({ on: document.querySelector('#card').classList.contains('on'), asking: document.querySelector('#game').classList.contains('asking'), nextOp: getComputedStyle(document.querySelector('#next')).opacity, busy: Groo.engine.session.busy() }));
      if (s.on && !wasOn) rounds++; wasOn = s.on; if (s.on && s.asking && s.nextOp === '0') asking++;
      if (rounds >= 2 && !s.on && !s.busy) break;
    }
    const r = await p.evaluate(() => ({ calm: Groo.engine.wallet.history().filter(t => t.reason === 'calm').length, v: __v }));   // calm stars are in the star ledger
    c.ok(rounds >= 2, `two treasure rounds happened (${rounds})`);
    c.ok(asking > 0, 'the question card shows and the next-treasure card hides');
    c.ok(r.calm >= 1, 'a smooth drive earns a calm star');
    c.ok(r.v.badShows === 0, 'the parked menu is never shown while moving');
    const log = await p.evaluate(() => Groo.engine.bus.log().map(e => e.type + (e.kind ? ' ' + e.kind : '')));
    let active = 0, overlap = false;
    for (const e of log) { if (e.startsWith('ENCOUNTER_STARTED')) { if (active) overlap = true; active++; } if (e.startsWith("CHALLENGE_COMPLETED")) active--; }
    c.ok(log[0] === 'ADVENTURE_STARTED' && log.includes('ADVENTURE_READY'), 'the session starts, then is ready after the welcome');
    c.ok(!overlap, 'the session never runs two encounters at once');
    c.ok(log.filter(e => e === 'ENCOUNTER_STARTED treasure').length >= 2, 'treasures are encounters in the session log');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    c.ok(p.miss.length === 0, 'no missing files ' + p.miss.join(' | '));
    await p.close();
  }],

  ['the same seed replays the same drive', async (b, U, c) => {
    const run = async () => {
      const p = await open(b, U, '?sim=sample&speed=20&seed=7&riders=Mia:4-6,Leo:7-10&flags=turnTaking'); await startTrip(p);
      // Wait until the second question has been chosen (it is chosen as the second treasure starts), not until it is answered.
      await p.waitForFunction(() => asked.length >= 2, null, { timeout: 300000 });
      const r = await p.evaluate(() => ({ seed: Groo.engine.seed, asked: asked.slice(0, 2), turns: (window.GrooLog || []).filter(e => e.layer === 'turn').map(e => e.what).slice(0, 2) }));
      await p.close(); return r;
    };
    const a = await run(), b2 = await run();
    console.log('    questions: ' + a.asked.join(' ') + ' / ' + b2.asked.join(' '));
    c.ok(a.seed === 7 && b2.seed === 7, 'the seed comes from the address');
    c.ok(a.asked.length >= 2 && JSON.stringify(a.asked) === JSON.stringify(b2.asked), 'the same questions, in the same order');
    c.ok(JSON.stringify(a.turns) === JSON.stringify(b2.turns), 'the same turns');
  }],

  ['hard stop: the leg with the hard stop earns no calm star', async (b, U, c) => {
    // The stop is in the middle of the route: an earlier smooth leg may rightly earn a star, the leg with the stop must not.
    const p = await open(b, U, '?sim=brake&speed=5'); await startTrip(p);
    const noticed = await p.waitForFunction(() => harsh, null, { timeout: 300000 }).then(() => true, () => false);
    c.ok(noticed, 'the hard stop is noticed');
    const before = await p.evaluate(() => ({ calm: Groo.engine.wallet.history().filter(t => t.reason === 'calm').length, found: found.length }));
    await p.waitForFunction(n => found.length > n && !Groo.engine.session.busy(), before.found, { timeout: 300000 });
    const after = await p.evaluate(() => ({ calm: Groo.engine.wallet.history().filter(t => t.reason === 'calm').length, v: __v }));
    c.ok(after.calm === before.calm, `no calm star for that leg (${before.calm} before, ${after.calm} after)`);
    c.ok(after.v.badShows === 0, 'the parked menu is never shown while moving');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['a browser that gives no speed or heading (some car browsers)', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=10&nospeed=1'); await startTrip(p);
    await p.waitForTimeout(40000);
    const r = await p.evaluate(() => ({ mph: pos && pos.mph, heading, v: __v }));
    c.ok(r.v.shows === 0, 'the parked menu is never shown while moving without speed');
    c.ok(r.mph > 20 && r.mph < 50, `speed is worked out from movement (${Math.round(r.mph)} mph; the route is 30)`);
    c.ok(r.heading != null, 'heading is worked out from movement');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['parked without speed: the parked menu appears only once stopped', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4&nospeed=1'); await startTrip(p);
    const got = await p.waitForFunction(() => document.querySelector('#game.parked'), null, { timeout: 180000 }).then(() => true, () => false);
    c.ok(got, 'the parked menu appears once stopped');
    c.ok((await p.evaluate(() => __v.badShows)) === 0, 'and not before');
    await p.close();
  }],

  ['no location at all: treasures come by time', async (b, U, c) => {
    const p = await open(b, U, '?sim=none&speed=20'); await startTrip(p);
    await p.waitForTimeout(3000);
    c.ok(await p.isVisible('#note'), 'a note explains there is no location');
    c.ok(!/ mi$/.test(await p.textContent('#left')) && !/^Near /.test(await p.textContent('#nextname')), 'no invented distance or town when playing by time');
    c.ok(!(await p.isVisible('#menubtn')), 'no the parked menu without location');
    const got = await p.waitForFunction(() => found.length >= 1 && !Groo.engine.session.busy(), null, { timeout: 120000 }).then(() => true, () => false);
    c.ok(got, 'a treasure still comes');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['family games and little lines run as encounters', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&energy=nonstop&riders=Mia:4-6,Leo:7-10&flags=familyGames,energy,turnTaking');
    await startTrip(p);
    const kinds = () => p.evaluate(() => Groo.engine.bus.log().filter(e => e.type === 'CHALLENGE_COMPLETED').map(e => e.kind));
    const got = await p.waitForFunction(() => { const d = k => Groo.engine.bus.log().some(e => e.type === 'CHALLENGE_COMPLETED' && e.kind === k); return d('family_game') && d('ambient'); }, null, { timeout: 360000 }).then(() => true, () => false);
    const k = await kinds();
    console.log('    finished: ' + k.join(', '));
    c.ok(k.includes('family_game'), 'a family game started and finished');
    c.ok(k.includes('ambient'), 'a little line was said');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['family: turns rotate, explorers get Juniper\'s mix, the driver is never asked alone', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&riders=Mia:4-6,Leo:7-10,Dad:grown-up:driver&energy=nonstop&flags=turnTaking,energy');
    await startTrip(p);
    const got = await p.waitForFunction(() => (window.GrooLog || []).filter(x => x.layer === 'turn').length >= 2 && !Groo.engine.session.busy(), null, { timeout: 270000 }).then(() => true, () => false);
    const turns = await p.evaluate(() => (window.GrooLog || []).filter(e => e.layer === 'turn').map(e => e.what));
    console.log('    turns: ' + turns.join(' / '));
    c.ok(got, `at least two turns (${turns.length})`);
    c.ok(turns.length < 2 || turns[0].split(/\W/)[0] !== turns[1].split(/\W/)[0], 'the second turn goes to someone else');
    c.ok(!turns.some(t => /^Dad\b/.test(t)), 'the driver is never asked alone');
    c.ok(turns.some(t => /^Mia\b/.test(t)) && turns.some(t => /^Leo\b/.test(t)), 'both children get a turn');
    c.ok(!turns.some(t => /^(Mia|Leo)\b.*grown-up/.test(t)), 'explorers never get a grown-ups\' question');
    c.ok(await p.evaluate(() => Family.riders().find(r => r.name === 'Leo').band === '4-6'), 'a rider given as 7-10 is an explorer now');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

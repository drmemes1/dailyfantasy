// Simulated drives: the real game on the routes in routes/, sped up. Each checks what happened on the drive.
const { open, startTrip } = require('../browser/lib');

module.exports = [
  ['whole drive: treasures, calm star, nothing to touch while moving', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20'); await startTrip(p);
    let rounds = 0, wasOn = false, asking = 0; const t0 = Date.now();
    while (Date.now() - t0 < 150000) {
      await p.waitForTimeout(400);
      const s = await p.evaluate(() => ({ on: document.querySelector('#card').classList.contains('on'), asking: document.querySelector('#game').classList.contains('asking'), nextOp: getComputedStyle(document.querySelector('#next')).opacity, busy }));
      if (s.on && !wasOn) rounds++; wasOn = s.on; if (s.on && s.asking && s.nextOp === '0') asking++;
      if (rounds >= 2 && !s.on && !s.busy) break;
    }
    const r = await p.evaluate(() => ({ calm, v: __v }));
    c.ok(rounds >= 2, `two treasure rounds happened (${rounds})`);
    c.ok(asking > 0, 'the question card shows and the next-treasure card hides');
    c.ok(r.calm >= 1, 'a smooth drive earns a calm star');
    c.ok(r.v.badShows === 0, 'Ask Groo is never shown while moving');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    c.ok(p.miss.length === 0, 'no missing files ' + p.miss.join(' | '));
    await p.close();
  }],

  ['hard stop: the leg with the hard stop earns no calm star', async (b, U, c) => {
    // The stop is in the middle of the route: an earlier smooth leg may rightly earn a star, the leg with the stop must not.
    const p = await open(b, U, '?sim=brake&speed=5'); await startTrip(p);
    const noticed = await p.waitForFunction(() => harsh, null, { timeout: 300000 }).then(() => true, () => false);
    c.ok(noticed, 'the hard stop is noticed');
    const before = await p.evaluate(() => ({ calm, found: found.length }));
    await p.waitForFunction(n => found.length > n && !busy, before.found, { timeout: 300000 });
    const after = await p.evaluate(() => ({ calm, v: __v }));
    c.ok(after.calm === before.calm, `no calm star for that leg (${before.calm} before, ${after.calm} after)`);
    c.ok(after.v.badShows === 0, 'Ask Groo is never shown while moving');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['a browser that gives no speed or heading (some car browsers)', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=10&nospeed=1'); await startTrip(p);
    await p.waitForTimeout(40000);
    const r = await p.evaluate(() => ({ mph: pos && pos.mph, heading, v: __v }));
    c.ok(r.v.shows === 0, 'Ask Groo is never shown while moving without speed');
    c.ok(r.mph > 20 && r.mph < 50, `speed is worked out from movement (${Math.round(r.mph)} mph; the route is 30)`);
    c.ok(r.heading != null, 'heading is worked out from movement');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['parked without speed: Ask Groo appears only once stopped', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4&nospeed=1'); await startTrip(p);
    const got = await p.waitForFunction(() => document.querySelector('#game.parked'), null, { timeout: 90000 }).then(() => true, () => false);
    c.ok(got, 'Ask Groo appears once stopped');
    c.ok((await p.evaluate(() => __v.badShows)) === 0, 'and not before');
    await p.close();
  }],

  ['no location at all: treasures come by time', async (b, U, c) => {
    const p = await open(b, U, '?sim=none&speed=20'); await startTrip(p);
    await p.waitForTimeout(3000);
    c.ok(await p.isVisible('#note'), 'a note explains there is no location');
    c.ok(!(await p.isVisible('#askbtn')), 'no Ask Groo without location');
    const got = await p.waitForFunction(() => found.length >= 1 && !busy, null, { timeout: 120000 }).then(() => true, () => false);
    c.ok(got, 'a treasure still comes');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['family: turns rotate, little questions for little ones, the driver is never asked alone', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=20&riders=Mia:4-6,Leo:7-10,Dad:grown-up:driver&energy=nonstop&flags=turnTaking,energy');
    await startTrip(p);
    const got = await p.waitForFunction(() => (window.GrooLog || []).filter(x => x.layer === 'turn').length >= 2 && !busy, null, { timeout: 270000 }).then(() => true, () => false);
    const turns = await p.evaluate(() => (window.GrooLog || []).filter(e => e.layer === 'turn').map(e => e.what));
    console.log('    turns: ' + turns.join(' / '));
    c.ok(got, `at least two turns (${turns.length})`);
    c.ok(turns.length < 2 || turns[0].split(/\W/)[0] !== turns[1].split(/\W/)[0], 'the second turn goes to someone else');
    c.ok(!turns.some(t => /^Dad\b/.test(t)), 'the driver is never asked alone');
    c.ok(turns.some(t => /^Mia\b/.test(t)) && turns.some(t => /^Leo\b/.test(t)), 'both children get a turn');
    c.ok(!turns.some(t => /^Mia\b.*(big|grown-up)/.test(t)), 'the four-year-old only gets little questions');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

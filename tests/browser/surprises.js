// The surprise layer (docs/SURPRISES.md, stage b): beats between questions, a gag card with nothing to tap, sounds made
// on the device, Silly sounds off swaps rude sounds, and with the flag off surprises.js is never fetched.
const { open, startTrip } = require('./lib');

const Q = '?sim=sample&speed=10&flags=surprises,-familyGames&riders=Mia:4-6,Dad:grown-up:driver&energy=nonstop';
const fetched = p => p.evaluate(() => performance.getEntriesByType('resource').some(e => /\/surprises\.js$/.test(e.name)));
const beats = p => p.evaluate(() => (window.GrooSurprises ? GrooSurprises.timeline() : []));

module.exports = [
  ['surprises: gags come between questions, on a card with nothing to tap', async (b, U, c) => {
    const p = await open(b, U, Q); await startTrip(p);
    await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.timeline().filter(x => x.category === 'gag').length >= 2, null, { timeout: 180000 });
    c.ok(await fetched(p), 'surprises.js was fetched because the flag is on');
    await p.waitForSelector('#beat.on', { timeout: 30000 });
    const card = await p.evaluate(() => { const el = document.querySelector('#beat'); return { chip: el.querySelector('.chip').textContent, text: el.querySelector('.txt').textContent, buttons: el.querySelectorAll('button,a,input').length, events: getComputedStyle(el).pointerEvents }; });
    c.ok(card.chip.length > 0 && card.text.length > 0, `the card shows a chip and a line ("${card.chip}": "${card.text}")`);
    c.ok(card.buttons === 0 && card.events === 'none', 'nothing on the card can be tapped');
    c.ok(!/\{who\}/.test(card.text), 'a blamed rider is filled in on screen');
    const t = await beats(p);
    c.ok(!t.some((x, i) => i && x.category === 'question' && t[i - 1].category === 'question'), 'never two questions in a row: ' + t.map(x => x.category).join(' '));
    c.ok(t.slice(0, -1).every(x => x.category !== 'gag' || x.sound), 'every finished gag played a sound');
    c.ok(t.filter(x => x.category === 'question').length <= Math.ceil(t.length / 2), 'questions are not most of the beats');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['surprises: Silly sounds off plays no toots or burps', async (b, U, c) => {
    const p = await open(b, U, Q);
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved.backend() !== 'none', null, { timeout: 20000 }).catch(() => {});
    await p.evaluate(() => Groo.engine.saved.set('surprises', { silly: 'off' }));
    await startTrip(p);
    await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.timeline().filter(x => x.category === 'gag').length >= 5, null, { timeout: 200000 });
    const t = await beats(p);
    c.ok(!t.some(x => x.sound === 'fart' || x.sound === 'burp'), 'no rude sound in ' + t.filter(x => x.sound).map(x => x.sound).join(', '));
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['surprises: shout moments, dares, silly voices, would-you-rathers and world gags', async (b, U, c) => {
    const p = await open(b, U, Q);
    // Only the stage c kinds, so each comes up quickly (the test narrows what the page offers; the game is unchanged).
    await p.waitForFunction(() => typeof Content !== 'undefined', null, { timeout: 20000 });
    await p.evaluate(() => { const q = Content.query; Content.query = (t, f) => t === 'beat' ? q(t, f).filter(i => ['shout', 'dare', 'voice', 'wyr', 'world'].includes(i.data.kind)) : q(t, f); });
    await startTrip(p);
    let sawBars = false, sawScene = false, sawProgress = false, overCar = 0;
    const until = Date.now() + 300000;
    while (Date.now() < until) {
      const s = await p.evaluate(() => {
        const car = document.querySelector('#car').getBoundingClientRect(), fx = [...document.querySelectorAll('#beatfx span')];
        const over = fx.filter(e => { const r = e.getBoundingClientRect(); return r.right > car.left && r.left < car.right && r.bottom > car.top && r.top < car.bottom && getComputedStyle(e).animationName === 'fx-rain'; }).length;
        return { bars: document.querySelector('#beat.listening') !== null, scene: fx.length > 0, prog: !!document.querySelector('#beat.timed'), over,
          kinds: [...new Set((window.GrooSurprises ? GrooSurprises.timeline() : []).map(x => x.kind).filter(Boolean))] };
      });
      sawBars ||= s.bars; sawScene ||= s.scene; sawProgress ||= s.prog; overCar = Math.max(overCar, s.over);
      if (s.kinds.length >= 4 && sawBars && sawScene && sawProgress) break;
      await p.waitForTimeout(300);
    }
    const t = await beats(p), kinds = [...new Set(t.map(x => x.kind).filter(Boolean))];
    c.ok(kinds.length >= 4, 'four kinds or more came up: ' + kinds.join(', '));
    c.ok(sawBars, 'a listening moment shows the bars on the card');
    c.ok(sawScene, 'a world gag draws its scene on the map');
    c.ok(sawProgress, 'a dare shows how long is left');
    c.ok(overCar === 0, 'falling things never cross the car');
    c.ok(t.filter(x => ['shout', 'voice'].includes(x.kind)).every((x, i, a) => i === a.length - 1 || x.heard !== undefined), 'every finished listening beat noted whether anybody was heard');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['surprises: with the flag off the layer is never fetched', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=10'); await startTrip(p);
    await p.waitForTimeout(8000);
    c.ok(!(await fetched(p)), 'surprises.js was not fetched');
    c.ok(await p.evaluate(() => !document.querySelector('#beat')), 'no beat card');
    await p.close();
  }],
];

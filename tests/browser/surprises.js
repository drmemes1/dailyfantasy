// The surprise layer (docs/SURPRISES.md, stage b): beats between questions, a gag card with nothing to tap, sounds made
// on the device, Silly sounds off swaps rude sounds, and with the flag off surprises.js is never fetched.
const { open, startTrip } = require('./lib');

const Q = '?sim=sample&speed=10&flags=surprises,-familyGames&riders=Mia:4-6,Dad:grown-up:driver&energy=nonstop';
const fetched = p => p.evaluate(() => performance.getEntriesByType('resource').some(e => /\/surprises\.js$/.test(e.name)));
const beats = p => p.evaluate(() => (window.GrooSurprises ? GrooSurprises.timeline() : []));

module.exports = [
  ['surprises: gags come between questions, on a card with nothing to tap', async (b, U, c) => {
    const p = await open(b, U, Q);
    // Only gags among the beats, so two come up quickly; questions still come from the page (the game is unchanged).
    await p.waitForFunction(() => typeof Content !== 'undefined', null, { timeout: 20000 });
    await p.evaluate(() => { const q = Content.query; Content.query = (t, f) => t === 'beat' ? q(t, f).filter(i => i.data.kind === 'gag') : q(t, f); });
    await startTrip(p);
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
    // Only gags, so five come up quickly (the test narrows what the page offers; the game is unchanged).
    await p.evaluate(() => { const q = Content.query; Content.query = (t, f) => t === 'beat' ? q(t, f).filter(i => i.data.kind === 'gag') : q(t, f); });
    await startTrip(p);
    await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.timeline().filter(x => x.category === 'gag').length >= 5, null, { timeout: 200000 });
    const t = await beats(p);
    c.ok(!t.some(x => x.sound === 'fart' || x.sound === 'burp'), 'no rude sound in ' + t.filter(x => x.sound).map(x => x.sound).join(', '));
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['surprises: shout moments, dares, silly voices, would-you-rathers and world gags', async (b, U, c) => {
    const p = await open(b, U, Q);
    await p.waitForFunction(() => typeof Content !== 'undefined', null, { timeout: 20000 });
    // Within each category, the kinds not seen yet come first, so each new beat tends to be a new kind. A category is
    // never emptied: the scheduler keeps a due slot until a beat of that category plays, so an empty one stops them all.
    await p.evaluate(() => {
      const q = Content.query, CAT = { world: 'gag', shout: 'shout', dare: 'dare', voice: 'dare', wyr: 'dare' };
      Content.query = (t, f) => {
        const all = q(t, f);
        if (t !== 'beat') return all;
        const seen = new Set((window.GrooSurprises ? GrooSurprises.timeline() : []).map(x => x.kind));
        const fresh = i => CAT[i.data.kind] && !seen.has(i.data.kind);
        const cats = new Set(all.filter(fresh).map(i => CAT[i.data.kind]));
        const cat = i => CAT[i.data.kind] ?? (i.data.kind === 'gag' ? 'gag' : null);
        return all.filter(i => !cats.has(cat(i)) || fresh(i));
      };
    });
    await startTrip(p);
    let sawBars = false, sawScene = false, sawProgress = false, overCar = 0;
    // At about one beat a minute in real time, eight minutes leaves room on a slow CI machine. The loop stops as soon as
    // everything below has been seen.
    const until = Date.now() + 480000;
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
  ['surprises: hitchhikers, mystery boxes and chases finish later, one at a time, with gems counted once', async (b, U, c) => {
    const p = await open(b, U, Q.replace('flags=surprises', 'flags=surprises,economy'));
    await p.waitForFunction(() => typeof Content !== 'undefined', null, { timeout: 20000 });
    await p.evaluate(() => { const q = Content.query; Content.query = (t, f) => t === 'beat' ? q(t, f).filter(i => ['hitchhiker', 'box', 'chase', 'gag'].includes(i.data.kind)) : q(t, f); });
    await startTrip(p);
    let rode = false, beside = true;
    const until = Date.now() + 360000;
    while (Date.now() < until) {
      const s = await p.evaluate(() => {
        const el = document.querySelector('.sx-on'), car = document.querySelector('#car').getBoundingClientRect();
        const r = el && el.getBoundingClientRect(), over = !!r && r.right - 4 > car.left && r.left + 4 < car.right && r.bottom - 4 > car.top && r.top + 4 < car.bottom;
        const t = window.GrooSurprises ? GrooSurprises.timeline() : [];
        return { riding: window.GrooSurprises && GrooSurprises.riding(), shown: !!el && el.style.opacity !== '0', over, follows: [...new Set(t.filter(x => x.category === 'follow').map(x => x.kind))] };
      });
      if (s.riding && s.riding.type === 'hitch') { rode = true; if (s.shown && s.over) beside = false; }   // drawn only where the map shows the car
      if (['hitchhiker', 'box', 'chase'].every(k => s.follows.includes(k))) break;
      await p.waitForTimeout(400);
    }
    const t = await beats(p), follows = t.filter(x => x.category === 'follow');
    c.ok(rode, 'a hitchhiker rode along');
    c.ok(beside, 'it sits beside the car, never on top of it');
    for (const k of ['hitchhiker', 'box', 'chase']) c.ok(follows.some(x => x.kind === k), k + ' finished: ' + follows.filter(x => x.kind === k).map(x => (x.id || '') + ' +' + x.gems).join(', '));
    // one reward at a time: between a reward beat and its ending, no other reward starts
    let pending = false, overlap = false;
    for (const x of t) { if (x.category === 'reward') { if (pending) overlap = true; pending = true; } if (x.category === 'follow' && ['hitchhiker', 'box', 'chase'].includes(x.kind)) pending = false; }
    c.ok(!overlap, 'never two rewards at once');
    const keys = await p.evaluate(() => Groo.engine.wallet.history().map(x => x.rewardKey));
    c.ok(keys.length > 0 && new Set(keys).size === keys.length, 'gems were added with a reward key each, none twice: ' + keys.join(', '));
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['surprises: map treasures sit at real places, collected nearby, with no directions', async (b, U, c) => {
    const p = await open(b, U, Q.replace('flags=surprises', 'flags=surprises,economy')); await startTrip(p);
    const ok = await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.mapTreasures().length >= 6, null, { timeout: 90000 }).then(() => true, () => false);
    const all = await p.evaluate(() => GrooSurprises.mapTreasures());
    c.ok(ok, `treasures were placed near the car (${all.length})`);
    c.ok(all.length <= 20, 'never a flood of treasures');
    c.ok(all.every(x => ['park', 'playground', 'library', 'museum'].includes(x.type)), 'each one is at a public place: ' + [...new Set(all.map(x => x.type))].join(', '));
    c.ok(all.filter(x => x.rarity !== 'common').every(x => x.name), 'rare and golden ones carry the real place name');
    // walk the trip until one is collected (or the time is up), watching every card for directions
    let directions = false, found = null;
    for (let i = 0; i < 300 && !found; i++) {
      const s = await p.evaluate(() => { const el = document.querySelector('#beat.on'); return { txt: el ? el.textContent : '', map: GrooSurprises.timeline().find(x => x.kind === 'map') || null }; });
      if (/turn (left|right)|→|←|↑|seconds? left|hurry|minutes? left|\b\d+:\d\d\b/i.test(s.txt)) directions = true;
      found = s.map; await p.waitForTimeout(400);
    }
    c.ok(!directions, 'no card ever gives a direction, an arrow or a countdown');
    if (found) {
      c.ok(!!found.id, 'a treasure was collected on the way: ' + found.id + ' +' + found.gems);
      const keys = await p.evaluate(() => Groo.engine.wallet.history().map(x => x.rewardKey));
      c.ok(keys.filter(k => k.startsWith('map:')).length >= 1 && new Set(keys).size === keys.length, 'its gems have a reward key, counted once');
    } else c.ok(true, 'no treasure lay on this route (missing one costs nothing)');
    // Off clears the map; nothing new is placed
    await p.evaluate(() => Groo.engine.saved.set('surprises', { treasures: 'off' }));
    await p.waitForTimeout(3000);
    c.ok(await p.evaluate(() => document.querySelectorAll('.mt').length === 0 && GrooSurprises.chestsDrawn() === 0), 'Map treasures Off takes them off the map');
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

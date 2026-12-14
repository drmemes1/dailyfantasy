// Collectible cards (F4a, behind the collection flag): a drive finds cards from treasure chests, the same seed finds the same
// cards, and the card book is parked-only.
const { open, startTrip, garage } = require('../browser/lib');

const finds = () => Groo.engine.bus.log().filter(e => e.type === 'COLLECTIBLE_DISCOVERED')
  .map(e => ({ id: e.collectibleId, key: e.rewardKey, duplicate: e.duplicate }));

module.exports = [
  ['cards: a drive finds cards, and the same seed finds the same ones', async (b, U, c) => {
    const run = async () => {
      const p = await open(b, U, '?sim=sample&speed=20&seed=11&night=0&flags=collection,economy'); await startTrip(p);
      const got = await p.waitForFunction(() => Groo.engine.bus.log().filter(e => e.type === 'COLLECTIBLE_DISCOVERED').length >= 2, null, { timeout: 360000 }).then(() => true, () => false);
      const r = await p.evaluate(f => ({ finds: eval(f)(), owned: Object.keys(Book.collection().owned()), cards: Book.collection().cards().map(x => [x.id, x.rarity, x.places]),
        treasures: Groo.engine.bus.log().filter(e => e.type === 'CHALLENGE_COMPLETED' && e.kind === 'treasure').length, v: __v,
        balance: Groo.engine.wallet.balance(), ledger: Groo.engine.wallet.history().map(t => [t.amount, t.ref]) }), finds.toString());
      r.got = got; r.errs = p.errs; await p.close(); return r;
    };
    const a = await run(), b2 = await run();
    console.log('    cards: ' + a.finds.map(f => f.id).join(' ') + ' / ' + b2.finds.map(f => f.id).join(' '));
    c.ok(a.got && a.finds.length >= 2, `cards come from treasure chests (${a.finds.length} cards after ${a.treasures} treasures)`);
    c.ok(a.finds.length && JSON.stringify(a.finds.slice(0, 2).map(f => f.id)) === JSON.stringify(b2.finds.slice(0, 2).map(f => f.id)), 'the same seed finds the same cards');
    const rarity = Object.fromEntries(a.cards.map(([id, r]) => [id, r]));
    c.ok(a.finds.every(f => rarity[f.id] === 'common'), 'a new family finds only common cards');
    c.ok(new Set(a.finds.map(f => f.key)).size === a.finds.length, 'every find has its own reward key');
    c.ok(a.owned.length === new Set(a.finds.map(f => f.id)).size, 'the book holds one copy of each card');
    const expect = a.finds.reduce((s, f) => s + (f.duplicate ? 2 : 5), 0);
    c.ok(a.balance === a.ledger.reduce((s, [n]) => s + n, 0) && a.balance >= expect, `gems for each card, and the balance is the ledger (${a.balance} gems, ${a.ledger.length} entries)`);
    c.ok(a.v.badShows === 0, 'nothing to tap while moving');
    c.ok(a.errs.length === 0 && b2.errs.length === 0, 'no script errors ' + a.errs.concat(b2.errs).join(' | '));
  }],

  ['cards: the card book opens only while parked', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4&flags=collection'); await startTrip(p);
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
    await p.evaluate(() => { Book.collection().discover('c-cow', 'test:1'); Book.collection().discover('c-cow', 'test:2'); Book.collection().discover('c-cow', 'test:2'); });
    await p.click('#menubtn');
    c.ok(await p.isVisible('#mbook'), 'the parked menu has a card book button');
    await p.click('#mbook');
    c.ok(await p.isVisible('#book') && !(await p.isVisible('#ask')), 'the book opens in place of the parked menu');
    await p.waitForSelector('#bookcards .cardx', { timeout: 10000 });   // drawn by the parked screens, fetched on first use
    const shown = await p.evaluate(() => ({ got: [...document.querySelectorAll('#bookcards .cardx.got b')].map(x => x.textContent), grey: document.querySelectorAll('#bookcards .cardx:not(.got)').length, cow: document.querySelector('#bookcards .cardx.got small').textContent }));
    c.ok(shown.got.join() === 'Cow' && shown.grey === 28, `owned cards in colour, the rest grey (${shown.got}, ${shown.grey} grey)`);
    c.ok(shown.cow === 'Found 2 times', 'a reward key counted once: found 2 times, not 3');
    await p.evaluate(() => { const s = pos, w = Groo.engine.world; for (let i = 1; i <= 3; i++) w.push({ lat: s.la + i * 0.0001, lon: s.lo, accuracy: 8, speed: 10, heading: 0, at: Groo.engine.clock.now() }); });
    await p.waitForTimeout(300);
    c.ok(!(await p.isVisible('#book')), 'moving off closes the book');
    await p.reload();
    await p.waitForSelector('#opencollection', { timeout: 20000 });
    c.ok((await p.textContent('#opencollection small')) === '1 card found', 'after a reload Home counts the card');
    await p.click('#opencollection');
    await p.waitForSelector('#setupcards .cardx.got', { timeout: 10000 });
    c.ok((await p.textContent('#setupcards .cardx.got b')) === 'Cow', 'and Collection opens the book, with the cow still in it');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['stars: a ride is bought once in the garage, with a second tap', async (b, U, c) => {
    const p = await open(b, U, '?flags=economy');
    await p.waitForFunction(() => typeof Flags !== 'undefined' && Flags.on('economy') && Groo.engine.saved.backend() === 'indexeddb', null, { timeout: 20000 });
    await p.evaluate(() => Groo.engine.wallet.apply({ rewardKey: 'test:1', amount: 30, reason: 'discovery', ref: 'c-cow' }));
    await garage(p);
    await p.waitForSelector('#shapes button[data-id="plane"]');
    const tile = id => p.evaluate(i => { const b = document.querySelector(`#shapes button[data-id="${i}"]`); return { locked: b.classList.contains('locked'), small: b.querySelector('small').textContent, pressed: b.getAttribute('aria-pressed') }; }, id);
    c.ok((await tile('plane')).small === '40 stars' && (await tile('sedan')).small === 'Sedan', 'priced rides show their price; free ones do not');
    await p.click('#shapes button[data-id="plane"]');
    c.ok((await p.textContent('#starNote')) === 'Tap Breeze again to buy it for 40 stars.', 'the first tap only asks');
    await p.click('#shapes button[data-id="plane"]');
    c.ok(/Not enough stars/.test(await p.textContent('#starNote')) && (await tile('plane')).pressed === 'false', 'not enough stars: nothing is bought');
    await p.click('#shapes button[data-id="jetski"]'); await p.click('#shapes button[data-id="jetski"]');
    c.ok((await tile('jetski')).pressed === 'true' && (await p.textContent('#starCount')) === '5', 'two taps buy the jet ski: 30 - 25 = 5 stars');
    await p.click('#shapes button[data-id="sedan"]');
    c.ok(!(await tile('jetski')).locked, 'a ride bought stays unlocked');
    await p.reload();
    await p.waitForFunction(() => typeof Flags !== 'undefined' && Flags.on('economy') && Groo.engine.saved.backend() === 'indexeddb', null, { timeout: 20000 });
    const w = await p.evaluate(() => ({ balance: Groo.engine.wallet.balance(), bought: Groo.engine.wallet.bought(), again: Groo.engine.wallet.apply({ rewardKey: 'test:1', amount: 30, reason: 'discovery', ref: 'c-cow' }).ok }));
    c.ok(w.balance === 5 && w.bought.join() === 'ride:jetski', 'after a reload: 5 stars, the jet ski still bought');
    c.ok(!w.again, 'a reward key already counted adds nothing after a reload');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

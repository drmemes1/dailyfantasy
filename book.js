// book.js: collectible cards in the car (behind the `collection` flag). Loaded after the game script; uses its helpers.
//
// The rules live in the collection engine (src/engine/collections): which cards can turn up, which one does, duplicates
// and reward keys. This file only registers the encounter module and draws the card book.
// A card waits in every treasure chest: after a treasure, at the next free moment, Juniper says which card it is.
// The card book opens only while parked (from Ask Groo, or on the start screen) and closes when the car moves.
const Book = (() => {
  const on = () => Flags.on('collection');
  const P = new URLSearchParams(location.search);
  // Night comes from the clock. A simulated drive can fix it with ?night=1 or ?night=0, so a replay finds the same cards.
  const night = () => (E.sim && P.has('night') ? P.get('night') === '1' : GrooEngine.isNight(T()));
  const NAMES = { wildlife: 'Wildlife', fossil: 'Fossils', landmark: 'Landmarks' };
  let col = null, items = {}, due = false;

  function collection() {
    if (col) return col;
    const list = Content.query('collectible');
    items = Object.fromEntries(list.map(i => [i.id, i]));
    col = GrooEngine.createCollection({ bus: E.bus, saved: E.saved, rng: E.rng.fork('collection'), cards: GrooEngine.cardsFrom(list), now: E.clock.now });
    E.collection = col;
    return col;
  }

  // Every treasure chest holds a card.
  E.bus.on('CHALLENGE_COMPLETED', e => { if (e.kind === 'treasure' && e.outcome !== 'skipped' && on()) due = true; });

  E.encounters.register({
    kind: 'collectible', priority: 35,
    check: () => due && on() && T() - lastT > 15000 && 'card',
    take: () => { due = false; },
    run: async (_, enc) => {
      const c = collection(), where = { places: here.kind ? [here.kind] : [], night: night() };
      if (mapOn && pos && T() - lastFixT < 15000) {
        try { const l = await Promise.race([Around.landmarks(pos.la, pos.lo), wait(2500)]); if (l) where.places.push(...l); } catch (e) {}
      }
      const pick = c.choose(where);
      if (!pick) return 'skipped';
      const who = Flags.on('rollCall') ? Family.riders().map(r => r.id) : [];
      const f = c.discover(pick.id, 'card:' + enc.id, who);
      if (!f) return 'skipped';
      const it = items[pick.id], gems = Flags.on('economy') ? (f.duplicate ? GrooEngine.GEMS.duplicate : GrooEngine.GEMS.discovery) : 0;
      $('#card').classList.add('on'); $('#game').classList.add('asking');
      if (!f.duplicate) {
        card('ask', { where: 'A new card!', q: pick.icon + ' ' + pick.name, st: NAMES[pick.category] });
        say('A new card'); await chime(); await clip('card_new'); await clip(it.voice.found);
        reward('star', gems ? `In your card book · +${gems} gems` : 'In your card book', pick.name);
      } else {
        card('ask', { where: pick.icon + ' ' + pick.name + ' again', q: it.data.question, st: 'Say your answer out loud!' });
        say('A card you have'); await chime(); await clip('card_again'); await clip(it.voice.ask);
        await listen(9000);
        card('answer', { a: it.answer, fact: '' }); await clip(it.voice.answer);
        if (gems) reward('star', 'Found again', `+${gems} gems`);
      }
      await wait(2500); $('#card').classList.remove('on'); $('#game').classList.remove('asking'); say('Watching for treasure');
      lastT = T();
      return 'done';
    },
  });

  // ---------------------------------------------------------------- the card book: owned cards in colour, the rest grey with a hint
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function render(box) {
    const c = collection(), owned = c.owned(), prog = c.progress();
    box.innerHTML = Object.keys(NAMES).filter(k => prog[k]).map(k => `<section><h3>${NAMES[k]} <small>${prog[k].owned} of ${prog[k].total}</small></h3><div class="cards">` +
      c.cards().filter(x => x.category === k).map(x => owned[x.id]
        ? `<div class="cardx got"><span class="ic">${esc(x.icon)}</span><b>${esc(x.name)}</b><small>${owned[x.id].finds > 1 ? 'Found ' + owned[x.id].finds + ' times' : 'Found ' + esc(owned[x.id].first)}</small></div>`
        : `<div class="cardx"><span class="ic">?</span><b>${x.rarity === 'common' ? 'Not found yet' : esc(x.rarity[0].toUpperCase() + x.rarity.slice(1))}</b><small>${esc(x.hint)}</small></div>`).join('') +
      '</div></section>').join('');
  }
  function open() {
    if (!on() || !parked() || S.round()) return;   // the same rule as Ask Groo, which it opens from
    if (S.panel() === 'ask') closeAsk();
    S.openPanel('book'); render($('#bookcards')); $('#game').classList.add('bookopen'); say('Your card book');
  }
  function close() { if (S.panel() === 'book') S.closePanel(); $('#game').classList.remove('bookopen'); if (!S.round()) say('Watching for treasure'); }

  async function init() {
    await Promise.all([Flags.load(), Content.load(), E.saved.ready]);
    if (!on()) return;
    $('#bookbtn').style.display = '';
    $('#bookbtn').onclick = open; $('#bookclose').onclick = close;
    // On the start screen (parked by definition), once something has been found.
    if (Object.keys(collection().owned()).length) { $('#setupbook').style.display = ''; render($('#setupcards')); }
  }
  init();
  return { open, close, collection };
})();

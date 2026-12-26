// book.js: collectible cards in the car (behind the `collection` flag). Loaded after the game script; uses its helpers.
//
// The rules live in the collection engine (src/engine/collections): which cards can turn up, which one does, duplicates
// and reward keys. This file only registers the encounter module and draws the card book.
// A card waits in every treasure chest: after a treasure, at the next free moment, Juniper says which card it is.
// The card book opens only while parked (from the parked map menu or Home) and closes when the car moves.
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
    check: () => due && on() && T() - lastT > 4500 && 'card',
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
      const it = items[pick.id], stars = f.duplicate ? GrooEngine.STARS.duplicate : GrooEngine.STARS.discovery;
      $('#card').classList.add('on'); $('#game').classList.add('asking');
      if (!f.duplicate) {
        card('ask', { where: 'A new card!', q: pick.icon + ' ' + pick.name, st: NAMES[pick.category] });
        say('A new card'); await chime(); if(recordings&&!hasReader()&&!recordings.has(it.voice.found))await clip('star_won');else{await clip('card_new');await clip(it.voice.found)}
        reward('star', `In your card book · +${stars} stars`, pick.name);
      } else if(recordings&&!hasReader()&&(!recordings.has(it.voice.ask)||!recordings.has(it.voice.answer))){
        card('ask',{where:'Found again!',q:pick.icon+' '+pick.name,st:NAMES[pick.category]});
        await chime();await clip('star_won');reward('star','Found again',`+${stars} stars`);
      } else {
        card('ask', { where: pick.icon + ' ' + pick.name + ' again', q: it.data.question, st: 'Say your answer out loud!' });
        say('A card you have'); await chime(); await clip('card_again'); await clip(it.voice.ask);
        await listen(9000);
        card('answer', { a: it.answer, fact: '' }); await clip(it.voice.answer);
        reward('star', 'Found again', `+${stars} stars`);
      }
      await wait(2500); $('#card').classList.remove('on'); $('#game').classList.remove('asking'); say('Watching for treasure');
      lastT = T();
      return 'done';
    },
  });

  // ---------------------------------------------------------------- the card book (src/screens/CardBook.tsx, loaded only when parked)
  const toured = () => Flags.on('welcomeTiers') && GrooEngine.loadWelcome().then(w => w.tour('collection'), () => {});   // seen (welcome.js)
  async function render(box) {
    toured();
    const c = collection(), ui = await GrooEngine.loadScreens();
    ui.book(box, { visitors: window.GrooMapStyle?.visitors?.(), names: NAMES, cards: c.cards(), owned: c.owned(), progress: c.progress() });
  }
  function open() {
    if (!on() || !parked() || S.round()) return;
    S.openPanel('book'); $('#game').classList.add('bookopen'); say('Your card book');
    render($('#bookcards')).catch(() => {});
  }
  function close() { if (S.panel() === 'book') S.closePanel(); $('#game').classList.remove('bookopen'); if (!S.round()) say('Watching for treasure'); }

  async function init() {
    await homeReady;   // share the same validated pack and settings as Home
    if (!on()) return;
    $('#mbook').style.display = '';
    $('#bookclose').onclick = close;
  }
  // From Home's Collection button (parked, before the trip).
  function openFromHome() {
    if (!on()) return;
    $('#setupbook').style.display = 'flex'; render($('#setupcards')).catch(() => {});
    $('#setupbookclose').onclick = () => { $('#setupbook').style.display = 'none'; };
  }
  const count = () => on() ? Object.keys(collection().owned()).length : null;
  init();
  return { open, close, collection, openFromHome, count };
})();

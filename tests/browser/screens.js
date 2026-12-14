// Browser checks of the screens: Ask Groo while parked, the map switched off, phone layouts and the diagnostics page.
const { open, startTrip, home, garage, parked, HERE } = require('./lib');

module.exports = [
  // Step F5 (decision D1): the parked screens are React, in screens.js. index.html never lists it; GrooEngine.loadScreens()
  // fetches it when the front page is drawn (parked, before the trip), once, and the car view's own scripts do not grow.
  ['parked screens: not in the start-up scripts, fetched once when a parked screen is drawn', async (b, U, c) => {
    const scripts = p => p.evaluate(() => ({
      files: performance.getEntriesByType('resource').filter(e => e.initiatorType === 'script').map(e => [e.name.split('/').pop(), e.decodedBodySize]),
      inline: [...document.scripts].filter(x => !x.src).reduce((n, x) => n + x.text.length, 0) }));
    const count = s => s.files.filter(([f]) => f === 'screens.js').length;
    const p = await open(b, U, '?sim=park&speed=4&flags=collection');
    await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved.backend() !== 'none', null, { timeout: 20000 }).catch(() => {});
    await p.waitForSelector('#play', { timeout: 20000 });
    // The front page fetches screens.js as soon as it draws, so check index.html's own source, not the live page.
    c.ok(!/<script[^>]+src="[^"]*(screens|ai|surprises|tesla)\.js/.test(await p.evaluate(() => fetch('index.html').then(r => r.text()))), 'index.html never lists screens.js, ai.js, surprises.js or tesla.js: they are fetched when needed');
    c.ok(!/<script[^>]+src="(garage|ask)\.js/.test(await p.evaluate(() => fetch('index.html').then(r => r.text()))), 'nor garage.js or ask.js (parked only)');
    // Loaded on demand, so not counted.
    const s = await scripts(p), bytes = s.files.filter(([f]) => !/maplibre|^screens\.js$|^ai\.js$|^tesla\.js$|^surprises\.js$|^hear\.js$/.test(f)).reduce((n, f) => n + f[1], 0) + s.inline;
    // The game's own start-up scripts before F5 were 164,672 bytes; React must never add to them. Step F8 added voice
    // (listening windows and the treasure's voice flow, about 5 KB, part of every trip); Part A added the front page's glue
    // (front.js, about 6 KB). The surprise layer added its hook (about 2 KB: the beat content rules, the loader and the
    // Silly sounds setting, then the rules for each kind of beat and the map treasures' hooks, about 3.5 KB in all); the layer itself is surprises.js,
    // fetched only with its flag on and not counted here. Cloud speech (serverSpeech in the engine, about 1.2 KB) is
    // part of every trip that listens. Setup watches for movement only with existing GPS permission.
    // The family Tesla's hooks (loading tesla.js with its flag on, the cover's gear unlock and the arrival moments, about
    // 0.8 KB); the layer itself is tesla.js, fetched only with teslaLink on and not counted here.
    // Owner tester mode's hooks (onDeviceListening on in tester mode, the Grown-ups row, about 0.35 KB), and the map's
    // hooks for mapstyle.js (loading it when map_style_v2 or landmark_art is on, about 1 KB); the speech worker, the tester
    // page, the map style and landmark art are fetched only when used and not counted here.
    // Chest mini-games (docs/MINIGAMES.md): their saved-data schema (the `minigames` key, required in the saved store) and
    // the page's one hook into the surprise layer (v:()=>voice), about 0.1 KB; the games are in surprises.js.
    // Raise this only for code every trip needs, never for React; lower it as screens move out.
    // Landmark discovery and the landmark fact panel (about 0.4 KB) run on every drive with landmark_art on; handing a chest to the mini-games, about 0.1 KB.
    // The chest games' type names (about 0.07 KB), so the start-up content check accepts published chest items; their
    // descriptions stay out of the start-up code.
    // Stars, the one currency (December 2026, owner-approved +1,569 bytes): counting stars for right answers and calm legs
    // (ANSWER_RIGHT, CALM_LEG), the stars count on Home and in the HUD, and the small handle that loads on-device
    // listening. The star shop (shop.js), the hearts-to-stars move (convert.js) and the recognizer (hear.js) load on demand.
    // Raising this needs the owner's say-so each time, with the reason (RULES.md section 2, Start-up code).
    // Then back to the original limit, 186,900: the garage (garage.js) and Ask Groo (ask.js) moved out of start-up and load
    // when first opened, which made room for real places' fun facts, the garage from the map (now the parked menu), and the hooks for
    // greetings by tier (welcome.js). Raising it again needs the owner's say-so (RULES.md section 2, Start-up code).
    // December 2026: the game page's script and front.js are minified at build (186,881 -> 170,000 bytes), and the family
    // layer (together.js) loads when the trip starts (-> 157,450). The limit follows it down; the pacing hooks and the
    // tester overlay's hook are inside it. Raising it needs the owner's say-so (RULES.md section 2, Start-up code).
    // With on-device listening on for everyone, the recognizer's handle (hear.js) starts loading on the start screen;
    // it is still on demand and not counted. Hey Groo's hooks (about 0.6 KB) are inside the limit; heygroo.js is not.
    c.ok(bytes <= 157500, `the start-up scripts did not grow (${bytes} bytes)`);
    c.ok(count(s) === 1, 'the front page fetched the parked screens once');
    await startTrip(p);
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
    await p.evaluate(() => Book.collection().discover('c-cow', 'test:1'));
    // Beats keep coming while parked; if one starts between the check and the tap, try again.
    for (let i = 0; i < 30; i++) {
      await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
      try { await p.click('#askbtn', { timeout: 2000 }); await p.click('#bookbtn', { timeout: 2000 }); await p.waitForSelector('#bookcards .cardx', { timeout: 5000 }); break; } catch (e) { /* a beat began */ }
    }
    c.ok(count(await scripts(p)) === 1, 'the card book uses the same copy: fetched once in all');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['front page: opens without waiting for GPS, pauses during motion and resumes when parked', async (b, U, c) => {
    const p = await open(b, U, '');
    await p.waitForSelector('#fvname', { state: 'attached', timeout: 20000 });
    const covered = () => p.evaluate(() => !document.querySelector('#parkwait').hidden && document.querySelector('#setup').inert);
    c.ok(!(await covered()), 'first visit is usable immediately');
    // Drive north at about 25 mph for 8 seconds.
    let lat = HERE.latitude;
    for (let i = 0; i < 16; i++) { lat += 0.00005; await p.context().setGeolocation({ ...HERE, latitude: lat }); await p.waitForTimeout(500); if (i === 10) c.ok(await covered(), 'while driving setup is paused'); }
    c.ok(await covered(), 'still paused at the end of the drive');
    c.ok(!(await p.click('#fvname', { timeout: 1000, trial: true }).then(() => true, () => false)), 'the name box cannot be tapped while moving');
    // Stop: once still for a few seconds, the page opens.
    await parked(p);
    c.ok(!(await covered()), 'parked: setup resumes');
    await p.fill('#fvname', 'Mia');
    c.ok((await p.inputValue('#fvname')) === 'Mia', 'and the first visit can be filled in');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
    // A phone without permission can finish setup. Starting a trip still uses the normal GPS flow.
    const q = await open(b, U, '', { permissions: [], viewport: { width: 390, height: 844 } });
    await home(q);
    await q.reload();
    await q.waitForSelector('#play');
    c.ok(await q.isEnabled('#play') && !await q.isVisible('#parkwait'), 'returning home works without a fix');
    c.ok(await q.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      return box('.fr-hello').bottom <= box('.fr-today').top && box('#play').bottom <= innerHeight;
    }), 'phone greeting and ride are separate and Play is visible without scrolling');
    await q.close();
  }],

  ['front page with the family Tesla (teslaLink): a tap asks the car once, and only Park opens it', async (b, U, c) => {
    // After movement, simulate an initial stop before GPS can confirm parking. Check the linked car only on explicit request.
    const run = async (gear) => {
      const p = await open(b, U, '?flags=teslaLink', { before: p => p.addInitScript(() => {
        navigator.geolocation.watchPosition = cb => {
          cb({ coords: { latitude: 37, longitude: -122, accuracy: 5, speed: window.stopped ? 0 : 10 } });
          return 1;
        };
      }) });
      let asks = 0;
      await p.route('**/api/tesla/car', r => { asks++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: 'online', gear, mph: 0, heading: 0, route: null }) }); });
      await p.evaluate(() => { window.GrooCloud = { link: () => ({ token: 'a'.repeat(64) }) }; });
      await p.waitForSelector('#parkwait', { state: 'visible', timeout: 20000 });
      c.ok(!await p.isVisible('#pwtesla'), 'no gear button while moving');
      await p.evaluate(() => { window.stopped = true; });
      await p.click('#pwtesla', { timeout: 5000 }); await p.waitForTimeout(800);
      const opened = await p.evaluate(() => document.querySelector('#parkwait').hidden);
      await p.close();
      return { open: opened, asks };
    };
    const P = await run('P'), D = await run('D');
    c.ok(P.open && P.asks === 1, `in Park, one tap opens the page with one read (${JSON.stringify(P)})`);
    c.ok(!D.open && D.asks === 1, `in Drive setup stays paused (${JSON.stringify(D)})`);
    const q = await open(b, U, '', { permissions: [] }), got = [];
    q.on('request', r => got.push(r.url()));
    await q.waitForSelector('#fvname'); await q.waitForTimeout(1000);
    c.ok(!got.some(u => /tesla/.test(u)), 'without the flag, tesla.js is never fetched and the car is never asked');
    await q.close();
  }],

  ['front page: the first visit, then Home with who is riding today', async (b, U, c) => {
    const p = await open(b, U, '');
    await p.waitForSelector('#fvname', { timeout: 20000 }); await parked(p);
    c.ok(!(await p.isVisible('#play')), 'a first visit starts with "Add your first explorer"');
    c.ok(await p.isDisabled('#fvnext'), 'a name is needed first');
    // The Tesla browser has no colour emoji font: avatars are bundled pictures, six to a row, big enough for a fingertip.
    const av = await p.evaluate(() => { const b = [...document.querySelectorAll('#firstvisit .fr-chips.av button')];
      return { n: b.length, loaded: b.filter(x => { const i = x.querySelector('img'); return i && i.complete && i.naturalWidth > 0; }).length,
        rows: new Set(b.map(x => Math.round(x.getBoundingClientRect().top))).size, small: b.filter(x => x.getBoundingClientRect().width < 56).length,
        text: b.map(x => x.textContent).join('') }; });
    c.ok(av.n === 12 && av.loaded === 12 && av.text === '', `the 12 avatars are pictures, not emoji (${JSON.stringify(av)})`);
    c.ok(av.rows === 2 && av.small === 0, 'two rows of six, each at least 56px');
    await p.fill('#fvname', 'Mia'); await p.click('#firstvisit [aria-label="owl"]'); await p.click('#fvnext');
    await p.click('#firstvisit .fr-rides button[data-id="suv"]'); await p.click('#fvdone');
    await p.waitForSelector('#play');
    c.ok((await p.textContent('#hello')) === 'Hi Mia! Ready to see what we find today?', 'Juniper greets the explorer by name');
    c.ok(JSON.stringify(await p.evaluate(() => Family.riders().map(r => [r.name, r.band, r.avatar]))) === '[["Mia","4-6","owl"]]', 'the first explorer is kept, as an explorer');
    c.ok((await p.evaluate(() => Cars.ride().shape)) === 'suv', 'and the ride they picked');
    // Add the driver from Home.
    await p.click('#addexplorer'); await p.fill('#rfname', 'Dad'); await p.click('#riderform button:has-text("Grown-up")');
    c.ok(!(await p.isVisible('#rfjoins')), 'plays along shows only for the driver');
    await p.check('#rfdriver'); await p.click('#rfsave');
    c.ok((await p.$$eval('#riding .fr-tile small', x => x.map(s => s.textContent))).join() === 'Explorer,Driving', 'tiles say Explorer and Driving');
    c.ok((await p.textContent('#hello')).startsWith('Hi Mia!'), 'the driver is not greeted as a player');
    // Leo stays home today.
    await p.click('#addexplorer'); await p.fill('#rfname', 'Leo'); await p.click('#rfsave');
    c.ok((await p.textContent('#hello')).startsWith('Hi Mia and Leo!'), 'a new explorer is greeted');
    await p.click('#riding .fr-tile:has-text("Leo")');
    c.ok((await p.getAttribute('#riding .fr-tile:has-text("Leo")', 'aria-pressed')) === 'false' && (await p.textContent('#hello')).startsWith('Hi Mia!'), 'tapping a tile: not riding today');
    c.ok(JSON.stringify(await p.evaluate(() => Family.eligible().map(r => r.name))) === '["Mia"]', 'only today\'s riders can be asked');
    await p.click('#chatty button[data-v="calm"]');
    c.ok((await p.evaluate(() => Family.energy())) === 'calm', 'how chatty Juniper is, kept');
    await p.reload(); await p.waitForSelector('#play', { timeout: 20000 }); await parked(p);
    c.ok((await p.getAttribute('#riding .fr-tile:has-text("Leo")', 'aria-pressed')) === 'false', 'today\'s riders are remembered for next time');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['front page: Grown-ups keeps every setting and the privacy wording', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&flags=familyGames,rollCall,namesPack');
    await home(p); await p.click('#grownups');
    await p.waitForSelector('#gudone');
    c.ok(!(await p.isVisible('#play')), 'Grown-ups replaces Home');
    const text = await p.textContent('#grown');
    for (const w of ['OpenFreeMap, which tells their servers roughly where you are', 'Never where you were or your route', 'Nothing anyone said is recorded', 'never sent', 'Nothing about your children is sent anywhere'])
      c.ok(text.includes(w), 'the privacy wording is kept: "' + w + '"');
    await p.click('#mapon'); await p.click('button[data-v="simple"]'); await p.click('button[data-v="harder"]'); await p.click('#micon'); await p.click('#nameson');
    const s = await p.evaluate(() => ({ map: Groo.engine.saved.get('map'), style: Groo.engine.saved.get('mapstyle'), level: Groo.engine.saved.get('level'), mic: Groo.engine.saved.get('mic'), names: Family.namesOn() }));
    c.ok(JSON.stringify(s) === JSON.stringify({ map: 'off', style: 'simple', level: 'harder', mic: 'off', names: true }), `each setting is kept (${JSON.stringify(s)})`);
    // The travel journal needs a two-second hold.
    const hold = await p.locator('#jhold').boundingBox();
    await p.mouse.move(hold.x + 20, hold.y + 20); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up();
    c.ok((await p.textContent('#jstate')) === 'Off.', 'a short press does not turn the journal on');
    await p.mouse.down(); await p.waitForTimeout(2300); await p.mouse.up();
    c.ok((await p.textContent('#jstate')) === 'On.' && (await p.evaluate(() => Groo.engine.saved.get('journalOn'))) === 'on', 'a two-second hold does');
    await p.click('#gudone');
    c.ok(await p.isVisible('#play'), 'Done goes back to Home');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['garage (React): paint, shape, and a drawing kept only after a grown-up holds yes', async (b, U, c) => {
    const p = await open(b, U, '');
    await garage(p);
    await p.waitForSelector('#shapes button[data-id="suv"]', { timeout: 20000 });
    await p.click('#paints button[aria-label="Blue"]'); await p.click('#shapes button[data-id="suv"]');
    c.ok((await p.textContent('#rideName')) === 'Roamer · SUV' && (await p.textContent('#paintName')) === 'Blue', 'the chosen shape and paint show');
    c.ok(JSON.stringify(await p.evaluate(() => Cars.ride())) === JSON.stringify({ shape: 'suv', paint: '#1F5FD0' }), 'and are kept');
    await p.waitForFunction(() => document.querySelector('#sideCar').width > 0, null, { timeout: 10000 });
    await p.click('#shapes button[data-id="draw"]');
    c.ok(await p.isVisible('#pad') && !(await p.isVisible('#gate')), 'My drawing opens the pad');
    const box = await p.locator('#padCanvas').boundingBox();
    await p.mouse.move(box.x + 60, box.y + 60); await p.mouse.down(); await p.mouse.move(box.x + 300, box.y + 150, { steps: 8 }); await p.mouse.up();
    await p.click('#padDone');
    c.ok(await p.isVisible('#gate'), 'using the drawing asks a grown-up first');
    await p.click('#gateNo');
    c.ok(!(await p.isVisible('#gate')) && !(await p.evaluate(() => Cars.drawing())), 'not now: nothing is kept');
    await p.click('#padDone');
    const hold = await p.locator('#hold').boundingBox();
    await p.mouse.move(hold.x + 20, hold.y + 20); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up();
    c.ok(await p.isVisible('#gate') && !(await p.evaluate(() => Cars.drawing())), 'a short press is not a yes');
    await p.mouse.down(); await p.waitForTimeout(2400); await p.mouse.up();
    const r = await p.evaluate(() => ({ ride: Cars.ride().shape, kept: /^data:image\/png/.test(Cars.drawing() || '') }));
    c.ok(!(await p.isVisible('#gate')) && !(await p.isVisible('#pad')) && r.ride === 'draw' && r.kept, 'holding for two seconds keeps the drawing and uses it');
    c.ok((await p.textContent('#rideName')) === 'My drawing', 'the hero shows the drawing');
    await p.click('#startTrip');
    await p.waitForFunction(() => getComputedStyle(document.querySelector('#game')).display === 'block', null, { timeout: 10000 });
    c.ok(!(await p.isVisible('#garage')), 'Start the trip leaves the garage');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['real places: Juniper tells the fun fact straight away, once; a longer fact ends with "Want to hear more?"; and places heard join the Garage collection', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4'); await startTrip(p);
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 180000 });
    // What the family says is stubbed ("yes" or "no"); the clips Juniper plays are recorded instead of played.
    const run = (name, answer = 'yes') => p.evaluate(async ([n, a]) => {
      const said = [], oldClip = window.clip, oldHear = window.hear;
      window.clip = id => { said.push(id); return Promise.resolve(); };
      window.hear = async () => ({ kind: 'answer', verdict: a === 'yes' ? 'right' : 'wrong', score: 0, heard: a });
      try { await discover({ type: PL.types[0].id, name: n, lat: pos.la, lon: pos.lo }); } finally { window.clip = oldClip; window.hear = oldHear; }
      return said;
    }, [name, answer]);
    const first = await run('Lincoln Elementary');
    c.ok(first.some(x => /_fact$/.test(x)) && !first.includes('fact_more_ask') && !first.includes('fact_ask'), `passing a real place, Juniper tells the fact without asking first (${first})`);
    c.ok((await p.evaluate(() => Groo.engine.saved.get('places'))).some(x => x.name === 'Lincoln Elementary' && !('lat' in x)), 'the place joins the collection: a name and a kind, never where');
    const again = await run('Lincoln Elementary');
    c.ok(!again.some(x => /_fact$/.test(x)), `a place already heard is not told again (${again})`);
    const t = await p.evaluate(() => { const t = PL.types[0]; t.more = 'And here is the rest of it.'; return t.id; });   // a longer fact
    const long = await run('Prospect Park');
    c.ok(long.indexOf(`poi_${t}_fact`) < long.indexOf('fact_more_ask') && long.slice(-1)[0] === `poi_${t}_more`, `a longer fact ends with "Want to hear more?", and a yes tells the rest (${long})`);
    const no = await run('Central Park', 'no');
    c.ok(no.includes('fact_more_ask') && no.includes('fact_skip') && !no.includes(`poi_${t}_more`), `a "no" skips the rest (${no})`);
    await p.evaluate(() => { delete PL.types[0].more; });
    c.ok(!(await p.evaluate(() => JSON.stringify(Groo.engine.saved.get('places')).includes('Wishing'))) && !(await p.evaluate(() => 'nickOn' in window)), 'no made-up place names anywhere');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['the menu button opens the garage, only while parked; tapping the map never does; moving off closes it (RULES section 0)', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4&flags=economy,collection'); await startTrip(p);
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 180000 });
    const box = await p.locator('#menubtn').boundingBox();
    c.ok(box && box.width >= 60 && box.height >= 60 && box.y < 120, `parked: a 60 px menu button in the top corner (${box && [box.x, box.y, box.width, box.height]})`);
    // Beats keep coming while parked (every 15 to 25 s), and the menu hides during one: wait for a quiet moment to tap it.
    const free = () => p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
    // A beat can still start between the check and the tap (more often with every layer on), so try again until it opens.
    const menu = async () => { for (let i = 0; i < 30; i++) { await free(); try { await p.click('#menubtn', { timeout: 2000 }); if (await p.isVisible('#menu')) return; } catch (e) { /* a beat began */ } } };
    const pick = async sel => { for (let i = 0; i < 30; i++) { await menu(); try { await p.click(sel, { timeout: 2000 }); return; } catch (e) { /* a beat closed the menu */ } } };
    const tap = () => p.evaluate(() => document.getElementById('map').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await tap(); await p.waitForTimeout(1500);
    c.ok(!(await p.isVisible('#garage')) && (await p.evaluate(() => Groo.engine.session.panel())) === null, 'tapping the map does not open the garage');
    await menu();
    c.ok(await p.isVisible('#mgarage') && await p.isVisible('#mbook') && await p.isVisible('#mask'), 'the menu holds Garage, Collection and Ask Groo');
    await tap();
    c.ok(!(await p.isVisible('#menu')), 'tapping the map closes the menu');
    await pick('#mask');
    await p.waitForSelector('#game.askopen', { timeout: 20000 });
    c.ok((await p.evaluate(() => Groo.engine.session.panel())) === 'ask', 'Ask Groo opens from the menu');
    await p.click('#askclose');
    await pick('#mbook');
    c.ok((await p.evaluate(() => Groo.engine.session.panel())) === 'book', 'Collection opens from the menu');
    await p.click('#bookclose');
    await pick('#mgarage');
    await p.waitForSelector('#garage.ontrip #startTrip', { timeout: 20000 });
    c.ok((await p.textContent('#startTrip')) === 'Back to the map' && (await p.evaluate(() => Groo.engine.session.panel())) === 'garage', 'the garage opens over the map, with Back to the map');
    c.ok(await p.isVisible('#places'), 'it shows the places the family has learned about');
    await p.click('#shapes button[data-id="sedan"]');
    await p.click('#startTrip');
    c.ok(!(await p.isVisible('#garage')) && (await p.evaluate(() => Groo.engine.session.panel())) === null, 'Back to the map closes it');
    await pick('#mgarage'); await p.waitForSelector('#garage.ontrip #startTrip', { timeout: 20000 });
    await p.evaluate(() => { const s = pos, w = Groo.engine.world; for (let i = 1; i <= 3; i++) w.push({ lat: s.la + i * 0.0001, lon: s.lo, accuracy: 8, speed: 10, heading: 0, at: Groo.engine.clock.now() }); });
    await p.waitForTimeout(300);
    c.ok(!(await p.isVisible('#garage')) && (await p.evaluate(() => Groo.engine.session.panel())) === null, 'moving off closes the garage at once');
    c.ok(!(await p.isVisible('#menubtn')) && !(await p.isVisible('#menu')), 'moving: no menu button and no menu');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['welcome tiers: the full introduction once, then short greetings with a new tip; Grown-ups can replay it', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4&flags=welcomeTiers');
    // Juniper's lines are recorded instead of played, so each trip's greeting can be read back.
    const trip = async () => {
      await p.waitForSelector('#play', { timeout: 20000 });
      await p.evaluate(() => { window.__clips = []; const old = window.clip; window.clip = id => { window.__clips.push(id); return old(id); }; });
      await startTrip(p);
      await p.waitForFunction(() => window.__clips.length && !Groo.engine.session.busy(), null, { timeout: 180000 });
      return p.evaluate(() => window.__clips.filter(x => /^(w_|intro$)/.test(x)));
    };
    const first = await trip();
    c.ok(/^w_first/.test(first[0]) && /^w_howto/.test(first[1]) && !first.includes('intro'), `first trip: the full introduction and how to play (${first})`);
    const seen = await p.evaluate(() => Groo.engine.saved.get('seen'));
    const r0 = Object.values(seen.riders)[0] || {};
    c.ok(Object.keys(seen.riders).length === 1 && r0.trips === 1 && r0.intro > 0 && !JSON.stringify(seen).includes('Sam'), `what was heard is kept per rider, with no names (${JSON.stringify(seen.riders)})`);
    await p.reload();
    const second = await trip();
    c.ok(/^w_early/.test(second[0]) && second[1] === 'w_tip1' && !second.some(x => /^w_first|^w_howto/.test(x)), `second trip: short, with the first tip (${second})`);
    await p.reload(); await home(p);
    await p.click('#grownups'); await p.waitForSelector('#introreplay');
    await p.click('#introreplay'); await p.waitForFunction(() => /Next trip/.test(document.querySelector('#introreplay').textContent), null, { timeout: 10000 });
    await p.reload();
    const third = await trip();
    c.ok(/^w_first/.test(third[0]), `after "Replay the introduction", the full one again (${third})`);
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
    const q = await open(b, U, '?sim=park&speed=4&flags=-welcomeTiers');   // on for everyone now; off still works
    await q.waitForSelector('#play', { timeout: 20000 });
    await q.evaluate(() => { window.__clips = []; const old = window.clip; window.clip = id => { window.__clips.push(id); return old(id); }; });
    await startTrip(q);
    await q.waitForFunction(() => window.__clips.includes('intro'), null, { timeout: 60000 }).catch(() => {});
    c.ok(await q.evaluate(() => window.__clips.includes('intro') && !window.__clips.some(x => x.startsWith('w_'))), 'with the flag off, the old introduction plays as before');
    await q.close();
  }],

  ['Ask Groo while parked', async (b, U, c) => {
    const p = await open(b, U, '?sim=park&speed=4'); await startTrip(p);
    // Slow under load: Juniper's hello and the first treasure must finish before Ask Groo can open. (Its old timeouts
    // were the route simulator driving past the parking spot when the clock jumped; fixed in providers.ts.)
    await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 180000 });
    await p.click('#askbtn');
    c.ok(await p.isVisible('#ask'), 'the panel opens');
    const texts = {};
    for (const id of ['sky', 'bridge', 'water', 'far', 'joke']) { await p.click(`#askgrid button[data-id="${id}"]`); await p.waitForTimeout(600); texts[id] = await p.textContent('#askans'); }
    c.ok(Object.values(texts).every(t => t.length > 20), 'each button shows an answer');
    await p.evaluate(() => { nextAt = 0; lastT = 0; }); await p.waitForTimeout(2500);
    c.ok(!(await p.evaluate(() => Groo.engine.session.round())), 'no treasure starts while Ask Groo is open');
    await p.evaluate(() => { const s = pos, w = Groo.engine.world; for (let i = 1; i <= 3; i++) w.push({ lat: s.la + i * 0.0001, lon: s.lo, accuracy: 8, speed: 10, heading: 0, at: Groo.engine.clock.now() }); });
    await p.waitForTimeout(300);
    c.ok(!(await p.isVisible('#ask')) && !(await p.isVisible('#askbtn')), 'moving off closes Ask Groo and hides the button');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],

  ['discovery artwork: local pictures, Juniper fallback and saved places', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample');
    await home(p);
    const ids = await p.evaluate(async () => {
      await GrooEngine.loadTogether();
      const places = await (await fetch('places.json')).json();
      const kinds = [...new Set([...Object.keys(KINDS), ...places.types.map(t => t.id), 'landmark'])];
      for (const kind of kinds) {
        say('Spotted', kind);
        await document.querySelector('#status img').decode();
      }
      say('Watching for treasure');
      return kinds;
    });
    c.ok(ids.length >= 18, 'each I Spy and place type has artwork');
    c.ok(await p.locator('#status img').count() === 0, 'the next line restores Juniper');
    await p.route('**/assets/discoveries/bridge.svg', r => r.abort());
    await p.evaluate(() => say('Spotted a bridge!', 'bridge'));
    await p.waitForFunction(() => document.querySelector('#status img')?.complete);
    c.ok(await p.$eval('#status img', img => img.hidden && !img.naturalWidth), 'a failed image leaves the original fox intact');
    await p.evaluate(() => Groo.engine.saved.set('places', [{ key: 'park|Test Park', name: 'Test Park', type: 'park' }]));
    await p.click('#opengarage');
    const badge = p.locator('#places .placechip img');
    await badge.scrollIntoViewIfNeeded();
    await badge.evaluate(img => img.decode());
    c.ok((await badge.getAttribute('src')).endsWith('/park.svg'), 'saved park has matching art');
    await p.close();
  }],

  ['map switched off: nothing is fetched from the map server', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=10'); await startTrip(p, { mode: 'e', map: false });
    await p.waitForTimeout(8000);
    c.ok(![...p.hosts].some(h => /openfreemap/.test(h)), 'no requests to OpenFreeMap');
    c.ok((await p.textContent('#notetitle')) === 'The map is off', 'the note says the map is off');
    await p.close();
  }],

  ['phone layouts: nothing overlaps, buttons are big enough', async (b, U, c) => {
    for (const [name, width, height] of [['phone', 390, 844], ['phone sideways', 844, 390]]) {
      const p = await open(b, U, '?sim=park&speed=4', { viewport: { width, height } }); await startTrip(p);
      await p.waitForFunction(() => document.querySelector('#game.parked') && !Groo.engine.session.busy(), null, { timeout: 120000 });
      await p.waitForTimeout(600);
      const o = await p.evaluate(() => {
        const r = id => document.querySelector(id).getBoundingClientRect();
        const hit = (x, y) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
        const a = r('#lines'), k = r('#askbtn'), n = r('#next');
        return hit(a, k) || hit(k, n) || hit(a, n);
      });
      c.ok(!o, `${name}: nothing overlaps`);
      await p.click('#askbtn');
      const m = await p.evaluate(() => Math.min(...[...document.querySelectorAll('#askgrid button,#askclose')].map(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); })));
      c.ok(m >= 52, `${name}: Ask Groo buttons at least 52 px (${Math.round(m)})`);
      await p.close();
    }
  }],

  ['diagnostics page', async (b, U, c) => {
    const p = await open(b, U, 'diagnostics');
    await p.waitForFunction(() => window.GrooDiagnostics && window.GrooDiagnostics.done, null, { timeout: 30000 });
    const d = await p.evaluate(() => window.GrooDiagnostics.results);
    const names = d.map(r => r.name);
    for (const want of ['Browser', 'WebGL 1', 'WebGL 2', 'IndexedDB', 'Cache Storage', 'Audio', 'Online']) c.ok(names.includes(want), `reports ${want}`);
    c.ok(d.every(r => ['ok', 'warn', 'fail', 'info'].includes(r.state)), 'every check has a result');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['studio simulator: drives the real game, watches it, and puts this browser\'s game data back', async (b, U, c) => {
    const p = await open(b, U, 'admin?demo#/simulator');
    await p.waitForSelector('select[aria-label=Route]');
    // Game data a family already has on this browser must survive a simulated drive.
    await p.evaluate(() => { localStorage.setItem('tr_found', '["keep-me"]'); localStorage.removeItem('tr_asked'); });
    c.ok((await p.$$eval('select[aria-label=Route] option', o => o.map(x => x.value))).includes('long'), 'the half-hour route is offered');
    c.ok(/about 64 seconds/.test(await p.textContent('main')), 'a 30-minute drive takes about a minute at 30x');
    await p.selectOption('select[aria-label=Speed]', '60');
    await p.click('text=Load the game');
    const game = await (await p.waitForSelector('iframe.sim-frame')).contentFrame();
    await game.waitForSelector('#play', { timeout: 30000 });
    c.ok(new URL(game.url()).searchParams.get('sim') === 'long' && new URL(game.url()).searchParams.get('speed') === '60', 'the frame runs the real game on the chosen route and speed');
    await game.click('#play');   // a real tap inside the game, as a family would
    await p.waitForFunction(() => /Adventure started/.test(document.querySelector('.timeline')?.textContent || ''), null, { timeout: 30000 });
    c.ok(true, 'the timeline shows the engine\'s events');
    await p.waitForFunction(() => /Juniper: /.test(document.querySelector('.timeline')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
    c.ok(/Juniper: /.test(await p.textContent('.timeline')), 'Juniper\'s clips are listed');
    await p.waitForFunction(() => /[1-9][0-9.]* mi/.test(document.querySelector('.sim-summary')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
    c.ok(/[1-9][0-9.]* mi/.test(await p.textContent('.sim-summary')), 'distance builds up faster than real time: ' + (await p.textContent('.sim-summary')).slice(0, 80));
    const deliberate = e => /Permissions policy violation: (microphone|geolocation)/.test(e);   // the frame is denied both on purpose
    const online = p.errs.filter(e => !deliberate(e));
    c.ok(online.length === 0, 'no script errors while online ' + online.join(' | '));
    const crashes = []; p.on('pageerror', e => crashes.push(e.message));
    await p.check('input[aria-label=Offline]');
    await p.waitForFunction(() => /Network off/.test(document.querySelector('.timeline')?.textContent || ''));
    c.ok(true, 'the network can be switched off mid-drive');
    c.ok(await game.evaluate(() => !document.querySelector('script[src*="admin"]') && !performance.getEntriesByType('resource').some(r => /\/assets\/admin-/.test(r.name))), 'the game frame loads nothing from the Studio bundle');
    c.ok(await game.evaluate(() => localStorage.getItem('tr_asked') !== null || localStorage.getItem('tr_found') !== null), 'the game saved progress while it ran');
    await p.click('text=Stop and put my data back');
    c.ok(await p.evaluate(() => localStorage.getItem('tr_found') === '["keep-me"]' && localStorage.getItem('tr_asked') === null && !localStorage.getItem('groo-studio-sim-backup')), 'stopping puts this browser\'s game data back exactly');
    c.ok(!(await p.$('iframe.sim-frame')), 'the game frame is gone');
    c.ok(p.errs.some(deliberate), 'the simulated game is refused the microphone');
    // Offline, the map logs the tiles it couldn't load; that is expected. Nothing may crash.
    c.ok(crashes.length === 0, 'nothing crashes offline or on stopping ' + crashes.join(' | '));
    await p.close();
  }],

  ['admin dashboard: sign-in gate, demo editing, review rules, permissions', async (b, U, c) => {
    // This build has no backend configured, so /admin says so and offers the demo.
    let p = await open(b, U, 'admin');
    await p.waitForSelector('.gate h1');
    c.ok((await p.textContent('.gate h1')) === 'Not connected', 'without a backend, /admin says it is not connected');
    await p.close();

    p = await open(b, U, 'admin?demo#/questions');
    await p.waitForSelector('#libgrid tbody tr');
    c.ok((await p.textContent('.env')) === 'Demo' && await p.isVisible('.demo-note'), 'demo is labelled as demo');
    c.ok((await p.$$('#libgrid tbody tr')).length >= 194, 'questions come from the game content');
    c.ok(p.url().includes('#/questions') && (await p.textContent('.top h1')) === 'Library', 'an old #/questions address opens the Library');
    c.ok((await p.title()) === 'Groo Studio' && (await p.textContent('.brand-sub')) === 'STUDIO', 'it is called Groo Studio');
    const order = await p.$$eval('.side-nav a', as => as.map(a => a.lastChild.textContent.trim()));
    c.ok(order.join(',') === 'Overview,Library,World,Collections,Landmarks,Voice,Garage,Expeditions,Mini-games,Economy,Simulator,Finances,Families,Publishing,Settings', 'sections in the owner\'s order: ' + order.join(', '));
    c.ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(243, 244, 247)', 'light by default (the page colour #F3F4F7)');
    c.ok(await p.evaluate(async () => { await document.fonts.ready; const f = [...document.fonts].filter(x => x.status === 'loaded').map(x => x.family.replace(/"/g, '')); return f.some(x => /Fredoka/.test(x)) && f.some(x => /Figtree/.test(x)); }), 'Fredoka and Figtree are bundled and used');
    c.ok(![...p.hosts].some(h => /fonts\.(googleapis|gstatic)/.test(h)), 'no font service is contacted');
    await p.click('.side-foot button.theme');
    c.ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'dark mode is a choice');
    await p.reload(); await p.waitForSelector('#libgrid tbody tr');
    c.ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'and it is remembered');
    await p.click('.side-foot button.theme');
    await p.fill('#libsearch', 'cow');
    await p.waitForTimeout(200);
    c.ok((await p.textContent('#libgrid tbody')).toLowerCase().includes('cow') && (await p.$$('#libgrid tbody tr')).length < 20, 'search filters the list');

    // A new AI-written question can't be published without an AI review; with one it can.
    await p.click('#newitem');
    await p.keyboard.type('Which bird can sleep while it flies?'); await p.keyboard.press('Tab');
    await p.waitForSelector('text=Saved as a draft');
    await p.keyboard.type('A swift'); await p.keyboard.press('Enter');
    await p.fill('#libsearch', 'sleep while it flies');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    await p.click('#libgrid tbody tr button.more');
    await p.selectOption('#f-origin', 'ai');
    await p.selectOption('#f-status', 'published');
    await p.click('.modal footer button.primary');
    await p.waitForSelector('.toast.bad');
    c.ok(/review rules/.test(await p.textContent('.toast.bad')), 'publishing unreviewed AI content is refused');
    c.ok(await p.isVisible('.modal'), 'the editor stays open after a refusal');
    await p.fill('#f-reviewed', 'ai 2026-12-08');
    await p.click('.modal footer button.primary');
    await p.waitForSelector('.modal', { state: 'detached' });
    await p.waitForSelector('#libgrid tbody tr .st-published');
    c.ok(true, 'with an AI review it is published');
    c.ok(/nothing for Juniper to say/.test(await p.textContent('#libgrid tbody tr .flag')), 'the grid flags it: Juniper has nothing to say after it');
    await p.click('#libgrid tbody tr button.more');
    const ready = await p.textContent('.modal .readiness');
    c.ok(/nothing for Juniper to say/.test(ready) && /not recorded yet/.test(ready), 'the editor lists what is missing, including the recording');
    await p.click('.modal footer button');
    await p.fill('#libsearch', 'cow make');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    await p.click('#libgrid tbody tr button.more');
    c.ok(/^Readiness\s*Missing\s*no category$/.test((await p.textContent('.modal .readiness')).trim()), 'a recorded question from the game is only missing its category: ' + (await p.textContent('.modal .readiness')));
    await p.click('.modal footer button');

    // Configuration: range checked, note required, history kept, rollback works; locked keys can't change.
    await p.goto(U + 'admin?demo#/settings/config');
    // Each setting is a card with its own value box, note and Save; saving asks to confirm first.
    const cap = '#cfg-economy-daily-earn-cap';
    await p.waitForSelector(cap);
    await p.fill(`${cap} input[aria-label="New value for economy.daily_earn_cap"]`, '999999');
    await p.fill(`${cap} input[aria-label="Note for economy.daily_earn_cap"]`, 'testing the range');
    await p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
    await p.click(`${cap} button:has-text("Save")`);
    await p.waitForSelector('.toast.bad');
    c.ok(/from 0 to 5000/.test(await p.textContent('.toast.bad')) && !(await p.$('.modal')), 'out-of-range value is refused before any confirmation');
    await p.fill(`${cap} input[aria-label="New value for economy.daily_earn_cap"]`, '250');
    await p.click(`${cap} button:has-text("Save")`);
    await p.waitForSelector('.modal');
    c.ok(/to 250/.test(await p.textContent('.modal')), 'the confirmation says what the value changes to: ' + await p.textContent('.modal'));
    await p.click('.modal footer button.primary');
    await p.waitForSelector('.modal', { state: 'detached' });
    await p.waitForFunction(s => /Changed \(version 1\)/.test(document.querySelector(s)?.textContent ?? '') && /Now: 250/.test(document.querySelector(s)?.textContent ?? ''), cap);
    c.ok(true, 'a valid value is saved as version 1');
    const locked = '#cfg-privacy-child-cloud-sync';
    c.ok(/Locked/.test(await p.textContent(locked)) && !(await p.$(`${locked} input`)), 'the D2 switch is locked in the dashboard');
    const wide = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    c.ok(wide, 'the settings fit the screen without sideways scrolling');
    // A voice or model change is a full re-record: the confirmation says so, with the total, before anything changes.
    const vid = '#cfg-narration-voice-juniper';
    await p.fill(`${vid} input[aria-label="New value for narration.voice_juniper"]`, 'OtherVoice12345');
    await p.fill(`${vid} input[aria-label="Note for narration.voice_juniper"]`, 'trying another voice');
    await p.click(`${vid} button:has-text("Save")`);
    await p.waitForSelector('.modal');
    const rr = await p.textContent('.modal');
    c.ok(/full re-record: [\d,]+ lines, [\d,]+ characters, up to [\d,]+ credits \(\$[\d.]+\)/.test(rr) && /Nothing is recorded until you start it/.test(rr), 'changing the voice warns of the full re-record and its cost: ' + rr.slice(0, 200));
    await p.click('.modal footer button:has-text("Cancel")');
    // A model change re-records only its group: the recorded model, only the final lines; drafts keep theirs.
    const mid = '#cfg-narration-model-recorded';
    await p.fill(`${mid} input[aria-label="New value for narration.model_recorded"]`, 'eleven_v4');
    await p.fill(`${mid} input[aria-label="Note for narration.model_recorded"]`, 'upgrade the final lines');
    await p.click(`${mid} button:has-text("Save")`);
    await p.waitForSelector('.modal');
    const mr = await p.textContent('.modal');
    c.ok(/re-records the final lines only: [\d,]+ lines/.test(mr) && /draft lines keep their recordings/.test(mr), 'changing the recorded model re-records only the final lines: ' + mr.slice(0, 200));
    await p.click('.modal footer button:has-text("Cancel")');

    // Voice: what waits to record, with its count and cost; over 20,000 characters needs an explicit OK; nothing records on its own.
    await p.goto(U + 'admin?demo#/voice');
    await p.waitForSelector('text=Waiting to record');
    const wait = await p.textContent('main');
    c.ok(/Over 20,000 characters/.test(wait), 'the whole library is over 20,000 characters, and the page says it needs an OK');
    c.ok(/Credits left\s*30,000/.test(await p.textContent('#credits')) && /Kept for live answers\s*3,000/.test(await p.textContent('#credits')), 'the credits left and the reserve are shown: ' + await p.textContent('#credits'));
    const upg = await p.textContent('#upgrade');
    c.ok(/Final lines\s*[\d,]+/.test(upg) && /Credits\s*[\d,]+/.test(upg) && /draft lines keep their eleven_v4_turbo recordings/.test(upg), 'the Voice page shows what upgrading only the final lines to Eleven v4 would cost in credits: ' + upg.slice(0, 220));
    const mp = await p.textContent('#monthplan');
    c.ok(/This month: [\d,]+ lines, [\d,]+ credits \(\$[\d.]+\)\. Waiting for next month: [\d,]+ lines/.test(mp), 'this month\'s plan fits the credits and lists what waits, in credits and dollars: ' + mp);
    const steps = await p.$$eval('.card table tbody tr', rs => rs.map(r => r.cells[0]?.textContent ?? ''));
    c.ok(/^1\. Final lines/.test(steps[0]) && /^2\. Drafts/.test(steps[1]), 'final lines first, then the step 2 drafts: ' + steps.slice(0, 4).join(' | '));
    await p.click('#record-go');
    await p.waitForSelector('.modal');
    c.ok(/OK this batch\?/.test(await p.textContent('.modal')) && /characters: [\d,]+ credits \(\$[\d.]+\)/.test(await p.textContent('.modal')) && /Only 27,000 credits are free to record/.test(await p.textContent('.modal')), 'a big batch asks for an OK with the count and cost: ' + (await p.textContent('.modal')).slice(0, 160));
    await p.click('.modal footer button:has-text("Cancel")');
    c.ok(!/Done\./.test(await p.textContent('main')), 'cancelling records nothing');
    await p.selectOption('select[aria-label="Which lines"]', 'final');
    await p.click('#record-go');
    await p.waitForSelector('.modal');
    await p.click('.modal footer button.primary');
    await p.waitForFunction(() => /Done\./.test(document.querySelector('.progress')?.textContent ?? ''), null, { timeout: 60000 });
    c.ok(/[\d,]+ credits used/.test(await p.textContent('.progress')), 'recording runs in chunks and counts the credits it used: ' + await p.textContent('.progress'));
    await p.click('.progress button:has-text("Refresh")');
    await p.waitForSelector('text=Recorded this month');
    await p.waitForFunction(() => !/^\s*0\s*$/.test(document.querySelector('.stats .stat .stat-value')?.textContent ?? '0'));
    const month = await p.textContent('main');
    c.ok(/New lines/.test(month) && /Final upgrades/.test(month) && /Edited lines/.test(month), 'the month is split into new, edited and final upgrades');
    // Still unrecorded: counted from the recordings; the demo just recorded the final lines.
    const un = await p.textContent('#unrecorded');
    const left = +(/Unrecorded lines\s*([\d,]+)/.exec(un) || [])[1]?.replace(/,/g, ''), all = +(/of ([\d,]+)/.exec(un) || [])[1]?.replace(/,/g, '');
    c.ok(left > 0 && all > left, 'the Voice page lists how many lines are still unrecorded: ' + un.slice(0, 120));
    // Listen through: 20 random recorded lines in a row, made even and crossfaded as in the game.
    await p.click('#listen-through');
    await p.waitForFunction(() => /^\d+ of 20:/.test(document.querySelector('#listen-now')?.textContent ?? '') || /Played/.test(document.querySelector('#listen-now')?.textContent ?? ''), null, { timeout: 15000 });
    c.ok(/of 20:|Played/.test(await p.textContent('#listen-now')), 'Listen through plays recorded lines one after another: ' + await p.textContent('#listen-now'));
    await p.waitForFunction(() => /Played 20 lines/.test(document.querySelector('#listen-now')?.textContent ?? ''), null, { timeout: 60000 });
    c.ok(true, 'it played all 20, one after another');
    await p.selectOption('select[aria-label="Which lines"]', 'final');
    c.ok(await p.$eval('#record-go', b => b.disabled), 'recorded final lines are not waiting any more');
    await p.fill('#voicesearch', 'praise1');
    await p.waitForFunction(() => /Final/.test(document.querySelector('#voicesearch')?.parentElement?.textContent ?? ''));
    c.ok(/praise1[\s\S]*Final/.test(await p.textContent('main')), 'praise starts final (owner\'s list)');
    await p.goto(U + 'admin?demo#/settings/audit');
    await p.waitForSelector('tbody tr');
    const log = await p.textContent('tbody');
    c.ok(log.includes('config.set'), 'configuration changes appear in the audit log');

    // Publishing: a preview with warnings, a publish, and going back to an earlier version.
    await p.goto(U + 'admin?demo#/publishing');
    await p.waitForSelector('text=Ready to publish');
    let pub = await p.textContent('main');
    c.ok(/Would publish 195 questions/.test(pub), 'the preview counts what would be published');
    c.ok(/q-bird-sleep-/.test(pub) && /nothing for Juniper to say/.test(pub), 'the preview warns about a question Juniper has nothing to say after');
    c.ok(/content files/.test(pub), 'it says this deployment carries the content files');
    const qrow = await p.$$eval('.card tbody tr', rows => rows.map(r => [...r.cells].map(td => td.textContent.trim())).find(c => c[0] === 'Questions'));
    c.ok(qrow && qrow[3] === '1' && Number(qrow[1]) + Number(qrow[2]) === 194, 'Publishing shows readiness: one question blocked, the rest ready or unfinished: ' + qrow);
    await p.fill('input[aria-label="What changed"]', 'first publish');
    await p.click('text=Publish now');
    await p.waitForSelector('text=Nothing has changed since the live version');
    c.ok((await p.textContent('.pub-history tbody')).includes('195 questions'), 'publishing counts the published questions');
    c.ok(/not in this deployment yet/.test(await p.textContent('main')), 'it says the new version needs a deploy to reach the car');
    await p.goto(U + 'admin?demo#/library/questions');
    await p.waitForSelector('#libgrid tbody tr');
    await p.fill('#libsearch', 'sleep while it flies');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    await p.check('#libgrid tbody td.sel input');
    await p.click('.bulk button:has-text("Archive")');
    await p.click('.modal footer button.danger');
    await p.waitForSelector('.modal', { state: 'detached' });
    await p.waitForSelector('#libgrid .st-archived');
    await p.goto(U + 'admin?demo#/publishing');
    await p.waitForSelector('text=Ready to publish');
    c.ok(/0 added, 0 changed, 1 removed/.test(await p.textContent('main')), 'the preview shows the archived question as removed');
    await p.click('text=Publish now');
    await p.waitForFunction(() => document.querySelectorAll('.pub-history tbody tr').length === 2);
    await p.click('text=Go back to this');
    await p.click('.modal footer button.primary');
    await p.waitForFunction(() => document.querySelectorAll('.pub-history tbody tr').length === 3);
    pub = await p.textContent('.pub-history tbody');
    c.ok(/back to demo-1/.test(pub) && /195 questions/.test(pub), 'going back publishes the earlier version again as a new one');
    c.ok(/1 removed/.test(await p.textContent('main')), 'after going back, the preview still shows the later edit waiting');

    // World: places by age band, with the places the map can't detect called out.
    await p.goto(U + 'admin?demo#/world');
    await p.waitForSelector('tbody tr');
    const world = await p.textContent('main');
    c.ok(/bridge/.test(world) && /coast/.test(world) && /Treasure by the river/.test(world) && !/Wishing Bridge/.test(world), 'the world page lists the kinds of real place the map recognises, with no made-up names');
    c.ok(/can't find/.test(world) && /mountain/.test(world), 'it names places questions mention that the map cannot find');
    await p.goto(U + 'admin?demo#/library/coverage');
    await p.waitForSelector('text=Questions by place and difficulty');
    const cov = await p.textContent('main');
    c.ok(/Anywhere/.test(cov) && /no way to detect mountain yet/.test(cov), 'coverage counts places by difficulty and flags undetectable places');
    c.ok((await p.$$eval('.card thead th', ths => ths.map(t => t.textContent))).join('|') === 'Place|Easy|Medium|Hard', 'the columns are easy, medium and hard');
    const coast = await p.$$eval('tbody tr', rows => rows.map(r => [...r.cells].map(td => td.textContent.trim())).find(c => c[0].startsWith('coast')));
    c.ok(coast && /^2/.test(coast[1]) && /^3/.test(coast[2]) && /^0/.test(coast[3]), 'coast has 2 easy, 3 medium and no hard questions: ' + coast);

    // Draft requests: ask from a gap, write a draft from the request, close it.
    c.ok(!(await p.$('button[aria-label="Ask for medium drafts: farm"]')), 'no Ask button where there are enough questions');
    await p.click('button[aria-label="Ask for easy drafts: coast"]');
    await p.waitForSelector('.modal >> text=Ask for drafts');
    c.ok(await p.inputValue('.modal select[name=place]') === 'coast' && await p.inputValue('.modal select[name=difficulty]') === 'easy' && await p.inputValue('#r-wanted') === '1',
      'the request starts with the gap filled in, asking for enough to reach three');
    await p.fill('#r-wanted', '2');
    await p.fill('#r-note', 'Tide pools and shells');
    await p.click('.modal footer button.primary');
    await p.waitForSelector('text=2 asked');
    c.ok(!(await p.$('button[aria-label="Ask for easy drafts: coast"]')), 'the gap now shows what was asked for instead of an Ask button');

    await p.goto(U + 'admin?demo#/library/coverage/category');
    await p.waitForSelector('text=Questions by category and difficulty');
    const bycat = await p.textContent('main');
    c.ok(/No category/.test(bycat) && /animals/.test(bycat) && /dinosaurs/.test(bycat), 'coverage by category lists the categories and the questions without one');
    await p.goto(U + 'admin?demo#/library/coverage/encounter');
    await p.waitForSelector('text=Encounters by type and difficulty');
    const enc = await p.$$eval('tbody tr', rows => rows.map(r => r.cells[0].textContent));
    c.ok(enc.some(t => t.startsWith('trivia')) && enc.some(t => t.startsWith('place_fact')) && enc.some(t => /^sound.*planned/.test(t)) && enc.some(t => /^riddle/.test(t) && !/planned/.test(t)) && !enc.some(t => /^(line|callsign)/.test(t)),
      'coverage by encounter type lists what the build carries, marks planned types, and leaves out Juniper\'s own lines');

    await p.goto(U + 'admin?demo#/library/requests');
    await p.waitForSelector('text=Open requests');
    let reqs = await p.textContent('main');
    c.ok(/Easy questions at a coast/.test(reqs) && /Tide pools and shells/.test(reqs) && /0 of 2/.test(reqs) && /No AI provider is connected/.test(reqs),
      'the request is listed with nothing drafted yet, and the page says nothing is drafted automatically');
    await p.click('text=Write one');
    await p.waitForSelector('.modal >> text=New question');
    c.ok(await p.inputValue('.modal [name=level]') === 'easy' && await p.inputValue('.modal [name=place_kinds]') === 'coast' && await p.inputValue('.modal [name=status]') === 'draft',
      'writing from a request starts a draft with the level and place filled in');
    await p.fill('.modal [name=id]', 't-coast-shells');
    await p.fill('.modal [name=prompt]', 'What lives inside a seashell at the beach?');
    await p.fill('.modal [name=answer]', 'A snail');
    await p.fill('.modal [name=explanation]', 'Great thinking! Sea snails build their shells as they grow.');
    await p.click('.modal footer button.primary');
    await p.waitForSelector('text=1 of 2');
    c.ok(true, 'the request counts the new draft');
    await p.waitForSelector('.modal', { state: 'detached' });
    await p.click('.row-actions button:has-text("Close")');
    await p.waitForSelector('.modal >> text=Close this request?');
    await p.click('.modal footer button.primary');
    await p.waitForSelector('text=Closed lately');
    reqs = await p.textContent('main');
    c.ok(/No open requests/.test(reqs), 'closing moves the request to Closed lately');
    await p.goto(U + 'admin?demo#/library/questions');
    await p.waitForSelector('#libgrid tbody tr');
    await p.fill('#libsearch', 'seashell at the beach');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    c.ok(/Draft/.test(await p.textContent('#libgrid tbody')) && !/Live/.test(await p.textContent('#libgrid tbody')), 'the draft stays a draft: a request publishes nothing');

    // Economy: the simulator does the sum with the daily cap.
    await p.goto(U + 'admin?demo#/economy');
    await p.waitForSelector('text=How long rides take to earn');
    c.ok(/90 gems a week/.test(await p.textContent('main')), 'three drives of three 10-gem discoveries make 90 gems a week');
    await p.fill('input[aria-label="Daily cap"]', '20');
    c.ok(/60 gems a week/.test(await p.textContent('main')) && /daily cap is holding/.test(await p.textContent('main')), 'the daily cap limits a week');
    c.ok(![...p.hosts].some(h => /supabase/.test(h)), 'the demo contacts no backend');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();

    // An analyst sees the overview and read-only content, not support, staff or editing.
    p = await open(b, U, 'admin?demo=analytics.read,content.read,config.read#/knowledge');
    await p.waitForSelector('#libgrid tbody tr');
    const nav = await p.textContent('.side-nav');
    c.ok(nav.includes('Overview') && nav.includes('Library') && !nav.includes('Families'), 'the sidebar shows only permitted sections (the old Knowledge address opens the Library)');
    c.ok(!(await p.$('#newitem')) && !(await p.$('#pastemany')) && !(await p.$('#libgrid .cell.editable')) && !(await p.$('#libgrid td.sel input')), 'no editing without content.edit');
    await p.goto(U + 'admin?demo=analytics.read,content.read,config.read#/library/coverage');
    await p.waitForSelector('text=Questions by place and difficulty');
    c.ok(!(await p.$('button.ask')), 'no Ask buttons without content.edit');
    await p.goto(U + 'admin?demo=analytics.read,content.read,config.read#/library/requests');
    await p.waitForSelector('text=Open requests');
    c.ok(!(await p.$('text=New request')), 'no new requests without content.edit');
    await p.goto(U + 'admin?demo=analytics.read,content.read,config.read#/settings/staff');
    await p.waitForSelector('.tabs');
    c.ok(!(await p.textContent('.tabs')).includes('Staff'), 'no staff tab without admin.roles.read');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['studio library: every content type in one grid, edited like a spreadsheet, with bulk changes and paste many', async (b, U, c) => {
    let p = await open(b, U, 'admin?demo#/library/questions');
    await p.waitForSelector('#libgrid tbody tr');
    const counts = await p.$$eval('.type-switch a', as => as.map(a => a.textContent.replace(/\s+/g, ' ').trim()));
    c.ok(['Questions 194', 'Gags 30', 'Dares 30', 'Silly voices 15', 'Would you rather 25', 'Shout moments 12'].every(t => counts.includes(t))
      && counts.some(t => /^Facts \d+/.test(t)) && counts.some(t => /^Juniper lines \d+/.test(t)), 'the type switcher lists every type with its count: ' + counts.join(', '));
    c.ok(/Showing 194 of 194/.test(await p.textContent('#libfoot')), 'every question is shown');
    c.ok((await p.$$eval('#libgrid thead th', ths => ths.map(t => t.textContent.trim()))).slice(1, 6).join('|') === 'Question|Answer|Also accepted|Heard right|Status', 'the question columns');

    // Grid editing: type into a cell, Tab saves and moves right, Enter saves and moves down, Escape cancels.
    await p.fill('#libsearch', 'cow make');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    await p.click('#libgrid tbody tr .cell[data-col="1"]');
    await p.keyboard.press('Control+a'); await p.keyboard.type('Moo'); await p.keyboard.press('Tab');
    await p.waitForFunction(() => document.activeElement?.dataset?.col === '2');
    c.ok((await p.textContent('#libgrid tbody tr .cell[data-col="1"]')).trim() === 'Moo', 'Tab saves the answer and moves to Also accepted');
    await p.keyboard.type('moo moo, mooo'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr .tag').length === 2);
    c.ok(true, 'typing on a cell edits it; the list is split at commas into accepted answers');
    await p.focus('#libgrid tbody tr .cell[data-col="1"]');
    await p.keyboard.press('Enter'); await p.keyboard.press('Control+a'); await p.keyboard.type('Woof'); await p.keyboard.press('Escape');
    c.ok((await p.textContent('#libgrid tbody tr .cell[data-col="1"]')).trim() === 'Moo', 'Escape cancels');
    // Level, under the question.
    await p.click('#libgrid tbody tr .under .cell:has(.lvl)');
    await p.selectOption('#libgrid tbody tr .under select', 'hard');
    await p.waitForSelector('#libgrid tbody tr .lvl-hard');
    c.ok(true, 'the level under the question is a select that saves at once');

    // Filters, search across all text, sorting.
    await p.fill('#libsearch', 'mooo');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    c.ok(true, 'search reaches the accepted answers too');
    await p.fill('#libsearch', '');
    await p.selectOption('select[aria-label=Level]', 'hard');
    const hard = await p.$$eval('#libgrid tbody tr', rs => rs.length);
    c.ok(hard > 0 && hard < 194 && (await p.$$('#libgrid tbody .lvl-easy')).length === 0, 'the level filter shows only hard questions');
    await p.selectOption('select[aria-label=Level]', '');
    await p.selectOption('select[aria-label=Place]', 'coast');
    c.ok((await p.$$eval('#libgrid tbody tr', rs => rs.length)) === 5, 'the place filter: five coast questions');
    await p.selectOption('select[aria-label=Place]', '');
    await p.click('#libgrid thead button.sort:has-text("Answer")');
    const answers = await p.$$eval('#libgrid tbody tr .cell[data-col="1"]', cs => cs.slice(0, 5).map(x => x.textContent.trim().toLowerCase()));
    c.ok(answers.join() === [...answers].sort().join(), 'sorting by a column: ' + answers.join(', '));

    // New question: duplicate warning while typing; saved as a draft once it has words.
    await p.click('#newitem');
    await p.keyboard.type('What sound does a cow make');
    await p.waitForSelector('.dupe:has-text("Close to an existing one")');
    c.ok(true, 'typing a question close to an existing one warns about it');
    await p.keyboard.press('Control+a'); await p.keyboard.type('How many legs does a ladybug have?'); await p.keyboard.press('Tab');
    await p.waitForSelector('text=Saved as a draft');
    await p.keyboard.type('Six'); await p.keyboard.press('Tab');
    await p.keyboard.type('6, sicks'); await p.keyboard.press('Enter');
    await p.fill('#libsearch', 'ladybug');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    const bug = await p.textContent('#libgrid tbody tr');
    c.ok(/Six/.test(bug) && /Draft/.test(bug) && /sicks/.test(bug), 'the new question is a draft with its answer and accepted answers: ' + bug.replace(/\s+/g, ' '));

    // Bulk: select, change level, duplicate, archive.
    await p.fill('#libsearch', 'legs');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length >= 2);
    const n = await p.$$eval('#libgrid tbody tr', rs => rs.length);
    await p.check('#libgrid thead th.sel input');
    c.ok(new RegExp(`${n} selected`).test(await p.textContent('.bulk')), 'select all shows the bulk bar');
    await p.click('.bulk button:has-text("Change level")');
    await p.selectOption('#bulkpick', 'easy');
    await p.click('.modal footer button.primary');
    await p.waitForFunction(k => document.querySelectorAll('#libgrid tbody .lvl-easy').length === k, n);
    c.ok(true, 'change level applies to every selected question');
    await p.click('.bulk button:has-text("Duplicate")');
    await p.waitForFunction(k => document.querySelectorAll('#libgrid tbody tr').length === 2 * k, n);
    c.ok((await p.$$('#libgrid tbody tr:has-text("(copy)") .st-draft')).length === n, 'duplicate makes draft copies');
    // Juniper's recordings: Mark final on the selection, with the number of recorded lines it changes.
    await p.check('#libgrid thead th.sel input');
    await p.click('.bulk button:has-text("Mark final")');
    await p.waitForSelector('.modal');
    c.ok(/\d+ recorded lines of \d+ selected will use the best model/.test(await p.textContent('.modal')), 'Mark final says how many recorded lines it changes: ' + await p.textContent('.modal .modal-body'));
    await p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
    await p.click('.modal footer button.primary');
    await p.waitForSelector('.toast');
    c.ok(/Marked final/.test(await p.textContent('.toast')), 'and marks them final');

    // Paste many: preview with problems marked, good rows imported as drafts.
    await p.fill('#libsearch', '');
    await p.click('#pastemany');
    await p.fill('#pastebox', 'Question | Answer | Level\nWhat colour is a ripe banana? | Yellow | easy\nWhat sound does a cow make? | Moo | easy\nHow many sides has a hexagon? | Six | tricky\nWhat do caterpillars become? | Butterflies | medium');
    await p.dispatchEvent('#pastebox', 'input');
    const prev = await p.textContent('.paste-preview');
    c.ok(/2 ready to import as drafts, 2 with problems/.test(prev) && /too close to/.test(prev) && /isn't easy, medium or hard/.test(prev), 'the preview marks a duplicate and a bad level: ' + prev);
    await p.click('.modal footer button.primary');
    await p.waitForSelector('text=Imported as drafts: 2');
    await p.fill('#libsearch', 'ripe banana');
    await p.waitForFunction(() => document.querySelectorAll('#libgrid tbody tr').length === 1);
    c.ok(/Draft/.test(await p.textContent('#libgrid tbody tr')), 'pasted rows arrive as drafts');

    // Other types: a gag is saved once it has a card and Juniper's line; Juniper's lines can be edited, not made.
    await p.goto(U + 'admin?demo#/library/gag');
    await p.waitForSelector('#libgrid tbody tr');
    c.ok((await p.$$eval('#libgrid thead th', ths => ths.map(t => t.textContent.trim()))).slice(1, 5).join('|') === 'Card|Juniper says|Sound|Status', 'gag columns');
    await p.click('#newitem');
    await p.keyboard.type('Honk honk! Who ordered geese?'); await p.keyboard.press('Tab');
    await p.waitForSelector('text=Not saved yet');
    await p.keyboard.type('That was a goose horn. Honk if you love snacks!'); await p.keyboard.press('Enter');
    await p.waitForSelector('text=Saved as a draft');
    c.ok(!(await p.$('text=Not saved yet')), 'a new gag is kept until it has its line, then saved as a draft');
    await p.goto(U + 'admin?demo#/library/line');
    await p.waitForSelector('#libgrid tbody tr');
    c.ok(!(await p.$('#newitem')) && !(await p.$('#pastemany')), 'Juniper\'s lines can be edited but not made here (the game names them)');
    await p.check('#libgrid tbody tr td.sel input');
    await p.click('.bulk button:has-text("Archive")');
    await p.waitForSelector('.toast.bad');
    c.ok(/can't be archived/.test(await p.textContent('.toast.bad')), 'Juniper\'s lines can\'t be archived');

    // Coverage and Requests are tabs inside the Library; the old Knowledge address still works.
    await p.goto(U + 'admin?demo#/knowledge/coverage');
    await p.waitForSelector('text=Questions by place and difficulty');
    c.ok(/Library/.test(await p.textContent('h1')), 'the old address opens Library, Coverage');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();

    // A phone: the Library still works at 390 px (the grid scrolls sideways inside its box).
    p = await open(b, U, 'admin?demo#/library/questions', { viewport: { width: 390, height: 844 } });
    await p.waitForSelector('#libgrid tbody tr');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    c.ok(over <= 1, 'nothing pushes the page wider than a phone: ' + over);
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['collection studio: the game cards drawn as the game draws them, a live preview, no JSON', async (b, U, c) => {
    const p = await open(b, U, 'admin?demo#/collections');
    await p.waitForSelector('.cardgrid .cardx');
    const n = await p.$$eval('.cardgrid .cardx.got', x => x.length);
    c.ok(n >= 25, 'the card grid shows the game cards: ' + n);
    await p.click('.cardgrid button >> nth=0');
    await p.waitForSelector('.cardprev');
    c.ok(await p.$$eval('.modal textarea, .modal input', xs => !xs.some(x => /^\s*[\[{]/.test(x.value))), 'nothing in the editor is JSON');
    await p.fill('[name="name"]', 'Bright robin');
    await p.fill('[name="hint"]', 'Lives in gardens');
    await p.waitForTimeout(150);
    const prev = await p.$$eval('.cardprev .cardx', xs => xs.map(x => x.textContent));
    c.ok(prev[0].includes('Bright robin') && prev[1].includes('Lives in gardens'), 'the preview redraws as you type: ' + prev.join(' / '));
    c.ok(await p.$eval('.cardprev .cardx:not(.got)', e => getComputedStyle(e).filter.includes('grayscale')), 'a card not found yet is grey, as in the game');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  // The marketing page at /home (it will become the landing page). Its cards and rides come from the game's content.
  ['home page: the cards and rides come from content, nothing is missing, phone layout fits', async (b, U, c) => {
    const p = await open(b, new URL('home.html', U).href);
    await p.waitForSelector('#cards .card', { timeout: 20000 });
    await p.waitForSelector('#rides .ride', { timeout: 20000 });
    const got = await p.evaluate(() => fetch('content/bundle.json').then(r => r.json()).then(bd => ({
      names: bd.items.filter(i => i.type === 'collectible').map(i => i.text),
      shown: [...document.querySelectorAll('#cards h3')].map(h => h.textContent) })));
    c.ok(got.shown.length === 5 && got.shown.every(n => got.names.includes(n)), 'five cards, each a real collectible: ' + got.shown.join(', '));
    const rides = await p.evaluate(() => fetch('rides.json').then(r => r.json()).then(d => d.rides.filter(r => r.status === 'ready' && r.price).length));
    c.ok(await p.$$eval('#rides .ride', e => e.length) === rides + 1, 'the starter ride and every ride with a price');
    c.ok(await p.$$eval('img', im => im.every(i => i.complete && i.naturalWidth > 0)), 'every picture loaded');
    c.ok(p.miss.length === 0, 'nothing missing ' + p.miss.join(' | '));
    c.ok(await p.$$eval('a.btn.primary', a => a.some(x => x.getAttribute('href') === '/')), 'Start an adventure opens the game');
    await p.setViewportSize({ width: 390, height: 844 });
    c.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 390), 'nothing runs off the side of a phone');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  // Stage 1 of the sharper map (flag map_style_v2): fetched only with the flag, sharp on sharp screens, the answer card
  // compact so the car and the place stay visible, and the map credit always on screen.
  ['sharper map (map_style_v2): only with its flag, drawn at the screen pixels, compact answer card, credit visible', async (b, U, c) => {
    const loaded = p => p.evaluate(() => performance.getEntriesByType('resource').some(e => e.name.endsWith('/mapstyle.js')));
    const off = await open(b, U, '?sim=sample&speed=4&flags=-map_style_v2');   // on for everyone now; off still works
    await startTrip(off);
    await off.waitForSelector('#map canvas', { timeout: 30000 });
    await off.waitForTimeout(1500);
    c.ok(!(await loaded(off)) && !(await off.$eval('#game', g => g.classList.contains('mapv2'))), 'without the flag the first map is drawn and mapstyle.js is never fetched');
    await off.close();

    const p = await open(b, U, '?sim=sample&speed=4&flags=map_style_v2', { deviceScaleFactor: 3 });
    await startTrip(p);
    await p.waitForSelector('#map canvas', { timeout: 30000 });
    await p.waitForFunction(() => document.querySelector('#game').classList.contains('mapv2'), null, { timeout: 20000 });
    await p.waitForTimeout(3000);
    c.ok(await loaded(p), 'with the flag mapstyle.js is fetched and the sharper map is on');
    const px = await p.$eval('#map canvas', cv => cv.width / cv.clientWidth);
    c.ok(Math.abs(px - 2) < 0.05, `drawn at the device's pixels, capped at 2 (${px.toFixed(2)})`);
    const attr = await p.$eval('.maplibregl-ctrl-attrib', e => { const r = e.getBoundingClientRect(); return { r: r.right, vis: r.width > 0 && getComputedStyle(e).visibility !== 'hidden', text: e.textContent }; });
    c.ok(attr.vis && attr.r <= 1280 && /OpenStreetMap/.test(attr.text), 'the full map credit is on screen, inside the right edge');
    // The answer card is compact (at most 40% of the screen's width); the question card keeps its size.
    const w = await p.evaluate(() => { card('answer', { a: 'Water', fact: 'Bridges help us cross rivers and bays.' }); const k = document.querySelector('#card'); k.classList.add('on'); return k.getBoundingClientRect().width; });
    c.ok(w <= 1280 * 0.4 + 1, `the answer card is compact (${Math.round(w)} px of 1280)`);
    const q = await p.evaluate(() => { card('ask', { q: 'What is under the bridge?' }); return document.querySelector('#card').getBoundingClientRect().width; });
    c.ok(q > 1280 * 0.6, 'the question card keeps its size');
    const car = await p.$eval('#car', e => { const r = e.getBoundingClientRect(); return (r.top + r.height / 2) / innerHeight; });
    c.ok(car > 0.6 && car < 0.75, `the car sits in the lower third (${car.toFixed(2)} of the height)`);
    c.ok(p.errs.length === 0, 'no script or style errors ' + p.errs.join(' | '));
    await p.close();
  }],
  // Stage 2, landmark art (flag landmark_art): a published landmark's sprite stands on its spot with its name, from the
  // pack that ships with the build, and nothing is added without the flag. The Studio's Landmarks page reviews drafts.
  ['landmark art (landmark_art): the sprite is drawn only with the flag; the Studio queue approves and rejects', async (b, U, c) => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const pack = { places: [{ id: 'test-bridge', name: 'Test Bridge Tower', kind: 'suspension_bridge', lat: 37.8077, lon: -122.4745, rot: null, notability: 0.9, anchor: [0.5, 0.86],
      day: 'art/landmarks/test-bridge-day.png', night: 'art/landmarks/test-bridge-night.png' }], kinds: [] };
    const fake = async p => {
      await p.route('**/content/landmarks.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(pack) }));
      await p.route('**/art/landmarks/*.png', r => r.fulfill({ contentType: 'image/png', body: png }));
    };
    const off = await open(b, U, '?sim=sample&speed=4&flags=map_style_v2', { before: fake });
    await startTrip(off);
    await off.waitForSelector('#map canvas', { timeout: 30000 });
    await off.waitForTimeout(2500);
    c.ok(!(await off.evaluate(() => WorldMap.has('landmark-art'))), 'without the flag no landmark layer is added');
    await off.close();

    const p = await open(b, U, '?sim=sample&speed=4&flags=map_style_v2,landmark_art', { before: fake });
    await startTrip(p);
    await p.waitForSelector('#map canvas', { timeout: 30000 });
    await p.waitForFunction(() => WorldMap.has('landmark-art', 'm2lm-test-bridge-day') || WorldMap.has('landmark-art', 'm2lm-test-bridge-night'), null, { timeout: 20000 });
    c.ok(true, 'with the flag the landmark sprite is loaded and its layer drawn');
    const cached = await p.evaluate(async () => !!(await (await caches.open('groo-landmarks-1')).match(new URL('content/landmarks.json', location.href).href)));
    c.ok(cached, 'the landmark pack is kept for offline drives');
    c.ok(p.errs.length === 0, 'no script or style errors ' + p.errs.join(' | '));
    await p.close();

    // The Studio (demo data): load the found places, draw one, reject it with a reason, draw again and approve, publish.
    const s = await open(b, U, 'admin?demo#/landmarks');
    const load = s.locator('button', { hasText: /^Load the \d+ found places$/ });
    await load.waitFor();
    const found = Number((await load.textContent()).match(/\d+/)[0]);
    await load.click();
    await s.waitForSelector(`text=All landmarks (${found})`);
    const row = s.locator('tr', { hasText: 'Chrysler Building' });
    await row.locator('button', { hasText: 'Draw' }).click();
    await s.waitForSelector('text=Waiting for review (1)');
    c.ok(await s.isVisible('.lm-map[data-mode=day]') && await s.isVisible('.lm-map[data-mode=night]'), 'the draft is shown on the real map by day and by night');
    await s.click('button.danger:has-text("Reject")');
    await s.click('.modal footer button.primary');
    c.ok(await s.isVisible('.modal'), 'a rejection needs a reason');
    await s.fill('.modal textarea', 'The crown is the wrong shape');
    await s.click('.modal footer button.primary');
    await s.waitForSelector('text=Waiting for review (0)');
    c.ok(await row.textContent().then(t => t.includes('rejected') && t.includes('The crown is the wrong shape')), 'the reason is kept with the place');
    await row.locator('button', { hasText: 'Draw' }).click();
    await s.waitForSelector('text=Waiting for review (1)');
    await s.click('button.primary:has-text("Approve")');
    await s.waitForSelector('text=Waiting for review (0)');
    await row.locator('button', { hasText: 'Publish' }).click();
    await s.waitForFunction(() => [...document.querySelectorAll('tr')].some(r => r.textContent.includes('Chrysler Building') && r.textContent.includes('published')));
    c.ok(true, 'approved art is published');
    c.ok(s.errs.length === 0, 'no Studio errors ' + s.errs.join(' | '));
    await s.close();
  }],
];

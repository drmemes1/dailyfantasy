// Map treasure chests (docs/SURPRISES.md): "Drive into a chest" on a simulated drive, and the whole sequence checked:
// the chest is drawn in the map itself, Juniper notices it on the approach, it opens on contact with a reveal above the
// car (never over it), the chest's game begins within 4 seconds, its stars have a reward key counted once, and the
// "chests found today" count goes up. Also the lighter version on the simple map.
const { open, startTrip } = require('./lib');

const Q = r => `?sim=sample&speed=2&chest=drive:${r}&flags=surprises,chestGames,economy,-familyGames&riders=Mia:4-6,Dad:grown-up:driver&energy=calm`;
const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function drive(rarity, extra = {}) {
  return [`chests: drive into a ${rarity} chest${extra.simple ? ' on the simple map' : ''}`, async (b, U, c) => {
    const p = await open(b, U, Q(rarity));
    if (extra.simple) {
      await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved.backend() !== 'none', null, { timeout: 20000 }).catch(() => {});
      await p.evaluate(() => Groo.engine.saved.set('mapstyle', 'simple'));
    }
    await startTrip(p);
    const placed = await p.waitForFunction(r => window.GrooSurprises && GrooSurprises.mapTreasures().some(t => t.id.startsWith('drive:' + r)), rarity, { timeout: 60000 }).then(() => true, () => false);
    c.ok(placed, 'a chest was put on the road ahead');
    const gl = await p.waitForFunction(() => !!(WorldMap.gl && WorldMap.gl()), null, { timeout: 20000 }).then(() => true, () => false);
    if (gl) {
      const drawn = await p.waitForFunction(() => GrooSurprises.chestsDrawn() > 0, null, { timeout: 30000 }).then(() => true, () => false);
      c.ok(drawn, 'the chest is drawn in the map itself (a map layer, not a floating icon)');
      c.ok(await p.evaluate(() => document.querySelectorAll('.maplibregl-marker .mt, .mt').length === 0), 'no screen-space chest icons');
    } else c.ok(true, 'this browser has no 3D map: the rest of the sequence still plays');
    // the opening: watch the reveal against the car while it is on screen
    let shownOver = false, sawReveal = null;
    const opened = await (async () => {
      for (let i = 0; i < 700; i++) {
        const s = await p.evaluate(() => {
          const r = document.querySelector('#chestshow.on'), car = document.querySelector('#car');
          const rect = el => { if (!el || !el.offsetWidth) return null; const q = el.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom }; };
          return { reveal: rect(r), car: rect(car), text: r ? r.querySelector('.name').textContent : null, done: GrooSurprises.lastOpening() };
        });
        if (s.reveal) { sawReveal = sawReveal || s.text; if (overlap(s.reveal, s.car)) shownOver = true; }
        if (s.done && s.done.game) return s.done;
        await p.waitForTimeout(150);
      }
      return null;
    })();
    c.ok(!!opened, `the car reached the chest and it opened (${opened ? opened.name : 'not opened'})`);
    if (opened) {
      c.ok(opened.rarity === rarity, 'the chest of the rarity asked for');
      c.ok(!!sawReveal && /!$/.test(sawReveal), `a side reveal named it: "${sawReveal}"`);
      c.ok(!shownOver, 'the reveal never covers the car');
      c.ok(opened.game <= 4000, `the game begins within 4 seconds (${opened.game} ms; reveal at ${opened.reveal}, Juniper at ${opened.voice})`);
      if (!gl) c.ok(opened.light, 'without a 3D renderer the chest uses the lighter reveal');
      if (extra.simple) c.ok(opened.light, 'the simple map plays the lighter version');
      const game = await p.waitForFunction(() => { const b = document.querySelector('#beat.on'); return b && b.querySelector('.chip').textContent.trim().length > 0; }, null, { timeout: 8000 }).then(() => true, () => false);
      c.ok(game, 'then the chest\'s game is on the card');
      const t = await p.evaluate(() => GrooSurprises.timeline());
      const iNear = t.findIndex(x => x.kind === 'near'), iMap = t.findIndex(x => x.kind === 'map');
      c.ok(iMap >= 0, 'the opening is in the drive\'s timeline');
      // The approach is always noticed (sparkle, glow). Juniper's remark plays only when she is free, never late.
      c.ok(opened && opened.approached, 'the approach was noticed before the chest was reached');
      c.ok(iNear < 0 || iNear < iMap, 'Juniper\'s remark, when she was free, came on the approach, before the opening' + (iNear < 0 ? ' (she was busy)' : ''));
      const keys = await p.evaluate(() => Groo.engine.wallet.history().map(x => x.rewardKey));
      c.ok(keys.some(k => k.startsWith('map:')) && new Set(keys).size === keys.length, 'its stars have a reward key, counted once');
      c.ok(await p.evaluate(() => { const d = document.querySelector('#chestday b'); return d && Number(d.textContent) >= 1; }), 'chests found today went up');
    }
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }];
}

module.exports = [
  drive('golden'),
  drive('common', { simple: true }),
  ['chests: "Where\'s the golden one?" names a place and a side, never directions', async (b, U, c) => {
    const p = await open(b, U, Q('golden')); await startTrip(p);
    await p.waitForFunction(() => window.GrooSurprises && GrooSurprises.mapTreasures().some(t => t.rarity === 'golden'), null, { timeout: 60000 });
    await p.waitForTimeout(4000);   // two positions, so Juniper knows which way the car is going
    const a = await p.evaluate(() => [GrooSurprises.chestWhere("Where's the golden one?"), GrooSurprises.chestWhere("where's the nearest chest"), GrooSurprises.chestWhere('why is the sky blue')]);
    c.ok(a[0] && /golden one is (near|by) .+, .+, /.test(a[0].text), 'the golden one: ' + (a[0] && a[0].text));
    c.ok(a[1] && /nearest chest is/.test(a[1].text), 'the nearest: ' + (a[1] && a[1].text));
    c.ok(a.slice(0, 2).every(x => x && !/\bturn\b|\bthen\b|\d/.test(x.text)), 'no turn-by-turn, no distances in numbers');
    c.ok(a[2] === null, 'other questions are left to Hey Groo');
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
];

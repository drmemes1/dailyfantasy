// The grown-ups' location line on the driving screen (surprise stage a): live, simulated, denied or unavailable,
// with accuracy and the age of the last fix. Without a real position the game plays on the timer and map pickups wait.
const { open, startTrip } = require('./lib');

const line = p => p.textContent('#gpstext');
const until = (p, re, timeout = 20000) => p.waitForFunction(r => new RegExp(r).test(document.querySelector('#gpstext')?.textContent || ''), re.source, { timeout });

module.exports = [
  ['location line: a simulated drive says simulated, with accuracy and age', async (b, U, c) => {
    const p = await open(b, U, '?sim=sample&speed=10'); await startTrip(p);
    await until(p, /^Location: simulated · ±\d+ m · \d+ s ago$/);
    c.ok(true, 'simulated: ' + await line(p));
    c.ok(p.errs.length === 0, 'no script errors ' + p.errs.join(' | '));
    await p.close();
  }],
  ['location line: the device\'s position says live', async (b, U, c) => {
    const p = await open(b, U, '', { permissions: ['geolocation'], geolocation: { latitude: 37.8044, longitude: -122.2712, accuracy: 12 } });
    await startTrip(p);
    await until(p, /^Location: live · ±12 m · \d+ s ago$/);
    c.ok(true, 'live: ' + await line(p));
    await p.close();
  }],
  ['a blocked location: the front page stays covered and says why (unknown speed counts as moving)', async (b, U, c) => {
    // RULES section 0: with location blocked Juniper can never tell the car is parked, so setup stays covered and says
    // what to fix. (A trip on the timer without location is still covered by the no-route test below.)
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.clearPermissions();   // nothing granted: the browser refuses the page's request
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(U);
    await p.waitForFunction(() => /blocked/i.test(document.querySelector('#pwwhy')?.textContent || ''), null, { timeout: 20000 });
    c.ok(await p.isVisible('#parkwait'), 'the front page stays covered');
    c.ok(true, 'and says: ' + await p.textContent('#pwwhy'));
    c.ok(errs.length === 0, 'no script errors ' + errs.join(' | '));
    await ctx.close();
  }],
  ['location line: no route at all says unavailable, and no map pickups appear', async (b, U, c) => {
    const p = await open(b, U, '?sim=none&speed=10'); await startTrip(p);
    await until(p, /^Location: unavailable · playing on time$/);
    c.ok(true, 'no route: ' + await line(p));
    await p.waitForTimeout(3000);
    c.ok(await p.evaluate(() => !document.querySelector('.spot, .maplibregl-marker')), 'nothing to pick up on the map without a real position');
    await p.close();
  }],
];

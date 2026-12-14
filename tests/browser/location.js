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
  ['a blocked location: setup needs no GPS or permission prompt', async (b, U, c) => {
    for (const state of ['prompt', 'denied', 'unsupported']) {
      const p = await open(b, U, '', { before: p => p.addInitScript(state => {
        window.gpsCalls = 0;
        navigator.permissions.query = async () => {
          if (state === 'unsupported') throw Error('No permissions API');
          return { state };
        };
        navigator.geolocation.watchPosition = () => ++window.gpsCalls;
      }, state) });
      await p.fill('#fvname', 'Sam', { timeout: 15000 });
      c.ok(await p.evaluate(() => !window.gpsCalls && !document.querySelector('#setup').inert), state + ': no setup GPS request or lock');
      c.ok(!await p.isVisible('#parkwait') && !p.errs.length, state + ': no popup or script errors');
      await p.close();
    }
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

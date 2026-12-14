const { open } = require('./lib');

module.exports = [['Private discoveries offline', async (b, url, c) => {
  const p = await open(b, url, 'nearby.html', {
    viewport: { width: 390, height: 844 },
    before: page => page.addInitScript(() => {
      window.watches = 0;
      navigator.geolocation.watchPosition = (ok, fail) => {
        window.watches++;
        window.fix = (latitude, longitude, accuracy = 10, age = 0) =>
          ok({ coords: { latitude, longitude, accuracy }, timestamp: Date.now() - age });
        window.denied = fail;
        return 42;
      };
      navigator.geolocation.clearWatch = id => { window.cleared = id; };
      navigator.mediaDevices.getUserMedia = () => { window.mic = true; };
    }),
  });
  try {
    await p.evaluate(() => document.fonts.ready);
    const requests = [];
    p.on('request', r => requests.push(r.url()));
    await p.context().setOffline(true);
    await p.click('#tour', { timeout: 5000 });
    c.ok(await p.evaluate(() => !window.watches) && await p.innerText('#stars') === '★ 1', 'sample tour requires no GPS');
    await p.click('#end');
    await p.selectOption('#goal', 'brooklyn-bridge');
    await p.click('#start');
    await p.evaluate(() => {
      window.fix(40.68921, -74.04443, 900);
      window.fix(40.68921, -74.04443, 5, 35000);
    });
    c.ok(await p.innerText('#stars') === '★ 0', 'stale and imprecise fixes earn nothing');
    await p.evaluate(() => window.fix(40.68921, -74.04443));
    c.ok(await p.innerText('#name') === 'Statue of Liberty' && (await p.textContent('#distance')).includes('Brooklyn Bridge'), 'real landmark and selected destination');
    await p.evaluate(() => { window.fix(40.68921, -74.04443); window.fix(40.68921, -74.04443); });
    c.ok(await p.innerText('#stars') === '★ 1', 'one star per landmark');
    await p.evaluate(() => window.fix(37.8, -122.4));
    c.ok(await p.locator('#pins img').count() === 0 && !await p.isVisible('#art'), 'no invented landmarks outside coverage');
    await p.evaluate(() => window.denied());
    c.ok(await p.innerText('#name') === 'Location unavailable', 'location loss clears map');
    await p.click('#end');
    await p.evaluate(() => window.fix(40.68921, -74.04443));
    c.ok(await p.evaluate(() => window.cleared === 42 && !window.mic && !localStorage.length && !sessionStorage.length &&
      !document.querySelector('#goal').value && !document.querySelector('#art').hasAttribute('src') && document.querySelector('#trip').hidden && !document.querySelector('#name').textContent), 'end clears watch, target and art, ignores late fixes, no mic or storage');
    c.ok(!requests.length && !p.errs.length && p.hosts.size === 1, 'no network requests during tour or ride ' + requests.map(u => u.slice(0,60)) + p.errs.join(', ').slice(0,200));
  } finally { await p.close(); }
}]];

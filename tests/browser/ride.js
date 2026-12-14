const { open } = require('./lib');

module.exports = [['Golden Gate practice ride', async (browser, url, c) => {
  const calls = [];
  const p = await open(browser, url, 'ride.html', {
    viewport: { width: 360, height: 740 },
    before: async page => {
      page.on('request', r => { if (/\/(api|audio)\//.test(r.url())) calls.push(r.url()); });
      await page.addInitScript(() => {
        window.sensors = 0;
        navigator.geolocation.watchPosition = navigator.geolocation.getCurrentPosition =
          navigator.mediaDevices.getUserMedia = () => { window.sensors++; };
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(name, ...args) {
          return name.startsWith('webgl') ? null : original.call(this, name, ...args);
        };
      });
    },
  });
  try {
    const click = name => p.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
    for (const label of ['Sound on', 'Start the ride', 'Find the first treasure', 'Quack']) await click(label);
    c.ok(await p.textContent('#label') === 'Good try!' && await p.innerText('h1') === 'Moo!', 'a missed answer teaches the fact');
    for (const label of ['Next treasure', 'Four', 'Discover the bridge']) await click(label);
    c.ok(await p.innerText('h1') === 'Golden Gate Bridge', 'bridge discovery at halfway');
    for (const label of ['Next treasure', 'Blue', 'Next treasure', 'Honey', 'Finish ride']) await click(label);
    c.ok(await p.innerText('#score') === '★ 3', 'three correct answers earn three practice stars');
    await click('Play again');
    c.ok(await p.innerText('#score') === '★ 0', 'replay clears practice stars');
    c.ok(!calls.length && await p.evaluate(() => !window.sensors && !localStorage.length), 'muted practice needs no recordings, API, sensors or saved data');
    c.ok(!p.errs.length, 'playable without WebGL ' + p.errs.join(', '));
  } finally { await p.close(); }
}]];

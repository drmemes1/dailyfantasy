// Runs the browser tests and simulated drives against the built game in public/.
//   node tests/browser/run.js            everything
//   node tests/browser/run.js diagnostics    only tests whose name contains the word
//   node tests/browser/run.js --quick    the screens and the location and safety tests only, no simulated drives
//                                        (what CI runs on every push; the full suite only when the owner asks)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { serve, ARGS, checker, PUBLIC } = require('./lib');

(async () => {
  if (!fs.existsSync(path.join(PUBLIC, 'index.html'))) { console.error('public/ is missing: run `bash build.sh` first'); process.exit(2); }
  const quick = process.argv.includes('--quick'), only = process.argv.slice(2).find(a => a !== '--quick') || '';
  const all = quick ? [...require('./screens'), ...require('./location'), ...require('./listening')]
    : [...require('./screens'), ...require('./location'), ...require('./surprises'), ...require('./saved'), ...require('./cloud'), ...require('./listening'), ...require('../simulated-drives/drives'), ...require('../simulated-drives/cards'), ...require('../simulated-drives/voice')];
  // A test marked { slow: true } (its third entry) runs last, with three times its waits: c.t(ms) in the test.
  const matching = all.filter(([name]) => name.includes(only));
  const tests = [...matching.filter(t => !t[2]?.slow), ...matching.filter(t => t[2]?.slow)];
  const server = await serve();
  const browser = await chromium.launch({ args: ARGS });
  const c = checker();
  for (const [name, run, opts] of tests) {
    console.log(name + (opts?.slow ? ' (slow: waits stretched)' : ''));
    c.scale = opts?.slow ? 3 : 1;
    try { await run(browser, server.url, c); } catch (e) { c.ok(false, `${name}: ${e.message.split('\n')[0]}`); }
  }
  await browser.close(); server.close();
  console.log(c.fails.length ? `\n${c.fails.length} FAILED of ${c.passes + c.fails.length}:\n  ${c.fails.join('\n  ')}` : `\nALL ${c.passes} PASSED`);
  process.exit(c.fails.length ? 1 : 0);
})();

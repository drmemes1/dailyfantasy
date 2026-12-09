// Runs the browser tests and simulated drives against the built game in public/.
//   node tests/browser/run.js            everything
//   node tests/browser/run.js diagnostics    only tests whose name contains the word
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { serve, ARGS, checker, PUBLIC } = require('./lib');

(async () => {
  if (!fs.existsSync(path.join(PUBLIC, 'index.html'))) { console.error('public/ is missing: run `bash build.sh` first'); process.exit(2); }
  const only = process.argv[2] || '';
  const tests = [...require('./screens'), ...require('./location'), ...require('./surprises'), ...require('./saved'), ...require('./cloud'), ...require('./listening'), ...require('../simulated-drives/drives'), ...require('../simulated-drives/cards'), ...require('../simulated-drives/voice')].filter(([name]) => name.includes(only));
  const server = await serve();
  const browser = await chromium.launch({ args: ARGS });
  const c = checker();
  for (const [name, run] of tests) {
    console.log(name);
    try { await run(browser, server.url, c); } catch (e) { c.ok(false, `${name}: ${e.message.split('\n')[0]}`); }
  }
  await browser.close(); server.close();
  console.log(c.fails.length ? `\n${c.fails.length} FAILED of ${c.passes + c.fails.length}:\n  ${c.fails.join('\n  ')}` : `\nALL ${c.passes} PASSED`);
  process.exit(c.fails.length ? 1 : 0);
})();

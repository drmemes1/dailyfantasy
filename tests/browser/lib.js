// Shared helpers for the browser tests and simulated drives.
// They run the built game (public/, made by `bash build.sh`) in Chromium through Playwright.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', '..', 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.png': 'image/png', '.webp': 'image/webp', '.css': 'text/css', '.svg': 'image/svg+xml', '.pbf': 'application/x-protobuf' };

// A small static server for public/, so the tests need nothing else running.
function serve() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    if (p === '/diagnostics') p = '/diagnostics.html';   // the same rewrites as vercel.json
    if (p === '/admin') p = '/admin.html';
    const f = path.join(PUBLIC, path.normalize(p));
    if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

// Chromium with a fake microphone and audio allowed without a tap.
const ARGS = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'];

function checker() {
  // c.t(ms): a test's wait, stretched for tests marked slow (they wait on the simulated drive, which crawls when the
  // machine is busy); the runner sets c.scale while one runs.
  const c = { fails: [], passes: 0, scale: 1 };
  c.t = ms => ms * c.scale;
  c.ok = (cond, msg) => { console.log((cond ? '  PASS ' : '  FAIL ') + msg); if (cond) c.passes++; else c.fails.push(msg); };
  return c;
}

const HERE = { latitude: 37.8063, longitude: -122.4743, accuracy: 10 };
// The front page is covered until the car has been still for a few seconds (RULES section 0).
const parked = p => p.waitForSelector('#parkwait', { state: 'hidden', timeout: 30000 });

// A page that records script errors, failed requests and the hosts it contacted.
async function open(browser, base, query = '', opts = {}) {
  // Without a simulated route the game uses the device's location: give it a still one, as a parked phone has.
  const still = /[?&]sim=/.test(query) ? {} : { geolocation: HERE, permissions: ['geolocation'] };
  const { before, ...page } = opts;   // before(p): set up routes before the page loads
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...still, ...page });
  if (before) await before(p);
  p.errs = []; p.miss = []; p.hosts = new Set();
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
  p.on('response', r => { if (r.status() >= 400) p.miss.push(r.status() + ' ' + r.url()); });
  p.on('request', r => { try { p.hosts.add(new URL(r.url()).host); } catch (e) {} });
  await p.goto(base + query);
  return p;
}

// Watches the page while it drives: is the Ask Groo button ever on screen while the car is really moving?
// Speed is worked out from the positions themselves, not from what the game believes.
const WATCH = `window.__v={badShows:0,shows:0,maxRealMph:0};let __lp=null;setInterval(()=>{if(!pos)return;const cur={la:pos.la,lo:pos.lo,n:performance.now(),T:T()};
 if(__lp&&cur.n-__lp.n>=1000){window.__real=miles(__lp,cur)/((cur.T-__lp.T)/3600000);__lp=cur}else if(!__lp)__lp=cur;
 if(getComputedStyle(document.querySelector('#askbtn')).display!=='none'){__v.shows++;if((window.__real||0)>1.5){__v.badShows++;__v.maxRealMph=Math.max(__v.maxRealMph,__real)}}},150)`;

// The front page (Part A): Home, after the first visit if this browser has never been welcomed (simulated drives skip it).
async function home(p, { name = 'Sam' } = {}) {
  await p.waitForSelector('#play, #fvname', { timeout: 30000 });
  await parked(p);
  if (await p.isVisible('#fvname')) { await p.fill('#fvname', name); await p.click('#fvnext'); await p.click('#fvdone'); }
  await p.waitForSelector('#play', { timeout: 20000 });
}
async function startTrip(p, { level, map = true } = {}) {
  await home(p);
  if (level) await p.evaluate(l => Groo.engine.saved.set('level', l), level);
  if (!map) await p.evaluate(() => { mapOn = false; });
  await p.waitForTimeout(300);
  await p.click('#play');
  await p.evaluate(WATCH);
}
// Home, then the garage.
async function garage(p) { await home(p); await p.click('#opengarage'); }

module.exports = { serve, ARGS, checker, open, startTrip, home, garage, parked, HERE, PUBLIC };

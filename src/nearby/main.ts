import './style.css';
import { nearby, relative, reliable, type Place, type Point } from './geo';

declare global { interface Window { privatePack?: { places: Place[]; audio: string } } }
const el = (id: string) => document.getElementById(id)!;
const goal = el('goal') as HTMLSelectElement;
const art = el('art') as HTMLImageElement;
const places = window.privatePack?.places ?? [];
const tour = ['statue-of-liberty','brooklyn-bridge','empire-state-building','central-park']
  .map(id => places.find(p => p.id === id)).filter((p): p is Place => !!p);
const seen = new Set<string>();
let session = 0, watch: number | undefined, timer = 0, stale = 0, last = -Infinity;
let ctx: AudioContext | undefined, star: AudioBuffer | undefined;
let target: Place | undefined;

function reward() {
  if (!ctx || ctx.state !== 'running') return;
  if (star) {
    const s = ctx.createBufferSource();
    s.buffer = star; s.connect(ctx.destination); s.start();
  } else {
    const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
    osc.frequency.value = 660;
    gain.gain.value = .07; gain.gain.exponentialRampToValueAtTime(.001, t + .5);
    osc.connect(gain).connect(ctx.destination); osc.start(); osc.stop(t + .5);
  }
}
function show(p: Place) {
  art.src = p.image; art.hidden = false;
  el('name').textContent = p.name;
  el('fact').textContent = p.fact;
}
function clearMap(message: string) {
  el('pins').replaceChildren(); el('range').textContent = message;
  el('name').textContent = message; el('fact').textContent = '';
  el('distance').textContent = ''; el('status').textContent = '';
  art.hidden = true; art.removeAttribute('src');
}
const distance = (m: number) => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
function plot(origin: Point) {
  const local = nearby(origin, places);
  const radius = (local[3]?.metres ?? Infinity) < 950 ? 1000 : 5000;
  el('range').textContent = 'North up · ' + distance(radius) + ' radius';
  const drawn: { x: number; y: number }[] = [];
  el('pins').replaceChildren();
  for (const item of local) {
    if (item.metres > radius || drawn.length >= 10) break;
    const x = 43 * item.east / radius, y = -43 * item.north / radius;
    if (Math.hypot(x,y) < 11 || drawn.some(d => Math.hypot(x - d.x, y - d.y) < 16)) continue;
    drawn.push({ x,y });
    const img = new Image();
    img.alt = item.p.name; img.src = item.p.image;
    img.style.left = 50 + x + '%'; img.style.top = 50 + y + '%';
    el('pins').append(img);
  }
  return local;
}
function update(origin: Point, accuracy: number, demo = false) {
  const local = plot(origin);
  const near = local[0];
  el('distance').textContent = target ? target.name + ' · ' + distance(relative(origin, target).metres) + ' direct' :
    demo ? 'Sample tour · No GPS' : 'Exploring nearby';
  const found = local.find(x => x.metres + accuracy <= 250 && !seen.has(x.p.id));
  const now = performance.now();
  if (found && (demo || now - last >= 20000)) {
    seen.add(found.p.id); last = now;
    show(found.p); reward();
    el('stars').textContent = '★ ' + seen.size;
    el('status').textContent = 'Discovered nearby · One practice star!';
  } else if (!near || now - last > 15000 || art.hidden) {
    if (near) {
      show(near.p);
      el('status').textContent = 'Nearest landmark · ' + distance(near.metres);
    } else {
      art.hidden = true;
      el('name').textContent = 'Outside the landmark area';
      el('fact').textContent = 'No places in this pack within 5 km. We’ll keep looking as you ride.';
      el('status').textContent = 'No online lookup';
    }
  }
}
function end() {
  session++;
  if (watch !== undefined) navigator.geolocation.clearWatch(watch);
  watch = undefined;
  clearInterval(timer); clearTimeout(stale);
  void ctx?.close(); ctx = undefined; star = undefined;
  seen.clear(); last = -Infinity; target = undefined; goal.value = '';
  clearMap('');
  preview();
  el('stars').textContent = '★ 0'; el('mode').textContent = 'Private discoveries';
  el('trip').hidden = true; el('setup').hidden = false;
}
function start(demo: boolean) {
  const id = ++session;
  el('trip').hidden = false; el('setup').hidden = true;
  el('mode').textContent = demo ? 'Sample tour' : 'Private ride';
  try {
    ctx = new AudioContext(); void ctx.resume();
    if (window.privatePack?.audio) {
      const bytes = Uint8Array.from(atob(window.privatePack.audio), c => c.charCodeAt(0));
      void ctx.decodeAudioData(bytes.buffer).then(b => { if (session === id) star = b; }).catch(() => {});
    }
  } catch { /* The visual star still works. */ }
  if (demo) {
    let i = 0;
    update(tour[i++], 0, true);
    timer = window.setInterval(() => {
      update(tour[i++], 0, true);
      if (i === tour.length) clearInterval(timer);
    }, 8500);
    return;
  }
  target = places.find(p => p.id === goal.value);
  clearMap('Waiting for location…');
  function unavailable() {
    if (session !== id) return;
    clearTimeout(stale); clearMap('Location unavailable');
    el('fact').textContent = 'Check location access while parked, or end the trip and try the sample tour.';
  }
  try {
    watch = navigator.geolocation.watchPosition(fix => {
      if (session !== id) return;
      if (!reliable(fix, Date.now())) { clearMap('Waiting for a clearer GPS signal'); return; }
      clearTimeout(stale);
      stale = window.setTimeout(unavailable, 15000);
      update({ lat: fix.coords.latitude, lon: fix.coords.longitude }, fix.coords.accuracy);
    }, unavailable, { maximumAge: 0, timeout: 15000, enableHighAccuracy: true });
  } catch { unavailable(); }
}
function preview() {
  if (tour.length < 2) return;
  // Preview a fixed public location before permission. Never restore a previous ride.
  plot(tour[1]);
  el('range').textContent = 'Sample map · Brooklyn Bridge';
}
if (places.length) {
  preview();
  for (const p of tour) {
    const img = new Image(); img.alt = ''; img.src = p.image;
    el('postcards').append(img);
  }
  el('intro').textContent = places.length + ' real places across the northeastern US. Discover a landmark within 250 m and earn a star for this ride.';
  for (const p of [...places].sort((a,b) => a.name.localeCompare(b.name))) goal.add(new Option(p.name, p.id));
  el('start').removeAttribute('disabled');
  if (tour.length >= 2) el('tour').removeAttribute('disabled');
} else el('intro').textContent = 'The landmark pack didn’t load. Please reload while parked.';
el('start').onclick = () => start(false);
el('tour').onclick = () => start(true);
el('end').onclick = end;
window.addEventListener('pagehide', end);

// garage.js: the "Pick your ride" screen, shown only before the trip while parked.
// Choose a shape and paint, or draw a car. A drawing (or a photo) is shown only after a grown-up holds the yes button,
// and it is kept in this browser only.
const Garage = (() => {
  const $ = id => document.getElementById(id);
  let state = null, padOpen = false, drew = false, stroke = null, asked = null;
  // Groo Gems (economy flag): a ride with a price is bought once, with a second tap to be sure. The ride the family already
  // uses is never taken away. Gems are only ever earned for cards and kindness.
  const gemsOn = () => Flags.on('economy');
  const owns = s => !gemsOn() || !s.price || s.id === state.shape || E.wallet.bought().includes('ride:' + s.id);
  function buy(s) {
    if (asked !== s.id) { asked = s.id; render(); return false; }
    asked = null;
    const r = E.wallet.apply({ rewardKey: 'buy:ride:' + s.id, amount: -s.price, reason: 'purchase', ref: 'ride:' + s.id });
    if (!r.ok) { $('gemNote').textContent = 'Not enough gems yet. Cards and kindness earn gems.'; render(); return false; }
    return true;
  }

  async function show() {
    await Cars.load();
    state = Cars.ride();
    document.getElementById('garage').style.display = 'block';
    if (!$('shapes').children.length) build();
    render();
  }

  function build() {
    Cars.SHAPES.forEach(s => {
      const b = document.createElement('button'); b.dataset.id = s.id;
      b.innerHTML = '<img alt=""><span></span><small></small>'; b.querySelector('span').textContent = s.name; b.querySelector('small').textContent = s.status === 'soon' ? 'Coming soon' : s.kind;
      const im = b.querySelector('img'); im.src = Cars.DIR + s.id + '-side.png'; im.onerror = () => im.remove();
      if (s.status === 'soon') { b.disabled = true; b.classList.add('soon'); b.setAttribute('aria-label', s.name + ', coming soon'); }   // locked until its pictures arrive
      else b.onclick = () => { if (!owns(s) && !buy(s)) return; state.shape = s.id; padOpen = false; Cars.save(state); render(); };
      $('shapes').appendChild(b);
    });
    const d = document.createElement('button'); d.dataset.id = 'draw';
    d.innerHTML = '<svg class="ico"><use href="#i-pencil"/></svg>My drawing';
    d.onclick = () => {
      if (Cars.drawing() && !(state.shape === 'draw' && !padOpen)) { state.shape = 'draw'; padOpen = false; Cars.save(state); }
      else { padOpen = true; clearPad(); }   // tap again to draw a new one
      render();
    };
    $('shapes').appendChild(d);
    Cars.PAINTS.forEach(p => {
      const b = document.createElement('button'); b.dataset.c = p.c; b.setAttribute('aria-label', p.name);
      b.innerHTML = '<i></i>'; b.querySelector('i').style.background = p.c;
      b.onclick = () => { state.paint = p.c; Cars.save(state); render(); };
      $('paints').appendChild(b);
    });
    setupPad(); setupGate();
  }

  let ticket = 0;
  async function render() {
    const draw = padOpen || state.shape === 'draw';
    const shape = Cars.SHAPES.find(s => s.id === state.shape);
    $('rideName').textContent = draw ? 'My drawing' : shape.name + ' · ' + shape.kind;
    document.querySelectorAll('#shapes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === (padOpen ? 'draw' : state.shape)));
    $('gems').style.display = gemsOn() ? '' : 'none';
    if (gemsOn()) {
      $('gemCount').textContent = E.wallet.balance();
      if (asked) { const s = Cars.SHAPES.find(x => x.id === asked); $('gemNote').textContent = `Tap ${s.name} again to buy it for ${s.price} gems.`; }
      Cars.SHAPES.forEach(s => {
        const b = document.querySelector(`#shapes button[data-id="${s.id}"]`); if (!b || s.status === 'soon') return;
        const locked = !owns(s); b.classList.toggle('locked', locked);
        b.querySelector('small').textContent = locked ? s.price + ' gems' : s.kind;
      });
    }
    document.querySelectorAll('#paints button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === state.paint));
    $('paintName').textContent = (Cars.PAINTS.find(p => p.c === state.paint) || {}).name || '';
    $('pad').style.display = padOpen ? 'flex' : 'none';
    for (const id of ['sideCar', 'shadow', 'maptile']) $(id).style.visibility = padOpen ? 'hidden' : 'visible';
    if (padOpen) return;
    const me = ++ticket, [side, top] = await Promise.all([Cars.paint(state.shape, 'side', state.paint), Cars.paint(state.shape, 'top', state.paint)]);
    if (me !== ticket) return;   // a newer choice arrived while painting
    put($('sideCar'), side); put($('topCar'), top);
    $('sideCar').classList.toggle('drawn', state.shape === 'draw'); $('topCar').classList.toggle('drawn', state.shape === 'draw');
    $('shadow').style.display = state.shape === 'draw' ? 'none' : 'block';
  }
  function put(el, c) { el.width = c.width; el.height = c.height; el.getContext('2d').drawImage(c, 0, 0); }

  // ---------- drawing pad ----------
  function clearPad() { const g = $('padCanvas').getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 560, 260); drew = false; }
  function setupPad() {
    const c = $('padCanvas'), g = c.getContext('2d');
    const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); stroke = at(e); g.fillStyle = state.paint; g.beginPath(); g.arc(stroke[0], stroke[1], 5, 0, 7); g.fill(); drew = true; };
    c.onpointermove = e => {
      if (!stroke) return; const p = at(e);
      g.strokeStyle = state.paint; g.lineWidth = 10; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.moveTo(stroke[0], stroke[1]); g.lineTo(p[0], p[1]); g.stroke(); stroke = p;
    };
    c.onpointerup = c.onpointercancel = () => { stroke = null; };
    $('padClear').onclick = clearPad;
    $('padPhoto').onchange = e => {   // a photo chosen on this device, fitted inside the pad
      const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      const url = URL.createObjectURL(f), im = new Image();
      im.onload = () => { clearPad(); const k = Math.min(560 / im.width, 260 / im.height), w = im.width * k, h = im.height * k; g.drawImage(im, (560 - w) / 2, (260 - h) / 2, w, h); drew = true; URL.revokeObjectURL(url); };
      im.src = url;
    };
    $('padDone').onclick = () => { if (drew) askGrownUp(trimmed()); };
  }
  // The drawing cut to what was drawn, at most 360 pixels wide, so it is small enough to keep.
  function trimmed() {
    const c = $('padCanvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (x1 < x0) { x0 = 0; y0 = 0; x1 = c.width - 1; y1 = c.height - 1; }
    x0 = Math.max(0, x0 - 8); y0 = Math.max(0, y0 - 8); x1 = Math.min(c.width - 1, x1 + 8); y1 = Math.min(c.height - 1, y1 + 8);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, 360 / w), o = document.createElement('canvas');
    o.width = Math.round(w * k); o.height = Math.round(h * k); o.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, o.width, o.height);
    return o.toDataURL('image/png');
  }

  // ---------- grown-up check: hold the button for two seconds ----------
  let pending = null, holdT = null;
  function askGrownUp(url) { pending = url; $('gateImg').src = url; $('gate').style.display = 'flex'; }
  function setupGate() {
    const btn = $('hold'), bar = btn.querySelector('i');
    const stop = () => { clearTimeout(holdT); holdT = null; bar.style.transition = 'none'; bar.style.width = '0'; };
    btn.onpointerdown = e => {
      e.preventDefault(); stop(); requestAnimationFrame(() => { bar.style.transition = 'width 2s linear'; bar.style.width = '100%'; });
      holdT = setTimeout(() => {
        stop(); $('gate').style.display = 'none';
        if (Cars.saveDrawing(pending)) { state.shape = 'draw'; Cars.save(state); }
        pending = null; padOpen = false; render();
      }, 2000);
    };
    btn.onpointerup = btn.onpointerleave = btn.onpointercancel = stop;
    btn.oncontextmenu = e => e.preventDefault();
    $('gateNo').onclick = () => { stop(); pending = null; $('gate').style.display = 'none'; };
  }
  return { show };
})();

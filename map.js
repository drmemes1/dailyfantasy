// map.js: draws the storybook world around the car.
// Tier 1: MapLibre GL (3D cottages, forests, enchanted water), heading-up and slow.
// Tier 2: a flat storybook drawing (trees, waves, cottages) on a 2D canvas, for cars whose graphics cannot run tier 1.
// The side-view scene in index.html is the last fallback when there is no location at all.
// Nobody touches this map: it has no buttons, and it only moves slowly with the car.
const WorldMap = (() => {
  let world, el, tier = null, map = null, canvas = null, chest = null, chestEl = null, trail = [], steps = [];
  let bear = 0, zoom = 16, target = null, view = null, lastDraw = 0, why = '', pinImg = null;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const pal = () => world.palette[dark.matches ? 'night' : 'day'];
  const ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

  // Can this device run the 3D map? Only a missing WebGL or a pure software renderer sends us to 2D.
  function webgl() {
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, why: 'no WebGL' };
      const e = gl.getExtension('WEBGL_debug_renderer_info'), r = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      if (/swiftshader|llvmpipe|softpipe|software/i.test(r)) return { ok: false, why: 'software graphics only' };
      return { ok: true, why: '' };
    } catch (e) { return { ok: false, why: 'WebGL error' }; }
  }
  // If the 3D map breaks while running, carry on with the 2D drawing.
  function fallback(reason) {
    why = reason; tier = '2d';
    if (chestEl) { chestEl.remove(); chestEl = null; }
    if (map) { try { map.remove(); } catch (e) {} map = null; }
    el.innerHTML = '';
  }
  const load = (tag, attrs) => new Promise((ok, no) => { const s = Object.assign(document.createElement(tag), attrs); s.onload = ok; s.onerror = no; document.head.appendChild(s); });

  // Decide which drawing to use. force: 'gl', '2d' or 'side' (from ?map= for testing).
  async function init(element, w, force) {
    el = element; world = w;
    if (force === 'side') return (tier = null);
    const gl = webgl();
    if (force === '2d') why = 'chosen in the address';
    else if (!gl.ok && force !== 'gl') why = gl.why;
    else {
      try {
        await Promise.all([load('script', { src: 'vendor/maplibre-gl.js' }), load('link', { rel: 'stylesheet', href: 'vendor/maplibre-gl.css' })]);
        maplibregl.addProtocol('trt', async p => { const [z, x, y] = p.url.slice(6).split('/').map(Number); return { data: await Tiles.raw(z, x, y) }; });
        return (tier = 'gl');
      } catch (e) { why = '3D map did not load'; }
    }
    return (tier = '2d');
  }

  // ---------- MapLibre style built from world.json ----------
  function pattern(kind, p) {
    const s = 32, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
    if (kind === 'trees') {
      g.fillStyle = p.forest; g.fillRect(0, 0, s, s); g.fillStyle = p.tree;
      for (const [x, y, r] of [[8, 9, 5], [24, 23, 6], [23, 6, 3.5], [6, 25, 4]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    } else {
      g.fillStyle = p.water; g.fillRect(0, 0, s, s); g.strokeStyle = p.sparkle; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath();
      g.moveTo(4, 10); g.quadraticCurveTo(8, 7, 12, 10); g.moveTo(19, 25); g.quadraticCurveTo(23, 22, 27, 25); g.stroke();
    }
    return c;
  }
  const patternData = (kind, p) => pattern(kind, p).getContext('2d').getImageData(0, 0, 32, 32);
  function style() {
    const p = pal(), mode = dark.matches ? 'night' : 'day', layers = [{ id: 'land', type: 'background', paint: { 'background-color': p.land } }];
    world.looks.forEach((L, n) => {
      const filter = ['all'];
      if (L.classes) filter.push(['in', ['get', 'class'], ['literal', L.classes]]);
      if (L.layer === 'transportation') filter.push(['!=', ['get', 'brunnel'], 'tunnel']);
      const base = { source: 'osm', 'source-layer': L.layer, filter };
      if (L.layer === 'building') {
        const h = ['coalesce', ['get', 'render_height'], 5];
        layers.push({ ...base, id: 'look' + n, type: 'fill-extrusion', minzoom: 14, paint: {
          'fill-extrusion-color': ['case', ['>=', h, L.tallMeters || 25], p[L.tallBecomes] || p.castle,
            ['match', ['%', ['round', ['*', h, 7]], 3], 0, p.cottage1, 1, p.cottage2, p.cottage3]],
          'fill-extrusion-height': ['min', h, 40], 'fill-extrusion-base': ['min', ['coalesce', ['get', 'render_min_height'], 0], 40], 'fill-extrusion-opacity': 0.95 } });
      } else if (L.line) {
        const w = L.width || 1, width = k => ['interpolate', ['exponential', 1.6], ['zoom'], 12, 0.5 * w * k, 15, 4 * w * k, 18, 22 * w * k];
        if (L.edge) layers.push({ ...base, id: 'edge' + n, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p[L.edge], 'line-width': width(1.35) } });
        layers.push({ ...base, id: 'look' + n, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p[L.becomes], 'line-width': width(1) } });
      } else if (L.becomes === 'forest' || L.becomes === 'water') {
        layers.push({ ...base, id: 'look' + n, type: 'fill', paint: { 'fill-pattern': (L.becomes === 'forest' ? 'trees-' : 'waves-') + mode } });
      } else {
        layers.push({ ...base, id: 'look' + n, type: 'fill', paint: { 'fill-color': p[L.becomes] || p.meadow } });
      }
    });
    layers.push({ id: 'steps', type: 'line', source: 'steps', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.footsteps, 'line-width': 5, 'line-opacity': 0.7, 'line-dasharray': [0.1, 2] } });
    layers.push({ id: 'trail-glow', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.magicGlow, 'line-width': 16, 'line-blur': 6, 'line-opacity': 0.8 } });
    layers.push({ id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p.magic, 'line-width': 6 } });
    const line = c => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.length > 1 ? c : [] } } });
    return {
      version: 8,
      sources: { osm: { type: 'vector', tiles: ['trt://{z}/{x}/{y}'], maxzoom: 14, attribution: ATTR }, trail: line(trail), steps: line(steps) },
      sky: { 'sky-color': p.sky, 'horizon-color': p.sky, 'fog-color': p.sky, 'sky-horizon-blend': 0.8, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85 },
      layers
    };
  }
  function makeGL(lat, lon) {
    try {
      map = new maplibregl.Map({
        container: el, style: style(), center: [lon, lat], zoom, pitch: 55, bearing: bear, interactive: false, fadeDuration: 0,
        attributionControl: { compact: false }, pixelRatio: Math.min(devicePixelRatio || 1, 1.5), maxPitch: 60
      });
    } catch (e) { return fallback('3D map could not start'); }
    map.on('webglcontextlost', () => fallback('3D map lost its graphics'));
    map.on('styleimagemissing', e => { const [kind, mode] = e.id.split('-'); if (kind === 'trees' || kind === 'waves') map.addImage(e.id, patternData(kind, world.palette[mode] || pal())); });
    dark.addEventListener('change', () => map.setStyle(style()));
  }
  function setLine(id, coords) { if (map && map.getSource(id)) map.getSource(id).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.length > 1 ? coords : [] } }); }

  // ---------- the treasure pin ----------
  function pinElement(place) {
    const d = document.createElement('div'); d.className = 'pin';
    d.innerHTML = '<div class="pin-glow"></div><svg viewBox="0 0 64 74" width="64" height="74"><path d="M32 72 L20 52 A28 28 0 1 1 44 52 Z" fill="#f6c453" stroke="#c98a1e" stroke-width="3"/><circle cx="32" cy="30" r="21" fill="#fff4d6"/><rect x="19" y="27" width="26" height="15" rx="3" fill="#b9792f"/><path d="M19 29 a13 9 0 0 1 26 0 z" fill="#d79a45"/><rect x="29" y="28" width="6" height="7" rx="1.5" fill="#f4dc8a"/></svg>' +
      (place && world.places[place] ? '<div class="pin-name"></div>' : '');
    const n = d.querySelector('.pin-name'); if (n) n.textContent = world.places[place].name;
    return d;
  }
  function setTreasure(spot) {
    chest = spot; trail = spot ? spot.trail.slice() : [];
    if (tier === 'gl' && map) {
      if (chestEl) { chestEl.remove(); chestEl = null; }
      if (spot) chestEl = new maplibregl.Marker({ element: pinElement(spot.place), anchor: 'bottom' }).setLngLat([spot.lon, spot.lat]).addTo(map);
      setLine('trail', trail);
    }
  }

  // ---------- follow the car ----------
  function follow(lat, lon, heading, mph) {
    if (!tier) return;
    if (heading != null) { const d = ((heading - bear + 540) % 360) - 180; if (Math.abs(d) > 3) bear = (bear + Math.max(-20, Math.min(20, d)) + 360) % 360; }
    zoom += ((mph < 20 ? 16.6 : mph < 45 ? 16 : 15.3) - zoom) * 0.15;
    const last = steps[steps.length - 1];
    if (!last || Math.hypot((last[0] - lon) * Math.cos(lat * Math.PI / 180), last[1] - lat) > 0.0001) { steps.push([lon, lat]); if (steps.length > 400) steps.shift(); }
    if (trail.length > 1) {   // drop the part of the trail the car has already driven
      let bi = 0, bd = 1 / 0; for (let i = 0; i < Math.min(trail.length - 1, 60); i++) { const d = Math.hypot((trail[i][0] - lon) * Math.cos(lat * Math.PI / 180), trail[i][1] - lat); if (d < bd) { bd = d; bi = i; } }
      trail = [[lon, lat], ...trail.slice(bi + 1)];
    }
    target = { lat, lon };
    if (tier === 'gl' && !map) makeGL(lat, lon);
    if (tier === 'gl') {
      const h = el.clientHeight || 600;
      map.easeTo({ center: [lon, lat], bearing: bear, zoom, pitch: 55, padding: { top: h * 0.16, bottom: 0, left: 0, right: 0 }, duration: 1000, easing: t => t, essential: true });
      setLine('steps', steps); setLine('trail', trail);
    } else if (!canvas) start2D();
  }

  // ---------- 2D storybook fallback ----------
  function start2D() {
    canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%;display:block'; el.appendChild(canvas);
    const a = document.createElement('div'); a.className = 'attr'; a.innerHTML = ATTR; el.appendChild(a);
    pinImg = new Image(); pinImg.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 74" width="64" height="74"><path d="M32 72 L20 52 A28 28 0 1 1 44 52 Z" fill="#f6c453" stroke="#c98a1e" stroke-width="3"/><circle cx="32" cy="30" r="21" fill="#fff4d6"/><rect x="19" y="27" width="26" height="15" rx="3" fill="#b9792f"/><path d="M19 29 a13 9 0 0 1 26 0 z" fill="#d79a45"/><rect x="29" y="28" width="6" height="7" rx="1.5" fill="#f4dc8a"/></svg>');
    (function frame(t) { if (t - lastDraw > 66) { lastDraw = t; draw2D(); } requestAnimationFrame(frame); })(0);
  }
  function insideRings(rings, x, y) { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  // Shapes for one look on one tile, worked out once and kept (in tile units, 0 to 4096).
  function shapes(tile, n, L) {
    tile.shapes = tile.shapes || {}; if (tile.shapes[n]) return tile.shapes[n];
    const layer = tile.layers[L.layer], out = { main: new Path2D() };
    if (L.layer === 'building') out.parts = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    if (L.becomes === 'forest') { out.shadow = new Path2D(); out.crown = new Path2D(); out.shine = new Path2D(); }
    let k = 0, trees = 0;
    for (const f of (layer ? layer.features : [])) {
      if (L.classes && !L.classes.includes(f.props.class)) continue;
      if (L.layer === 'transportation' && f.props.brunnel === 'tunnel') continue;
      if (L.line ? f.type !== 2 : f.type !== 3) continue;
      const rings = f.geo(), p = new Path2D();
      for (const r of rings) { r.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); if (!L.line) p.closePath(); }
      out.main.addPath(p);
      if (out.parts) { const tall = (f.props.render_height || 0) >= (L.tallMeters || 25); out.parts[tall ? 3 : (k++ % 3)].addPath(p); }
      if (out.crown && trees < 2500) {          // scatter round storybook trees inside forests and parks
        let a = 1 / 0, b = 1 / 0, c = -1 / 0, d = -1 / 0; for (const r of rings) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
        for (let gx = Math.ceil(a / 70) * 70; gx < c; gx += 70) for (let gy = Math.ceil(b / 70) * 70; gy < d; gy += 70) {
          const h = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453, jx = (h - Math.floor(h)) * 50 - 25, jy = ((h * 7) - Math.floor(h * 7)) * 50 - 25, x = gx + jx, y = gy + jy, r = 14 + ((h * 3) - Math.floor(h * 3)) * 8;
          if (x < -40 || y < -40 || x > 4136 || y > 4136 || !insideRings(rings, x, y)) continue;
          out.shadow.moveTo(x + r * 1.25, y + r * 0.35); out.shadow.ellipse(x + r * 0.25, y + r * 0.35, r, r * 0.8, 0, 0, 7);
          out.crown.moveTo(x + r, y); out.crown.arc(x, y, r, 0, 7);
          out.shine.moveTo(x - r * 0.2, y - r * 0.3); out.shine.arc(x - r * 0.35, y - r * 0.3, r * 0.35, 0, 7);
          if (++trees >= 2500) break;
        }
      }
    }
    return (tile.shapes[n] = out);
  }
  function shade(hex, f) { const n = parseInt(hex.slice(1), 16), c = v => Math.max(0, Math.min(255, Math.round(v * f))); return '#' + ((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, '0'); }
  function draw2D() {
    if (!target || !canvas) return;
    const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(devicePixelRatio || 1, 1.5);
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const [tx, ty] = Tiles.toG(target.lat, target.lon), m = Tiles.metresPerG(target.lat);
    if (!view) view = { x: tx, y: ty, b: bear };
    view.x += (tx - view.x) * 0.08; view.y += (ty - view.y) * 0.08;
    view.b += ((((bear - view.b) % 360) + 540) % 360 - 180) * 0.08;
    const g = canvas.getContext('2d'), p = pal(), mode = dark.matches ? 'night' : 'day', s = h * m / 650 * dpr, ax = w / 2 * dpr, ay = h * 0.58 * dpr, rad = view.b * Math.PI / 180;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = p.land; g.fillRect(0, 0, canvas.width, canvas.height);
    const pats = (draw2D.pats = draw2D.pats || {}), pat = k => pats[k + mode] || (pats[k + mode] = g.createPattern(pattern(k, p), 'repeat'));
    const cx = Math.floor(view.x / 4096), cy = Math.floor(view.y / 4096);
    const tiles = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = Tiles.peek(cx + i, cy + j); if (t) tiles.push(t); }
    const place = t => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ax, ay); g.rotate(-rad); g.scale(s, s); g.translate(t.x * 4096 - view.x, t.y * 4096 - view.y); };
    const down = 4 * dpr / s, sx = -Math.sin(rad) * down, sy = Math.cos(rad) * down;   // "down the screen" in tile units, for shadows
    world.looks.forEach((L, n) => {
      for (const t of tiles) {
        g.save(); place(t); g.beginPath(); g.rect(0, 0, 4096, 4096); g.clip();   // each tile draws only its own square, so no seams
        const sh = shapes(t, n, L); g.lineCap = g.lineJoin = 'round';
        if (L.line) {
          const px = 7 * (L.width || 1) * dpr / s;
          if (L.edge) { g.strokeStyle = p[L.edge]; g.lineWidth = px * 1.4; g.stroke(sh.main); }
          g.strokeStyle = p[L.becomes]; g.lineWidth = px; g.stroke(sh.main);
        } else if (L.layer === 'building') {
          g.save(); g.translate(sx, sy); g.fillStyle = shade(p.cottage1, dark.matches ? 0.6 : 0.72); g.fill(sh.main); g.restore();
          [p.cottage1, p.cottage2, p.cottage3, p[L.tallBecomes] || p.castle].forEach((c, i) => { g.fillStyle = c; g.fill(sh.parts[i]); });
          g.strokeStyle = shade(p.cottage1, 0.8); g.lineWidth = 1 * dpr / s; g.stroke(sh.main);
        } else if (L.becomes === 'water') {
          g.fillStyle = pat('waves'); g.fill(sh.main, 'evenodd');
          g.strokeStyle = p.waterEdge; g.lineWidth = 3 * dpr / s; g.stroke(sh.main);
        } else if (L.becomes === 'forest') {
          g.fillStyle = p.forest; g.fill(sh.main, 'evenodd');
          g.fillStyle = shade(p.tree, 0.75); g.globalAlpha = 0.35; g.fill(sh.shadow); g.globalAlpha = 1;
          g.fillStyle = p.tree; g.fill(sh.crown); g.fillStyle = shade(p.tree, 1.18); g.fill(sh.shine);
        } else { g.fillStyle = p[L.becomes] || p.meadow; g.fill(sh.main, 'evenodd'); }
        g.restore();
      }
    });
    // footsteps, trail and treasure, in screen space
    const scr = ([lon, lat]) => { const [gx, gy] = Tiles.toG(lat, lon), dx = (gx - view.x) * s, dy = (gy - view.y) * s, r = -rad; return [ax + dx * Math.cos(r) - dy * Math.sin(r), ay + dx * Math.sin(r) + dy * Math.cos(r)]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.lineCap = g.lineJoin = 'round';
    const poly = (pts, color, width, dash, alpha) => { if (pts.length < 2) return; g.globalAlpha = alpha || 1; g.setLineDash(dash || []); g.strokeStyle = color; g.lineWidth = width * dpr; g.beginPath(); pts.map(scr).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; };
    poly(steps, p.footsteps, 6, [1, 12 * dpr], 0.8);
    poly(trail, p.magicGlow, 18, null, 0.8); poly(trail, p.magic, 7); poly(trail, '#ffffff', 2, null, 0.6);
    if (chest) {
      const [x, y] = scr([chest.lon, chest.lat]);
      const glow = g.createRadialGradient(x, y - 40 * dpr, 4, x, y - 40 * dpr, 46 * dpr); glow.addColorStop(0, '#ffe9a8cc'); glow.addColorStop(1, '#ffe9a800');
      g.fillStyle = glow; g.beginPath(); g.arc(x, y - 40 * dpr, 46 * dpr, 0, 7); g.fill();
      if (pinImg && pinImg.complete) g.drawImage(pinImg, x - 32 * dpr, y - 74 * dpr, 64 * dpr, 74 * dpr);
      const name = chest.place && world.places[chest.place] && world.places[chest.place].name;
      if (name) {
        g.font = 'bold ' + Math.round(17 * dpr) + 'px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
        const tw = g.measureText(name).width + 24 * dpr, bx = x - tw / 2, by = y - 112 * dpr, bh = 30 * dpr;
        g.fillStyle = dark.matches ? '#1f2335ee' : '#ffffffee'; g.beginPath(); g.roundRect ? g.roundRect(bx, by, tw, bh, 10 * dpr) : g.rect(bx, by, tw, bh); g.fill();
        g.fillStyle = dark.matches ? '#e8e6f6' : '#22263b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x, by + bh / 2);
      }
    }
  }

  return { init, follow, setTreasure, tier: () => tier, why: () => why, resize: () => map && map.resize() };
})();

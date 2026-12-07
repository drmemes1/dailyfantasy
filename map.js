// map.js: draws the storybook world around the car.
// Tier 1: MapLibre GL (3D cottages, forests, enchanted water), heading-up and slow.
// Tier 2: a plain 2D canvas drawing of nearby roads, water, parks and buildings, for cars with weak or no WebGL.
// The side-view scene in index.html is the last fallback when there is no location at all.
// Nobody touches this map: it has no buttons, and it only moves slowly with the car.
const WorldMap = (() => {
  let world, el, tier = null, map = null, canvas = null, chest = null, chestEl = null, trail = [], steps = [];
  let bear = 0, zoom = 16, target = null, view = null, lastDraw = 0;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const pal = () => world.palette[dark.matches ? 'night' : 'day'];
  const ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

  function goodWebGL() {
    try {
      const c = document.createElement('canvas'), o = { failIfMajorPerformanceCaveat: true };
      const gl = c.getContext('webgl2', o) || c.getContext('webgl', o); if (!gl) return false;
      const e = gl.getExtension('WEBGL_debug_renderer_info'), r = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '';
      return !/swiftshader|llvmpipe|software/i.test(r);
    } catch (e) { return false; }
  }
  const load = (tag, attrs) => new Promise((ok, no) => { const s = Object.assign(document.createElement(tag), attrs); s.onload = ok; s.onerror = no; document.head.appendChild(s); });

  // Decide which drawing to use. force: 'gl', '2d' or 'side' (from ?map= for testing).
  async function init(element, w, force) {
    el = element; world = w;
    if (force === 'side') return (tier = null);
    if (force !== '2d' && (force === 'gl' || goodWebGL())) {
      try {
        await Promise.all([load('script', { src: 'vendor/maplibre-gl.js' }), load('link', { rel: 'stylesheet', href: 'vendor/maplibre-gl.css' })]);
        maplibregl.addProtocol('trt', async p => { const [z, x, y] = p.url.slice(6).split('/').map(Number); return { data: await Tiles.raw(z, x, y) }; });
        return (tier = 'gl');
      } catch (e) { /* fall through to 2D */ }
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
    return g.getImageData(0, 0, s, s);
  }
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
    map = new maplibregl.Map({
      container: el, style: style(), center: [lon, lat], zoom, pitch: 55, bearing: bear, interactive: false, fadeDuration: 0,
      attributionControl: { compact: false }, pixelRatio: Math.min(devicePixelRatio || 1, 1.5), maxPitch: 60
    });
    map.on('styleimagemissing', e => { const [kind, mode] = e.id.split('-'); if (kind === 'trees' || kind === 'waves') map.addImage(e.id, pattern(kind, world.palette[mode] || pal())); });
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
    if (tier === 'gl') {
      if (!map) makeGL(lat, lon);
      const h = el.clientHeight || 600;
      map.easeTo({ center: [lon, lat], bearing: bear, zoom, pitch: 55, padding: { top: h * 0.16, bottom: 0, left: 0, right: 0 }, duration: 1000, easing: t => t, essential: true });
      setLine('steps', steps); setLine('trail', trail);
    } else if (!canvas) start2D();
  }

  // ---------- 2D canvas fallback ----------
  function start2D() {
    canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%;display:block'; el.appendChild(canvas);
    const a = document.createElement('div'); a.className = 'attr'; a.innerHTML = ATTR; el.appendChild(a);
    (function frame(t) { if (t - lastDraw > 66) { lastDraw = t; draw2D(); } requestAnimationFrame(frame); })(0);
  }
  function paths(tile, n, L) {
    tile.paths = tile.paths || {}; if (tile.paths[n]) return tile.paths[n];
    const p = new Path2D(), layer = tile.layers[L.layer];
    for (const f of (layer ? layer.features : [])) {
      if (L.classes && !L.classes.includes(f.props.class)) continue;
      if (L.layer === 'transportation' && f.props.brunnel === 'tunnel') continue;
      if (L.line ? f.type !== 2 : f.type !== 3) continue;
      for (const r of f.geo()) { r.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); if (!L.line) p.closePath(); }
    }
    return (tile.paths[n] = p);
  }
  function draw2D() {
    if (!target || !canvas) return;
    const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(devicePixelRatio || 1, 1.5);
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const [tx, ty] = Tiles.toG(target.lat, target.lon), m = Tiles.metresPerG(target.lat);
    if (!view) view = { x: tx, y: ty, b: bear };
    view.x += (tx - view.x) * 0.08; view.y += (ty - view.y) * 0.08;
    view.b += ((((bear - view.b) % 360) + 540) % 360 - 180) * 0.08;
    const g = canvas.getContext('2d'), p = pal(), s = h * m / 650 * dpr, ax = w / 2 * dpr, ay = h * 0.58 * dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = p.land; g.fillRect(0, 0, canvas.width, canvas.height);
    const cx = Math.floor(view.x / 4096), cy = Math.floor(view.y / 4096);
    const tiles = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = Tiles.peek(cx + i, cy + j); if (t) tiles.push(t); }
    world.looks.forEach((L, n) => {
      for (const t of tiles) {
        g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ax, ay); g.rotate(-view.b * Math.PI / 180); g.scale(s, s); g.translate(t.x * 4096 - view.x, t.y * 4096 - view.y);
        const path = paths(t, n, L);
        if (L.line) {
          g.lineCap = g.lineJoin = 'round';
          const px = 7 * (L.width || 1) * dpr / s;
          if (L.edge) { g.strokeStyle = p[L.edge]; g.lineWidth = px * 1.35; g.stroke(path); }
          g.strokeStyle = p[L.becomes]; g.lineWidth = px; g.stroke(path);
        } else { g.fillStyle = L.layer === 'building' ? p.cottage1 : p[L.becomes] || p.meadow; g.fill(path, 'evenodd'); }
      }
    });
    // footsteps, trail and treasure, in screen space
    const scr = ([lon, lat]) => { const [gx, gy] = Tiles.toG(lat, lon), dx = (gx - view.x) * s, dy = (gy - view.y) * s, r = -view.b * Math.PI / 180; return [ax + dx * Math.cos(r) - dy * Math.sin(r), ay + dx * Math.sin(r) + dy * Math.cos(r)]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.lineCap = g.lineJoin = 'round';
    const poly = (pts, color, width, dash) => { if (pts.length < 2) return; g.setLineDash(dash || []); g.strokeStyle = color; g.lineWidth = width * dpr; g.beginPath(); pts.map(scr).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.setLineDash([]); };
    poly(steps, p.footsteps, 5, [1, 10 * dpr]);
    poly(trail, p.magicGlow, 14); poly(trail, p.magic, 6);
    if (chest) { const [x, y] = scr([chest.lon, chest.lat]); g.fillStyle = '#f6c453'; g.strokeStyle = '#c98a1e'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(x, y - 22 * dpr, 18 * dpr, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#b9792f'; g.fillRect(x - 10 * dpr, y - 26 * dpr, 20 * dpr, 12 * dpr); }
  }

  return { init, follow, setTreasure, tier: () => tier, resize: () => map && map.resize() };
})();

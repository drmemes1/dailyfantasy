// map.js: draws the storybook world around the car.
// It is a 3D MapLibre GL map (cottages, forests, enchanted water), heading-up and slow. There is no other drawing:
// if a screen cannot show it, index.html shows a short note from Juniper instead and the game carries on by voice.
// Nobody touches this map: it has no buttons, and it only moves slowly with the car.
const WorldMap = (() => {
  let world, el, tier = null, map = null, chest = null, chestEl = null, trail = [], steps = [];
  let bear = 0, zoom = 16, why = '';
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const pal = () => world.palette[dark.matches ? 'night' : 'day'];
  const ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

  // Can this screen draw the 3D map at all?
  function hasWebGL() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
  }
  // If the map breaks while running, stop it; the game carries on by voice.
  function fallback(reason) {
    why = reason; tier = null;
    if (chestEl) { chestEl.remove(); chestEl = null; }
    if (map) { try { map.remove(); } catch (e) {} map = null; }
    el.innerHTML = '';
  }
  const load = (tag, attrs) => new Promise((ok, no) => { const s = Object.assign(document.createElement(tag), attrs); s.onload = ok; s.onerror = no; document.head.appendChild(s); });

  // Load the map library. Returns 'gl', or null with the reason in why().
  async function init(element, w) {
    el = element; world = w;
    if (!hasWebGL()) { why = 'this screen cannot draw 3D maps'; return (tier = null); }
    try {
      await Promise.all([load('script', { src: 'vendor/maplibre-gl.js' }), load('link', { rel: 'stylesheet', href: 'vendor/maplibre-gl.css' })]);
      maplibregl.addProtocol('trt', async p => { const [z, x, y] = p.url.slice(6).split('/').map(Number); return { data: await Tiles.raw(z, x, y) }; });
      return (tier = 'gl');
    } catch (e) { why = 'the map did not load'; return (tier = null); }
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
    } catch (e) { return fallback('the map could not start'); }
    map.on('webglcontextlost', () => fallback('the map stopped'));
    if (window.ResizeObserver) new ResizeObserver(() => map && map.resize()).observe(el);   // keep the map sized to the screen, e.g. when a phone turns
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
    if (tier === 'gl' && !map && el.clientWidth > 0) makeGL(lat, lon);   // only once the map area is on screen, so it gets the right size
    if (tier === 'gl' && map) {
      const h = el.clientHeight || 600;
      map.easeTo({ center: [lon, lat], bearing: bear, zoom, pitch: 55, padding: { top: h * 0.16, bottom: 0, left: 0, right: 0 }, duration: 1000, easing: t => t, essential: true });
      setLine('steps', steps); setLine('trail', trail);
    }
  }

  return { init, follow, setTreasure, tier: () => tier, why: () => why, resize: () => map && map.resize() };
})();

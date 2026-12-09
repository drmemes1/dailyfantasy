// map.js: draws the storybook world around the car.
// It is a gently tilted MapLibre GL map (cottages, parks, calm water), heading-up and slow. There is no other drawing:
// if a screen cannot show it, index.html shows a short note from Juniper instead and the game carries on by voice.
// Nobody touches this map: it has no buttons, and it only moves slowly with the car.
const WorldMap = (() => {
  let world, el, tier = null, map = null, chest = null, chestEl = null, trail = [];
  let bear = 0, zoom = 16, why = '', simple = false, landmarkPack = null;
  const PITCH = 40;   // a gentle tilt: you can see what is ahead, but shapes stay flat and calm
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const pal = () => world.palette[dark.matches ? 'night' : 'day'];
  // The sharper map (flag map_style_v2) is mapstyle.js, fetched only with the flag on; without it nothing here changes.
  const v2 = () => !!(window.GrooMapStyle && typeof Flags !== 'undefined' && Flags.on('map_style_v2'));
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
      const art = typeof Flags !== 'undefined' && Flags.on('landmark_art');   // landmark art (docs/LANDMARKS.md) lives in mapstyle.js too
      if (typeof Flags !== 'undefined' && (Flags.on('map_style_v2') || art)) await load('script', { src: 'mapstyle.js' }).catch(() => {});   // the first map if it fails
      if (art && window.GrooMapStyle) landmarkPack = GrooMapStyle.loadPack();   // kept for offline drives
      maplibregl.addProtocol('trt', async p => { const [z, x, y] = p.url.slice(6).split('/').map(Number); return { data: await Tiles.raw(z, x, y) }; });
      return (tier = 'gl');
    } catch (e) { why = 'the map did not load'; return (tier = null); }
  }

  // ---------- MapLibre style built from world.json ----------
  function pattern(kind, p) {
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
    if (kind === 'trees') {   // a few round trees, well spaced
      g.fillStyle = p.forest; g.fillRect(0, 0, s, s); g.fillStyle = p.tree;
      for (const [x, y, r] of [[16, 18, 8], [46, 48, 9], [50, 14, 5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    } else {   // one soft white ripple per tile on calm water
      g.fillStyle = p.water; g.fillRect(0, 0, s, s); g.strokeStyle = p.sparkle; g.lineWidth = 2.5; g.lineCap = 'round'; g.beginPath();
      g.moveTo(10, 22); g.quadraticCurveTo(16, 17, 22, 22); g.quadraticCurveTo(28, 27, 34, 22); g.stroke();
    }
    return c;
  }
  const patternData = (kind, p) => pattern(kind, p).getContext('2d').getImageData(0, 0, 64, 64);
  // The simpler style (for slow screens) leaves out the looks and labels marked as detail.
  function style() {
    if (v2()) return GrooMapStyle.style({ world, mode: dark.matches ? 'night' : 'day', simple, attribution: ATTR, glyphs: new URL('vendor/glyphs/', location.href).href + '{fontstack}/{range}.pbf' });
    const p = pal(), mode = dark.matches ? 'night' : 'day', layers = [{ id: 'land', type: 'background', paint: { 'background-color': p.land } }];
    world.looks.forEach((L, n) => {
      if (simple && L.detail) return;
      const filter = ['all'];
      if (L.classes) filter.push(['in', ['get', 'class'], ['literal', L.classes]]);
      if (L.layer === 'transportation') filter.push(L.tunnel ? ['==', ['get', 'brunnel'], 'tunnel'] : ['!=', ['get', 'brunnel'], 'tunnel']);
      const base = { source: 'osm', 'source-layer': L.layer, filter };
      if (L.outline) {
        layers.push({ ...base, id: 'look' + n, type: 'line', paint: { 'line-color': p[L.becomes], 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 17, 2] } });
      } else if (L.layer === 'building') {
        const h = ['coalesce', ['get', 'render_height'], 5];
        layers.push({ ...base, id: 'look' + n, type: 'fill-extrusion', minzoom: 14, paint: {
          'fill-extrusion-color': ['case', ['>=', h, L.tallMeters || 25], p[L.tallBecomes] || p.castle,
            ['match', ['%', ['round', ['*', h, 7]], 3], 0, p.cottage1, 1, p.cottage2, p.cottage3]],
          'fill-extrusion-height': ['min', h, 40], 'fill-extrusion-base': ['min', ['coalesce', ['get', 'render_min_height'], 0], 40], 'fill-extrusion-opacity': 0.95 } });
      } else if (L.line) {
        const w = L.width || 1, width = k => ['interpolate', ['exponential', 1.6], ['zoom'], 12, 0.5 * w * k, 15, 4 * w * k, 18, 22 * w * k];
        if (L.edge) layers.push({ ...base, id: 'edge' + n, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': p[L.edge], 'line-width': width(1.35) } });
        const paint = { 'line-color': p[L.becomes] || p.trailEdge, 'line-width': width(1) };
        if (L.opacity) paint['line-opacity'] = L.opacity;
        if (L.dash) paint['line-dasharray'] = [2, 1.5];
        layers.push({ ...base, id: 'look' + n, type: 'line', layout: { 'line-cap': L.dash ? 'butt' : 'round', 'line-join': 'round' }, paint });
      } else if (L.becomes === 'forest' || L.becomes === 'water') {
        layers.push({ ...base, id: 'look' + n, type: 'fill', paint: { 'fill-pattern': (L.becomes === 'forest' ? 'trees-' : 'waves-') + mode } });
      } else {
        layers.push({ ...base, id: 'look' + n, type: 'fill', paint: { 'fill-color': p[L.becomes] || p.meadow } });
      }
    });
    // real names: few, well spaced, upright, in the game's own font (vendor/glyphs, made by tools/make_glyphs.py)
    (world.labels || []).forEach((L, n) => {
      if (simple && !L.simple) return;
      const filter = ['all', ['has', 'name']];
      if (L.classes) filter.push(['in', ['get', 'class'], ['literal', L.classes]]);
      const layout = { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']], 'text-font': ['Nunito Bold'], 'text-size': L.size || 14,
        'text-max-width': 9, 'text-padding': 24, 'text-pitch-alignment': 'viewport', 'text-letter-spacing': 0.02 };
      if (L.along) Object.assign(layout, { 'symbol-placement': 'line', 'symbol-spacing': 600, 'text-rotation-alignment': 'map', 'text-keep-upright': true });
      else layout['text-rotation-alignment'] = 'viewport';
      layers.push({ id: 'label' + n, type: 'symbol', source: 'osm', 'source-layer': L.layer, filter, minzoom: L.minzoom || 0, layout,
        paint: { 'text-color': p[L.color] || p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 2, 'text-halo-blur': 0.5 } });
    });
    return {
      version: 8,
      glyphs: new URL('vendor/glyphs/', location.href).href + '{fontstack}/{range}.pbf',
      sources: { osm: { type: 'vector', tiles: ['trt://{z}/{x}/{y}'], maxzoom: 14, attribution: ATTR } },
      sky: { 'sky-color': p.sky, 'horizon-color': p.sky, 'fog-color': p.sky, 'sky-horizon-blend': 0.8, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85 },
      layers
    };
  }
  function makeGL(lat, lon) {
    styleChoice = (window.GrooEngine && GrooEngine.saved.get('mapstyle')) || 'auto';   // no engine on the diagnostics page
    simple = styleChoice === 'simple';
    try {
      map = new maplibregl.Map({
        container: el, style: style(), center: [lon, lat], zoom, pitch: pitch(), bearing: bear, interactive: false, fadeDuration: 0,
        attributionControl: { compact: false }, pixelRatio: Math.min(devicePixelRatio || 1, v2() ? 2 : 1.5), maxPitch: 60
      });
    } catch (e) { return fallback('the map could not start'); }
    map.on('webglcontextlost', () => fallback('the map stopped'));
    if (window.ResizeObserver) new ResizeObserver(() => map && map.resize()).observe(el);   // keep the map sized to the screen, e.g. when a phone turns
    map.on('styleimagemissing', e => {
      if (v2() && e.id.startsWith('m2')) { const im = GrooMapStyle.image(e.id, world); if (im && !map.hasImage(e.id)) { const { data, ...o } = im; map.addImage(e.id, data, o); } return; }
      const [kind, mode] = e.id.split('-'); if (kind === 'trees' || kind === 'waves') map.addImage(e.id, patternData(kind, world.palette[mode] || pal())); });
    dark.addEventListener('change', () => map.setStyle(style()));
    if (v2()) GrooMapStyle.attach(map, { world, mode: () => (dark.matches ? 'night' : 'day'), simple: () => simple, game: document.getElementById('game'), car: document.getElementById('car') });
    if (landmarkPack && window.GrooMapStyle) landmarkPack.then(pack => pack && map && GrooMapStyle.attachLandmarks(map, { pack, mode: () => (dark.matches ? 'night' : 'day') }));
    requestAnimationFrame(countFrames);
  }
  function setLine(id, coords) { if (map && map.getSource(id)) map.getSource(id).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.length > 1 ? coords : [] } }); }

  // ---------- the treasure pin ----------
  function pinElement(place) {
    const d = document.createElement('div'); d.className = 'pin';
    d.innerHTML = '<div class="pin-dot"><svg viewBox="0 0 24 24"><use href="#i-chest"/></svg></div>' + (place && world.places[place] ? '<div class="pin-name"></div>' : '');
    const n = d.querySelector('.pin-name'); if (n) n.textContent = world.places[place].name;
    return d;
  }
  function setTreasure(spot) {
    chest = spot; trail = [];   // no line to the chest: a line looked like directions
    if (tier === 'gl' && map) {
      if (chestEl) { chestEl.remove(); chestEl = null; }
      if (spot) chestEl = new maplibregl.Marker({ element: pinElement(spot.place), anchor: 'bottom' }).setLngLat([spot.lon, spot.lat]).addTo(map);
      setLine('trail', trail);
    }
  }

  // ---------- things to spot beside the road: small calm sparkles, collected by driving past ----------
  const spotEls = new Map();
  function setSpots(list) {
    if (tier !== 'gl' || !map) return;
    const keep = new Set(list);
    for (const [s, m] of spotEls) if (!keep.has(s)) { m.remove(); spotEls.delete(s); }
    for (const s of list) if (!spotEls.has(s)) {
      const d = document.createElement('div'); d.className = 'spy';
      d.innerHTML = '<svg viewBox="0 0 40 40"><use href="#spark"/></svg>';
      spotEls.set(s, new maplibregl.Marker({ element: d, anchor: 'center' }).setLngLat([s.lon, s.lat]).addTo(map));
    }
  }

  // ---------- places with icons: a round icon and the real name; they respond to a tap only while parked (see index.html) ----------
  const poiEls = new Map();
  function setPois(list, onTap, typeOf) {
    if (tier !== 'gl' || !map) return;
    const keep = new Set(list);
    for (const [p, m] of poiEls) if (!keep.has(p)) { m.remove(); poiEls.delete(p); }
    for (const p of list) if (!poiEls.has(p)) {
      const t = typeOf(p.type); if (!t) continue;
      const d = document.createElement('div'); d.className = 'poi';
      d.innerHTML = '<div class="pd"><svg viewBox="0 0 24 24"><path></path></svg></div><div class="pn"></div>';
      d.querySelector('path').setAttribute('d', t.icon); d.querySelector('.pn').textContent = p.name || t.plain; if (t.nameOnMap && p.name) d.querySelector('.pn').remove();   // the map already labels it
      d.addEventListener('click', e => { e.stopPropagation(); onTap(p); });
      poiEls.set(p, new maplibregl.Marker({ element: d, anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map));
    }
  }

  // ---------- how smoothly the map draws: frames per second, measured while it runs ----------
  // If it stays under 20 for half a minute, the map switches to the simpler style. ?fps=1 shows the number on screen.
  const SHOW_FPS = new URLSearchParams(location.search).get('fps') === '1';
  let frames = 0, fpsT = performance.now(), slow = 0, fpsNow = null, styleChoice = 'auto';
  function countFrames() {
    frames++;
    const now = performance.now();
    if (now - fpsT >= 5000) {
      const f = frames * 1000 / (now - fpsT); frames = 0; fpsT = now;
      if (!document.hidden && map) {
        fpsNow = f;
        slow = f < (v2() ? 30 : 20) ? slow + 1 : 0;   // the sharper map gives up its tilt and raised buildings below 30
        if (slow >= 6 && !simple && styleChoice === 'auto') setSimple(true);
        if (SHOW_FPS) { let b = document.getElementById('fps'); if (!b) { b = document.createElement('div'); b.id = 'fps'; b.style.cssText = 'position:absolute;left:50%;top:12px;transform:translateX(-50%);z-index:9;background:#1f2440;color:#fff;font:800 18px Nunito,sans-serif;padding:6px 14px;border-radius:14px'; el.parentNode.appendChild(b); }
          b.textContent = Math.round(f) + ' frames a second · ' + (simple ? 'simple' : 'full') + ' map'; }
      }
    }
    requestAnimationFrame(countFrames);
  }
  function setSimple(on) { if (simple === on) return; simple = on; if (map) { map.setStyle(style()); if (v2()) map.easeTo({ pitch: pitch(), duration: 600 }); } }
  // The sharper map is flat when simple and while exploring (panned or zoomed out); the first map keeps its tilt.
  const pitch = () => (v2() && (simple || exploring) ? 0 : PITCH);

  // ---------- follow the car ----------
  // ---------- explore: only while parked, the map can be dragged and zoomed; it locks and follows the car again on the move ----------
  let exploring = false, youEl = null;
  function setExplore(on, car) {
    if (tier !== 'gl' || !map || exploring === on) return exploring;
    exploring = on;
    const hs = [map.dragPan, map.scrollZoom, map.touchZoomRotate, map.doubleClickZoom, map.keyboard];
    if (on) {
      hs.forEach(h => h && h.enable()); if (map.touchZoomRotate) map.touchZoomRotate.disableRotation(); map.dragRotate && map.dragRotate.disable();
      map.setMinZoom(12); map.setMaxZoom(18);
      if (v2()) map.easeTo({ pitch: 0, duration: 600 });
      if (car) {   // the car stays where it is on the map while the map moves
        const d = document.createElement('div'); d.className = 'you'; const i = new Image(); i.src = car.src; i.style.width = car.width + 'px'; d.appendChild(i);
        youEl = new maplibregl.Marker({ element: d, rotationAlignment: 'map', rotation: car.rotation }).setLngLat([car.lon, car.lat]).addTo(map);
      }
    } else {
      hs.forEach(h => h && h.disable());
      if (youEl) { youEl.remove(); youEl = null; }
    }
    el.classList.toggle('exploring', on);
    return on;
  }
  const zoomBy = d => { if (map && exploring) map.easeTo({ zoom: map.getZoom() + d, duration: 400 }); };
  const centre = () => { if (!map) return null; const c = map.getCenter(); return { lat: c.lat, lon: c.lng, zoom: map.getZoom() }; };

  function follow(lat, lon, heading, mph) {
    if (!tier || exploring) return;
    if (heading != null) { const d = ((heading - bear + 540) % 360) - 180; if (Math.abs(d) > 3) bear = (bear + Math.max(-20, Math.min(20, d)) + 360) % 360; }
    zoom += ((v2() ? (mph < 20 ? 17 : mph < 45 ? 16.6 : 16) : (mph < 20 ? 16.6 : mph < 45 ? 16 : 15.3)) - zoom) * 0.15;
    if (trail.length > 1) {   // drop the part of the trail the car has already driven
      let bi = 0, bd = 1 / 0; for (let i = 0; i < Math.min(trail.length - 1, 60); i++) { const d = Math.hypot((trail[i][0] - lon) * Math.cos(lat * Math.PI / 180), trail[i][1] - lat); if (d < bd) { bd = d; bi = i; } }
      trail = [[lon, lat], ...trail.slice(bi + 1)];
    }
    if (tier === 'gl' && !map && el.clientWidth > 0) makeGL(lat, lon);   // only once the map area is on screen, so it gets the right size
    if (tier === 'gl' && map) {
      const h = el.clientHeight || 600;
      map.easeTo({ center: [lon, lat], bearing: bear, zoom, pitch: pitch(), padding: { top: h * (v2() ? 0.36 : 0.16), bottom: 0, left: 0, right: 0 }, duration: 1000, easing: t => t, essential: true });   // v2: the car in the lower third
      setLine('trail', trail);
    }
  }

  // How far the car picture should turn from straight up: the map turns slowly towards the heading, the car shows the rest.
  const turn = heading => heading == null ? 0 : ((heading - bear + 540) % 360) - 180;
  const marker = (el, lat, lon) => map ? new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([lon, lat]).addTo(map) : null;
  return { init, follow, marker, setExplore, zoomBy, centre, exploring: () => exploring, onMove: f => map && map.on('moveend', f), setTreasure, setSpots, setPois, fps: () => fpsNow, simple: () => simple, setSimple, turn, tier: () => tier, why: () => why, resize: () => map && map.resize(),
    has: (layer, image) => !!(map && map.getLayer(layer) && (!image || map.hasImage(image))) };
})();

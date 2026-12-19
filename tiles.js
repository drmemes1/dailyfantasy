// tiles.js: map data for Groo.
// Fetches OpenStreetMap vector tiles from OpenFreeMap, keeps them in the browser's cache, decodes them without any
// library, follows the road the car is on, and picks treasure spots along it (bridges, water, parks, villages).
// Fetching a tile tells OpenFreeMap roughly where the car is. Nothing else leaves the device.
const Tiles = (() => {
  const TILEJSON = 'https://tiles.openfreemap.org/planet', Z = 14, CACHE = 'tr-tiles-1', MAX_CACHED = 2000;
  const KEEP = new Set(['water', 'waterway', 'park', 'landcover', 'transportation', 'building', 'place', 'poi', 'aerodrome_label', 'water_name', 'transportation_name']);
  const N = 4096 * 2 ** Z;            // size of the world in "G" units: z14 tile pixels at 4096 per tile
  const td = new TextDecoder();
  let ephemeral = false;
  let urlTmpl = null, world = null, places = null, puts = 0;
  const mem = new Map();               // "x/y" -> Promise of a decoded z14 tile

  // ---------- coordinates ----------
  const toG = (lat, lon) => { const s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * N, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N]; };
  const fromG = (gx, gy) => { const n = Math.PI - 2 * Math.PI * gy / N; return [Math.atan(Math.sinh(n)) * 180 / Math.PI, gx / N * 360 - 180]; };
  const metresPerG = lat => 40075016.686 * Math.cos(lat * Math.PI / 180) / N;

  // ---------- fetching with a cache and a timeout, so a slow connection never blocks the game ----------
  function timedFetch(url, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(url, { signal: c.signal, cache: ephemeral ? 'no-store' : 'default' }).finally(() => clearTimeout(t)); }
  async function template() {
    if (urlTmpl) return urlTmpl;
    try { urlTmpl = (await (await timedFetch(TILEJSON, 8000)).json()).tiles[0]; if (window.GrooEngine) GrooEngine.saved.set('tileurl', urlTmpl); }
    catch (e) { urlTmpl = window.GrooEngine && GrooEngine.saved.get('tileurl'); if (!urlTmpl) throw e; }
    return urlTmpl;
  }
  async function raw(z, x, y) {
    const url = (await template()).replace('{z}', z).replace('{x}', x).replace('{y}', y);
    let c = null;
    if (!ephemeral) try { c = await caches.open(CACHE); const hit = await c.match(url); if (hit) return await hit.arrayBuffer(); } catch (e) {}
    const r = await timedFetch(url, 10000);
    if (!r.ok) { if (r.status === 204 || r.status === 404) return new ArrayBuffer(0); throw new Error('tile ' + r.status); }
    const b = await r.arrayBuffer();
    if (c) c.put(url, new Response(b.slice(0))).then(() => { if (++puts % 50 === 0) trim(c); }).catch(() => {});
    return b;
  }
  async function trim(c) { const k = await c.keys(); for (let i = 0; i < k.length - MAX_CACHED; i++) await c.delete(k[i]); }

  // ---------- Mapbox Vector Tile decoding (a small protobuf reader) ----------
  function decode(buf) {
    const b = new Uint8Array(buf), dv = new DataView(buf); let p = 0;
    const varint = () => { let v = 0, s = 1, x; do { x = b[p++]; v += (x & 127) * s; s *= 128; } while (x & 128); return v; };
    const skip = w => { if (w === 0) varint(); else if (w === 1) p += 8; else if (w === 2) { const l = varint(); p += l; } else if (w === 5) p += 4; };
    const text = () => { const l = varint(), s = td.decode(b.subarray(p, p + l)); p += l; return s; };
    function value(end) {
      let v = null;
      while (p < end) {
        const t = varint(), f = t >> 3;
        if (f === 1) v = text();
        else if (f === 2) { v = dv.getFloat32(p, true); p += 4; }
        else if (f === 3) { v = dv.getFloat64(p, true); p += 8; }
        else if (f === 4 || f === 5) v = varint();
        else if (f === 6) { const n = varint(); v = n % 2 ? -(n + 1) / 2 : n / 2; }
        else if (f === 7) v = !!varint();
        else skip(t & 7);
      }
      p = end; return v;
    }
    function geometry(end, scale) {
      const rings = []; let x = 0, y = 0, cur = null;
      while (p < end) {
        const c = varint(), cmd = c & 7, n = c >> 3;
        if (cmd === 7) { if (cur && cur.length) cur.push(cur[0]); continue; }
        for (let i = 0; i < n; i++) {
          const dx = varint(), dy = varint();
          x += (dx >>> 1) ^ -(dx & 1); y += (dy >>> 1) ^ -(dy & 1);
          if (cmd === 1) { cur = []; rings.push(cur); }
          cur.push([x * scale, y * scale]);
        }
      }
      return rings;
    }
    function layer(end) {
      let name = '', ext = 4096; const keys = [], vals = [], spans = [];
      while (p < end) {
        const t = varint(), f = t >> 3;
        if (f === 1) name = text();
        else if (f === 2) { const l = varint(); spans.push([p, p + l]); p += l; }
        else if (f === 3) keys.push(text());
        else if (f === 4) { const l = varint(); vals.push(value(p + l)); }
        else if (f === 5) ext = varint();
        else skip(t & 7);
      }
      if (!KEEP.has(name)) return null;
      const scale = 4096 / ext;
      const features = spans.map(([s, e]) => {
        p = s; const f = { type: 0, props: {}, gs: 0, ge: 0 };
        while (p < e) {
          const t = varint(), k = t >> 3;
          if (k === 2) { const te = varint() + p; while (p < te) { const kk = keys[varint()]; f.props[kk] = vals[varint()]; } }
          else if (k === 3) f.type = varint();
          else if (k === 4) { const l = varint(); f.gs = p; f.ge = p + l; p += l; }
          else skip(t & 7);
        }
        // geometry is decoded only when something needs it, to keep old car computers quick
        f.geo = () => { if (!f._g) { p = f.gs; f._g = geometry(f.ge, scale); } return f._g; };
        return f;
      });
      return { name, features };
    }
    const layers = {};
    while (p < b.length) {
      const t = varint();
      if (t >> 3 === 3) { const l = varint(), end = p + l, L = layer(end); if (L) layers[L.name] = L; p = end; }
      else skip(t & 7);
    }
    return layers;
  }

  function get(x, y) {
    const k = x + '/' + y;
    if (!mem.has(k)) {
      const pr = raw(Z, x, y).then(b => ({ x, y, layers: b.byteLength ? decode(b) : {} }));
      pr.catch(() => mem.delete(k));        // a failed tile can be tried again later
      mem.set(k, pr);
      if (mem.size > 80) mem.delete(mem.keys().next().value);
    }
    return mem.get(k);
  }
  // A tile that is already decoded, or null. Used for drawing without waiting.
  const ready = {};
  function peek(x, y) { const k = x + '/' + y; if (!(k in ready)) { ready[k] = null; get(x, y).then(t => { ready[k] = t; }, () => { delete ready[k]; }); } return ready[k]; }

  // ---------- tile contents in world (G) coordinates, worked out once per tile ----------
  const toWorld = (t, ring) => ring.map(([x, y]) => [t.x * 4096 + x, t.y * 4096 + y]);
  function bbox(rings) { let a = 1 / 0, b = 1 / 0, c = -1 / 0, d = -1 / 0; for (const r of rings) for (const [x, y] of r) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; }
  function prepared(t) {
    if (t.prep) return t.prep;
    const L = t.layers, roadSet = new Set(world.roads), P = { lines: [], grid: new Map(), water: [], waterways: [], parks: [], woods: [], farms: [], towns: [] };
    for (const f of (L.transportation || { features: [] }).features) {
      if (f.type !== 2 || !roadSet.has(f.props.class) || f.props.brunnel === 'tunnel') continue;
      for (const r of f.geo()) {
        if (r.length < 2) continue;
        const line = { pts: toWorld(t, r), cls: f.props.class, bridge: f.props.brunnel === 'bridge', oneway: f.props.oneway || 0 };
        P.lines.push(line);
        for (let i = 0; i < line.pts.length - 1; i++) {
          const [ax, ay] = line.pts[i], [bx, by] = line.pts[i + 1];
          for (let cx = Math.floor(Math.min(ax, bx) / 256); cx <= Math.floor(Math.max(ax, bx) / 256); cx++)
            for (let cy = Math.floor(Math.min(ay, by) / 256); cy <= Math.floor(Math.max(ay, by) / 256); cy++) {
              const k = cx + ',' + cy; if (!P.grid.has(k)) P.grid.set(k, []); P.grid.get(k).push([line, i]);
            }
        }
      }
    }
    const polys = (layer, test, out) => { for (const f of ((L[layer] || {}).features || [])) if (f.type === 3 && test(f.props)) { const rings = f.geo().map(r => toWorld(t, r)); out.push({ rings, box: bbox(rings), cls: f.props.class }); } };
    polys('water', p => p.class !== 'swimming_pool' && !p.intermittent, P.water);   // a pool or a pond that is dry half the year is not a lake
    polys('park', () => true, P.parks);
    polys('landcover', p => p.class === 'wood' || p.class === 'forest', P.woods);
    polys('landcover', p => p.class === 'farmland', P.farms);
    for (const f of ((L.waterway || {}).features || [])) if (f.type === 2) for (const r of f.geo()) { const w = toWorld(t, r); w.name = nameOf(f.props); P.waterways.push(w); }
    for (const f of ((L.place || {}).features || [])) if (f.type === 1 && ['city', 'town', 'village', 'hamlet', 'suburb'].includes(f.props.class)) for (const r of f.geo()) { const p = toWorld(t, r)[0]; p.push(nameOf(f.props), f.props.class); P.towns.push(p); }
    // Landmarks for collectible cards: railway lines, road tunnels, castles and lookout points.
    P.rails = []; P.tunnels = []; P.marks = [];
    for (const f of (L.transportation || { features: [] }).features) {
      if (f.type !== 2) continue;
      if (f.props.class === 'rail' && f.props.brunnel !== 'tunnel') for (const r of f.geo()) P.rails.push(toWorld(t, r));
      else if (f.props.brunnel === 'tunnel' && roadSet.has(f.props.class)) for (const r of f.geo()) P.tunnels.push(toWorld(t, r));
    }
    for (const f of (L.poi || { features: [] }).features) {
      const c = f.props.class, sc = f.props.subclass;
      const kind = (c === 'castle' || sc === 'castle') && sc !== 'ruins' ? 'castle' : sc === 'viewpoint' || c === 'viewpoint' ? 'viewpoint' : null;
      if (kind && f.type === 1) for (const r of f.geo()) { const [x, y] = toWorld(t, r)[0]; P.marks.push({ kind, x, y }); }
    }
    for (const o of P.parks) o.name = o.name || null;
    (((L.park || {}).features) || []).filter(f => f.type === 3).forEach((f, i) => { if (P.parks[i]) P.parks[i].name = nameOf(f.props); });
    // places with icons (places.json): one point each, with its real name when the map has one
    P.pois = [];
    if (places) {
      const seen = new Set();
      for (const ty of places.types) for (const m of ty.match) for (const f of ((L[m.layer] || {}).features || [])) {
        if (m.where && !Object.entries(m.where).every(([k, vals]) => vals.includes(f.props[k]))) continue;
        if (m.nameHas && !(nameOf(f.props) || '').includes(m.nameHas)) continue;
        const rings = f.geo(); if (!rings.length || !rings[0].length) continue;
        let pt;
        if (f.type === 1) pt = rings[0][0];
        else { let best = rings[0]; for (const r of rings) if (r.length > best.length) best = r; pt = best[Math.floor(best.length / 2)]; }   // the middle of a line, or a point on an outline
        const [x, y] = toWorld(t, [pt])[0], name = ty.noName ? null : nameOf(f.props);   // noName: shops show their kind, never a business name
        const key = ty.id + '|' + (name || Math.round(x / 400) + ',' + Math.round(y / 400));   // a named bridge is many pieces of road: keep one per tile
        if (seen.has(key)) continue; seen.add(key);
        P.pois.push({ x, y, type: ty.id, name });
      }
    }
    return (t.prep = P);
  }

  // The best name for a map feature: English first, then the local name. Null if it has none.
  function nameOf(p) { const n = p['name:en'] || p.name_en || p.name || p['name:latin']; return typeof n === 'string' && n.trim() ? n.trim() : null; }

  // ---------- small geometry helpers ----------
  function inside(rings, x, y) { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)), qx = ax + t * dx, qy = ay + t * dy; return [Math.hypot(px - qx, py - qy), qx, qy]; }
  function nearLine(pts, x, y, r) { for (let i = 0; i < pts.length - 1; i++) if (segDist(x, y, ...pts[i], ...pts[i + 1])[0] < r) return true; return false; }
  const nearPoly = (o, x, y, r) => x > o.box[0] - r && x < o.box[2] + r && y > o.box[1] - r && y < o.box[3] + r && (inside(o.rings, x, y) || o.rings.some(ring => nearLine(ring, x, y, r)));

  // Tiles around the car and around a point ahead of it.
  function tilesFor(lat, lon, heading, metres) {
    const [gx, gy] = toG(lat, lon), m = metresPerG(lat), h = heading * Math.PI / 180;
    const ax = gx + Math.sin(h) * metres / m, ay = gy - Math.cos(h) * metres / m, keys = new Set();
    for (const [x, y] of [[gx, gy], [(gx + ax) / 2, (gy + ay) / 2], [ax, ay]]) { const tx = Math.floor(x / 4096), ty = Math.floor(y / 4096); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) keys.add((tx + i) + '/' + (ty + j)); }
    return [...keys].map(k => k.split('/').map(Number));
  }

  // Follow the road the car is on, straight ahead, for up to `metres`. Returns points [gx, gy, metresAlong, onBridge].
  async function roadAhead(lat, lon, heading, metres) {
    const tiles = (await Promise.allSettled(tilesFor(lat, lon, heading, metres).map(([x, y]) => get(x, y)))).filter(r => r.status === 'fulfilled').map(r => prepared(r.value));
    const m = metresPerG(lat), [cx, cy] = toG(lat, lon), h = heading * Math.PI / 180, hx = Math.sin(h), hy = -Math.cos(h);
    const near = (x, y, r) => { const out = [], seen = new Set(); for (let gx = Math.floor((x - r) / 256); gx <= Math.floor((x + r) / 256); gx++) for (let gy = Math.floor((y - r) / 256); gy <= Math.floor((y + r) / 256); gy++) for (const P of tiles) for (const e of P.grid.get(gx + ',' + gy) || []) if (!seen.has(e)) { seen.add(e); out.push(e); } return out; };
    // pick a starting segment: close to the car and pointing the way the car is going
    function choose(x, y, dx, dy, r, skip, cls) {
      let best = null, score = -1 / 0;
      for (const [line, i] of near(x, y, r)) {
        if (skip && skip.has(line)) continue;
        const [ax, ay] = line.pts[i], [bx, by] = line.pts[i + 1], [d, qx, qy] = segDist(x, y, ax, ay, bx, by);
        if (d > r) continue;
        const L = Math.hypot(bx - ax, by - ay) || 1, dot = ((bx - ax) * dx + (by - ay) * dy) / L;
        if (Math.abs(dot) < 0.5) continue;
        const dir = dot > 0 ? 1 : -1;
        if (line.oneway === 1 && dir < 0 || line.oneway === -1 && dir > 0) continue;          // never drive the wrong way
        if (dir > 0 && i === line.pts.length - 2 && Math.hypot(bx - qx, by - qy) * m < 1) continue; // a lane that ends right here
        if (dir < 0 && i === 0 && Math.hypot(ax - qx, ay - qy) * m < 1) continue;
        const s = Math.abs(dot) - d / r + (cls && line.cls === cls ? 0.3 : 0);
        if (s > score) { score = s; best = { line, i, dir, x: qx, y: qy }; }
      }
      return best;
    }
    let cur = choose(cx, cy, hx, hy, 40 / m);
    if (!cur) return null;
    const path = [[cur.x, cur.y, 0, cur.line.bridge]], visited = new Set([cur.line]);
    let { line, i, dir, x, y } = cur, len = 0, guard = 0, ux = hx, uy = hy;
    while (len * m < metres && guard++ < 2000) {
      const [tx, ty] = dir > 0 ? line.pts[i + 1] : line.pts[i];
      const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
      if (d > 1e-6) { ux = dx / d; uy = dy / d; len += d; x = tx; y = ty; path.push([x, y, len * m, line.bridge]); }
      i += dir;
      if (dir > 0 ? i >= line.pts.length - 1 : i < 0) {
        const nxt = choose(x, y, ux, uy, 20 / m, visited, line.cls);
        if (!nxt) break;
        ({ line, i, dir } = nxt); visited.add(line);
        len += Math.hypot(nxt.x - x, nxt.y - y); x = nxt.x; y = nxt.y; path.push([x, y, len * m, line.bridge]);
      }
    }
    return { path, tiles, m };
  }

  // What kind of place a point on the road is: bridge, river, lake, forest, park, farm, town, or null for plain road.
  function kindAt(tiles, x, y, m, br) {
    if (br) return 'bridge';
    const water = tiles.map(P => P.water.find(o => o.cls !== 'ocean' && nearPoly(o, x, y, 60 / m))).find(Boolean);
    if (water) return water.cls === 'river' ? 'river' : 'lake';
    if (tiles.some(P => P.waterways.some(w => nearLine(w, x, y, 40 / m)))) return 'river';
    if (tiles.some(P => P.woods.some(o => nearPoly(o, x, y, 30 / m)))) return 'forest';
    if (tiles.some(P => P.parks.some(o => nearPoly(o, x, y, 30 / m)))) return 'park';
    if (tiles.some(P => P.farms.some(o => nearPoly(o, x, y, 30 / m)))) return 'farm';
    if (tiles.some(P => P.towns.some(([tx, ty]) => Math.hypot(tx - x, ty - y) * m < 400))) return 'town';
    return null;
  }

  async function tilesAround(lat, lon) {
    const [gx, gy] = toG(lat, lon), tx = Math.floor(gx / 4096), ty = Math.floor(gy / 4096), keys = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) keys.push([tx + i, ty + j]);
    return (await Promise.allSettled(keys.map(([x, y]) => get(x, y)))).filter(r => r.status === 'fulfilled').map(r => prepared(r.value));
  }
  // The most interesting kind of place close to a point, with its real name when the map has one, and the nearest town.
  // { kind: 'bridge' | 'coast' | 'lake' | 'river' | 'forest' | 'park' | 'farm' | 'town' | null, name, town }
  // Mountains are not detected: OpenFreeMap's zoom-14 tiles carry no mountain peaks.
  async function describe(lat, lon) {
    const [gx, gy] = toG(lat, lon), m = metresPerG(lat), tiles = await tilesAround(lat, lon);
    const dist = (x, y) => Math.hypot(x - gx, y - gy) * m;
    const nearestPoi = (type, within) => { let b = null, bd = within; for (const P of tiles) for (const p of P.pois || []) if (p.type === type && p.name) { const d = dist(p.x, p.y); if (d < bd) { bd = d; b = p; } } return b && b.name; };
    let town = null, td = 6000; for (const P of tiles) for (const [x, y, n] of P.towns) if (n && dist(x, y) < td) { td = dist(x, y); town = n; }
    const out = (kind, name) => ({ kind, name: name || null, town });
    if (tiles.some(P => P.lines.some(l => l.bridge && nearLine(l.pts, gx, gy, 25 / m)))) return out('bridge', nearestPoi('bridge', 1500));
    const sea = tiles.map(P => P.water.find(o => o.cls === 'ocean' && nearPoly(o, gx, gy, 400 / m))).find(Boolean);
    if (sea) return out('coast', null);
    const water = tiles.map(P => P.water.find(o => o.cls !== 'ocean' && nearPoly(o, gx, gy, 300 / m))).find(Boolean);
    const river = tiles.map(P => P.waterways.find(w => nearLine(w, gx, gy, 250 / m))).find(Boolean);
    if (water && water.cls !== 'river') return out('lake', nearestPoi('lake', 2000));
    if (water || river) return out('river', river && river.name);
    if (tiles.some(P => P.woods.some(o => nearPoly(o, gx, gy, 200 / m)))) return out('forest', null);
    const park = tiles.map(P => P.parks.find(o => nearPoly(o, gx, gy, 200 / m))).find(Boolean);
    if (park) return out('park', park.name || nearestPoi('park', 400));
    if (tiles.some(P => P.farms.some(o => nearPoly(o, gx, gy, 200 / m)))) return out('farm', null);
    if (town && td < 2000) return out('town', town);
    return out(null, null);
  }
  // Landmarks close to a point, for collectible cards: some of 'railway', 'tunnel', 'castle', 'viewpoint'.
  const LANDMARK_METRES = { railway: 150, tunnel: 40, castle: 800, viewpoint: 400 };
  async function landmarks(lat, lon) {
    const [gx, gy] = toG(lat, lon), m = metresPerG(lat), tiles = await tilesAround(lat, lon), out = new Set();
    if (tiles.some(P => P.rails.some(l => nearLine(l, gx, gy, LANDMARK_METRES.railway / m)))) out.add('railway');
    if (tiles.some(P => P.tunnels.some(l => nearLine(l, gx, gy, LANDMARK_METRES.tunnel / m)))) out.add('tunnel');
    for (const P of tiles) for (const k of P.marks) if (Math.hypot(k.x - gx, k.y - gy) * m < LANDMARK_METRES[k.kind]) out.add(k.kind);
    return [...out];
  }
  const around = async (lat, lon) => (await describe(lat, lon)).kind;
  // Places with icons within `metres` of a point, nearest first: [{ lat, lon, type, name, metres }]
  async function poisNear(lat, lon, metres) {
    const [gx, gy] = toG(lat, lon), m = metresPerG(lat), out = [];
    for (const P of await tilesAround(lat, lon)) for (const p of P.pois || []) {
      const d = Math.hypot(p.x - gx, p.y - gy) * m;
      if (d <= metres) { const [la, lo] = fromG(p.x, p.y); out.push({ lat: la, lon: lo, type: p.type, name: p.name, metres: d }); }
    }
    return out.sort((a, b) => a.metres - b.metres);
  }

  // Things to spot beside the road the car is already on, up to `metres` ahead: one where each new kind of place starts.
  // They follow whatever road the family chose, so they never ask anyone to go somewhere else.
  // Keep the label that actually triggered this encounter, even if playback
  // waits for another question. Use only features in the already loaded tiles.
  function townAt(tiles,x,y,m) {
    let centre, best=400;
    for(const tile of tiles) for(const t of tile.towns){
      const d=Math.hypot(t[0]-x,t[1]-y)*m;
      if(d<best&&t[2]){best=d;centre=t;}
    }
    if(!centre)return null;
    const [cx,cy,name]=centre,[lat,lon]=fromG(cx,cy);
    const park=tiles.flatMap(t=>t.parks).find(p=>p.name&&nearPoly(p,cx,cy,600/m));
    const water=tiles.flatMap(t=>t.waterways).find(w=>w.name&&nearLine(w,cx,cy,700/m));
    return {name,lat,lon,park:park?.name,water:water?.name};
  }
  async function spotsAhead(lat, lon, heading, metres) {
    const ahead = await roadAhead(lat, lon, heading, metres);
    if (!ahead || ahead.path.length < 2) return [];
    const { path, tiles, m } = ahead, out = [];
    let prev = 'start';
    for (let k = 0; k < path.length - 1; k++) {
      const [ax, ay, a0, br] = path[k], [bx, by, a1] = path[k + 1], steps = Math.max(1, Math.ceil((a1 - a0) / 40));
      for (let s = 0; s < steps; s++) {
        const f = s / steps, x = ax + (bx - ax) * f, y = ay + (by - ay) * f, along = a0 + (a1 - a0) * f;
        const kind = kindAt(tiles, x, y, m, br);
        if (kind !== prev && kind && along > 120 && !(prev === 'start' && kind !== 'bridge')) {
          const [la, lo] = fromG(x, y); const spot = { lat: la, lon: lo, kind, along };
          if(kind==='town')spot.town=townAt(tiles,x,y,m);
          out.push(spot);
        }
        prev = kind;
      }
    }
    return out;
  }

  // Choose a treasure spot on the road ahead, about `target` metres away. Special places win over plain road.
  async function findSpot(lat, lon, heading, target, lastPlace) {
    const ahead = await roadAhead(lat, lon, heading, target + 900);
    if (!ahead || ahead.path.length < 2) return null;
    const { path, tiles, m } = ahead, lo = Math.max(150, target * 0.5), hi = target + 800;
    if (path[path.length - 1][2] < lo) return null;
    const rank = { bridge: 5, lake: 4, river: 4, forest: 3, park: 3, town: 2 };
    let best = null;
    for (let k = 0; k < path.length - 1; k++) {
      const [ax, ay, a0, br] = path[k], [bx, by, a1] = path[k + 1], steps = Math.max(1, Math.ceil((a1 - a0) / 25));
      for (let s = 0; s < steps; s++) {
        const f = s / steps, x = ax + (bx - ax) * f, y = ay + (by - ay) * f, along = a0 + (a1 - a0) * f;
        if (along < lo || along > hi) continue;
        let place = kindAt(tiles, x, y, m, br);
        if (place && world.places && !world.places[place]) place = null;
        const score = (rank[place] || 0) - Math.abs(along - target) / 400 - (place && place === lastPlace ? 2.5 : 0);
        if (!best || score > best.score) best = { score, x, y, along, place };
      }
    }
    if (!best) return null;
    const [la, lo2] = fromG(best.x, best.y);
    const trail = path.filter(p => p[2] < best.along).map(p => fromG(p[0], p[1]).reverse());
    trail.push([lo2, la]);
    return { lat: la, lon: lo2, place: best.place, metres: best.along, trail };   // trail is [lon, lat] pairs from the car to the spot
  }

  return { memoryOnly: () => { ephemeral = true; }, init: w => { world = w; }, raw, get, cached:(x,y)=>mem.get(x+'/' + y), peek, toG, fromG, metresPerG, roadAhead, findSpot, spotsAhead, around, describe, landmarks, poisNear, setPlaces: p => { places = p; }, Z };
})();

// Bridges for the sharper map. The map data draws a bridge with two carriageways (like the Golden Gate) as two lines a
// few metres apart, which would look like two bridges. This joins each bridge's pieces into whole lines, finds lines
// that run side by side within about 40 m, and makes one deck along their middle, as wide as both. A bridge with one
// line stays as it is. It runs on the device from the tiles already loaded; nothing is sent anywhere.

export interface Line { coords: [number, number][]; cls: string }
export interface BridgeFeature {
  type: 'Feature';
  properties: { class: string; sep17: number; merged: boolean; tower?: boolean; rot?: number };
  geometry: { type: 'LineString'; coordinates: [number, number][] } | { type: 'Point'; coordinates: [number, number] };
}
/** Bridges at least this long get one pair of towers; shorter ones (overpasses in town) get none. Landmark records
 *  (Stage 2) will put the towers where they really are. */
export const TOWER_BRIDGE = 300;

const NEAR = 40;   // metres: side by side closer than this is one bridge
const MAJOR = new Set(['motorway', 'trunk', 'primary']), MINOR = new Set(['secondary', 'tertiary', 'minor']);
const rank = (c: string) => (MAJOR.has(c) ? 2 : MINOR.has(c) ? 1 : 0);

type XY = [number, number];
/** Metres east and north of a reference point (accurate enough over a few kilometres). */
function projector(lat0: number) {
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  return { to: ([lon, lat]: [number, number]): XY => [lon * kx, lat * ky], from: ([x, y]: XY): [number, number] => [x / kx, y / ky] };
}

/** Joins pieces that share an end (tiles cut lines at their edges) and drops pieces seen twice. */
export function stitch(lines: Line[], lat0: number): Line[] {
  const P = projector(lat0), key = (c: [number, number]) => { const [x, y] = P.to(c); return Math.round(x * 2) + ',' + Math.round(y * 2); };
  const seen = new Set<string>(), edges: { a: string; b: string; ca: [number, number]; cb: [number, number]; cls: string }[] = [];
  for (const l of lines) for (let i = 1; i < l.coords.length; i++) {
    const a = key(l.coords[i - 1]), b = key(l.coords[i]); if (a === b) continue;
    const k = a < b ? a + '|' + b : b + '|' + a; if (seen.has(k)) continue; seen.add(k);
    edges.push({ a, b, ca: l.coords[i - 1], cb: l.coords[i], cls: l.cls });
  }
  const at = new Map<string, number[]>();
  edges.forEach((e, i) => { for (const n of [e.a, e.b]) { const l = at.get(n) || []; l.push(i); at.set(n, l); } });
  const used = new Set<number>(), out: Line[] = [];
  const walk = (start: number, from: string) => {   // follow edges through nodes with exactly two edges of the same class
    const e0 = edges[start], coords: [number, number][] = from === e0.a ? [e0.ca, e0.cb] : [e0.cb, e0.ca];
    used.add(start); let node = from === e0.a ? e0.b : e0.a;
    for (;;) {
      const next = (at.get(node) || []).filter(i => !used.has(i) && edges[i].cls === e0.cls);
      if ((at.get(node) || []).length !== 2 || next.length !== 1) break;
      const e = edges[next[0]]; used.add(next[0]);
      if (e.a === node) { coords.push(e.cb); node = e.b; } else { coords.push(e.ca); node = e.a; }
    }
    return coords;
  };
  for (let i = 0; i < edges.length; i++) {
    if (used.has(i)) continue;
    const e = edges[i], fwd = walk(i, e.a);
    // extend backwards from the start too
    const back: [number, number][] = [];
    let node = e.a;
    for (;;) {
      const next = (at.get(node) || []).filter(j => !used.has(j) && edges[j].cls === e.cls);
      if ((at.get(node) || []).length !== 2 || next.length !== 1) break;
      const f = edges[next[0]]; used.add(next[0]);
      if (f.a === node) { back.push(f.cb); node = f.b; } else { back.push(f.ca); node = f.a; }
    }
    out.push({ coords: [...back.reverse(), ...fwd], cls: e.cls });
  }
  return out;
}

// The nearest point on a line to a point, and how far away it is.
function nearest(p: XY, line: XY[]) {
  let best = { d: Infinity, q: p, dir: [0, 0] as XY };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L)) : 0;
    const q: XY = [ax + t * dx, ay + t * dy], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.d) best = { d, q, dir: [dx, dy] };
  }
  return best;
}
const len = (l: XY[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** Points every few metres along a line, so short and long segments count the same. */
function sample(l: XY[], step = 10): { p: XY; dir: XY }[] {
  const out: { p: XY; dir: XY }[] = [];
  for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1], [bx, by] = l[i], d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(d / step));
    for (let k = 0; k < n; k++) out.push({ p: [ax + (bx - ax) * k / n, ay + (by - ay) * k / n], dir: [bx - ax, by - ay] });
  }
  if (l.length) out.push({ p: l[l.length - 1], dir: out.length ? out[out.length - 1].dir : [1, 0] });
  return out;
}
const parallel = (a: XY, b: XY) => { const n = Math.hypot(...a) * Math.hypot(...b); return n > 0 && Math.abs((a[0] * b[0] + a[1] * b[1]) / n) > 0.94; };   // within about 20 degrees, either way

/** One pair of towers, a quarter and three quarters of the way along, each turned square across the deck. */
function towers(xy: XY[], props: BridgeFeature['properties'], from: (p: XY) => [number, number]): BridgeFeature[] {
  const total = len(xy); if (total < TOWER_BRIDGE) return [];
  const out: BridgeFeature[] = [];
  for (const f of [0.25, 0.75]) {
    let want = total * f;
    for (let i = 1; i < xy.length; i++) {
      const [ax, ay] = xy[i - 1], [bx, by] = xy[i], d = Math.hypot(bx - ax, by - ay);
      if (want <= d || i === xy.length - 1) {
        const t = d ? Math.min(1, want / d) : 0, bearing = Math.atan2(bx - ax, by - ay) * 180 / Math.PI;
        out.push({ type: 'Feature', properties: { ...props, tower: true, rot: Math.round(bearing + 90) }, geometry: { type: 'Point', coordinates: from([ax + (bx - ax) * t, ay + (by - ay) * t]) } });
        break;
      }
      want -= d;
    }
  }
  return out;
}

/**
 * The bridges to draw: one feature per bridge. Two lines side by side become one, along their middle, with sep17 the
 * gap between them in screen pixels at zoom 17 (so the deck can be drawn wide enough for both).
 */
export function bridgesFrom(lines: Line[], lat0: number): BridgeFeature[] {
  const P = projector(lat0), mpp17 = 40075016.686 * Math.cos(lat0 * Math.PI / 180) / (512 * 2 ** 17);
  const all = stitch(lines, lat0).map(l => ({ ...l, xy: l.coords.map(P.to) })).filter(l => l.xy.length > 1 && len(l.xy) > 5);
  all.sort((a, b) => len(b.xy) - len(a.xy));
  const taken = new Set<number>(), out: BridgeFeature[] = [];
  for (let i = 0; i < all.length; i++) {
    if (taken.has(i)) continue;
    const A = all[i], pts = sample(A.xy);
    let partner = -1, gap = 0;
    for (let j = i + 1; j < all.length && partner < 0; j++) {
      if (taken.has(j)) continue;
      const B = all[j], ds: number[] = [];
      let side = 0;
      for (const s of sample(B.xy)) {   // the shorter line must lie beside the longer one for most of its length
        const n = nearest(s.p, A.xy);
        if (n.d >= 2 && n.d <= NEAR && parallel(s.dir, n.dir)) { ds.push(n.d); side++; }
      }
      const total = sample(B.xy).length;
      if (side >= 3 && side / total >= 0.6) { partner = j; ds.sort((x, y) => x - y); gap = ds[Math.floor(ds.length / 2)]; }
    }
    if (partner < 0) {
      const props = { class: A.cls, sep17: 0, merged: false };
      out.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: A.coords } }, ...towers(A.xy, props, P.from));
      continue;
    }
    taken.add(partner);
    const B = all[partner];
    // The middle: each point of the longer line moved halfway towards the other, where the other is beside it.
    const mid: XY[] = [];
    for (const s of pts) { const n = nearest(s.p, B.xy); mid.push(n.d <= NEAR * 1.2 ? [(s.p[0] + n.q[0]) / 2, (s.p[1] + n.q[1]) / 2] : s.p); }
    const cls = rank(A.cls) >= rank(B.cls) ? A.cls : B.cls;
    const props = { class: cls, sep17: Math.round((gap / mpp17) * 10) / 10, merged: true };
    out.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: mid.map(P.from) } }, ...towers(mid, props, P.from));
  }
  return out;
}

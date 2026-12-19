// Where a map treasure's chest sits (docs/SURPRISES.md): beside a public road next to its place, on the place's side,
// somewhere a family could legally pull in. Never on a motorway, a trunk road, a slip road, a tunnel, a service road or
// track, a private road, or a dead end. A place with no such road close by gets no chest.
//
// Pure except roadsNear(), which reads the map tiles the page already has (tiles.js); nothing is fetched for it alone.

/** A road from the map: its points in world units (tiles.js "G" units) and its OpenMapTiles properties. */
export interface Line { pts: [number, number][]; props: Record<string, unknown>; tile: [number, number] }
export interface Spot { x: number; y: number; angle: number; metres: number }

/** Road classes a chest may sit beside (OpenMapTiles: 'minor' is residential and unclassified streets). */
export const ROADSIDE = ['primary', 'secondary', 'tertiary', 'minor'];
/** Classes that join up the network (a dead end is judged by these), not paths, tracks or railways. */
const DRIVABLE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']);
const PRIVATE = new Set(['no', 'private', 'destination', 'customers', 'delivery', 'permit']);

/** May a chest sit beside this road? */
export function allowed(p: Record<string, unknown>): boolean {
  if (!ROADSIDE.includes(String(p.class))) return false;
  if (p.ramp === 1 || p.ramp === true || p.expressway === 1 || p.expressway === true) return false;
  if (p.brunnel === 'tunnel') return false;
  if (PRIVATE.has(String(p.access ?? ''))) return false;
  return true;
}

const TILE = 4096;
/** Built once per scan: an index of the roads, and how many road ends and through-points meet at each point. */
export interface Roads { lines: Line[]; grid: Map<string, Array<[Line, number]>>; meet: Map<string, number>; m: number; cell: number }
const key = (x: number, y: number) => Math.round(x) + ',' + Math.round(y);
const ownTile = (l: Line, x: number, y: number) => x >= l.tile[0] * TILE && x < (l.tile[0] + 1) * TILE && y >= l.tile[1] * TILE && y < (l.tile[1] + 1) * TILE;

/** m: metres per world unit at this latitude. */
export function buildRoads(lines: Line[], m: number): Roads {
  const cell = 120 / m, grid = new Map<string, Array<[Line, number]>>(), meet = new Map<string, number>();
  const drive = lines.filter(l => DRIVABLE.has(String(l.props.class)) && l.pts.length > 1);
  for (const l of drive) l.pts.forEach(([x, y], i) => {
    if (!ownTile(l, x, y)) return;   // a tile's buffer repeats its neighbour's roads: count each point once
    const k = key(x, y); meet.set(k, (meet.get(k) ?? 0) + (i === 0 || i === l.pts.length - 1 ? 1 : 2));
  });
  for (const l of drive) {
    if (!allowed(l.props)) continue;
    for (let i = 0; i < l.pts.length - 1; i++) {
      const [ax, ay] = l.pts[i], [bx, by] = l.pts[i + 1];
      for (let cx = Math.floor(Math.min(ax, bx) / cell); cx <= Math.floor(Math.max(ax, bx) / cell); cx++)
        for (let cy = Math.floor(Math.min(ay, by) / cell); cy <= Math.floor(Math.max(ay, by) / cell); cy++) {
          const k = cx + ',' + cy; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push([l, i]);
        }
    }
  }
  return { lines: drive, grid, meet, m, cell };
}

/** Does the road lead somewhere both ways from point index i (a junction, or off the edge of the tiles we have)? */
export function throughRoad(r: Roads, line: Line, i: number): boolean {
  const ends = (x: number, y: number) => r.lines.filter(o => o !== line && [o.pts[0], o.pts[o.pts.length - 1]].some(p => Math.hypot(p[0] - x, p[1] - y) < 1.5));
  // Walks from point `at` of a line in one direction: true on reaching a junction, the edge of the tiles we have, or
  // 3 km of road; false when the road just stops.
  const way = (start: Line, at: number, dir: 1 | -1): boolean => {
    let l = start, j = at, walked = 0, hops = 0;
    const seen = new Set<Line>([l]);
    while (hops++ < 2000) {
      const [x, y] = l.pts[j];
      if (!ownTile(l, x, y)) return true;                 // off the tiles we have: assume it carries on
      if ((r.meet.get(key(x, y)) ?? 0) >= 3) return true; // a junction
      const last = dir > 0 ? j === l.pts.length - 1 : j === 0;
      if (last) {
        const next = ends(x, y).find(o => !seen.has(o));  // the same road carries on in another piece
        if (!next) return false;                          // the road just stops: a dead end
        seen.add(next); l = next;
        const atStart = Math.hypot(next.pts[0][0] - x, next.pts[0][1] - y) < 1.5;
        j = atStart ? 0 : next.pts.length - 1; dir = atStart ? 1 : -1;
      }
      const nj = j + dir;
      walked += Math.hypot(l.pts[nj][0] - l.pts[j][0], l.pts[nj][1] - l.pts[j][1]) * r.m;
      j = nj;
      if (walked > 3000) return true;                     // far enough: it goes somewhere
    }
    return true;
  };
  return way(line, i, -1) && way(line, i + 1, 1);
}

/** Where a chest for the place at (x, y) sits: the closest allowed through road within `within` metres, a few metres
 *  off its middle on the place's side, square to the road. null when there is none. */
export function roadside(r: Roads, x: number, y: number, within = 150, off = 9): Spot | null {
  const rad = within / r.m, seen = new Set<string>(), found: Array<{ d: number; l: Line; i: number; qx: number; qy: number }> = [];
  for (let cx = Math.floor((x - rad) / r.cell); cx <= Math.floor((x + rad) / r.cell); cx++)
    for (let cy = Math.floor((y - rad) / r.cell); cy <= Math.floor((y + rad) / r.cell); cy++)
      for (const [l, i] of r.grid.get(cx + ',' + cy) ?? []) {
        const k = r.lines.indexOf(l) + ':' + i; if (seen.has(k)) continue; seen.add(k);
        const [ax, ay] = l.pts[i], [bx, by] = l.pts[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
        const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)), qx = ax + f * dx, qy = ay + f * dy, d = Math.hypot(x - qx, y - qy) * r.m;
        if (d <= within) found.push({ d, l, i, qx, qy });
      }
  found.sort((a, b) => a.d - b.d);
  for (const c of found.slice(0, 6)) {
    if (!throughRoad(r, c.l, c.i)) continue;
    const [ax, ay] = c.l.pts[c.i], [bx, by] = c.l.pts[c.i + 1];
    const angle = (Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI + 360) % 360;   // world y grows southwards
    const toward = Math.hypot(x - c.qx, y - c.qy), k = toward > 1e-9 ? Math.min(off, c.d) / r.m / toward : 0;
    return { x: c.qx + (x - c.qx) * k, y: c.qy + (y - c.qy) * k, angle, metres: c.d };
  }
  return null;
}

/** The tiles.js handle the page has (window.Tiles). */
export interface TilesApi {
  cached?(x:number,y:number):ReturnType<TilesApi["get"]>|undefined;
  get(x: number, y: number): Promise<{ x: number; y: number; layers: Record<string, { features: Array<{ type: number; props: Record<string, unknown>; geo(): number[][][] }> }> }>;
  toG(lat: number, lon: number): [number, number];
  fromG(x: number, y: number): [number, number];
  metresPerG(lat: number): number;
}
/** The roads in the 3 × 3 map tiles around a point (the same tiles poisNear reads, so nothing new is fetched). */
export async function roadsNear(T: TilesApi, lat: number, lon: number): Promise<Roads> {
  const [gx, gy] = T.toG(lat, lon), tx = Math.floor(gx / TILE), ty = Math.floor(gy / TILE), want: Array<[number, number]> = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) want.push([tx + i, ty + j]);
  const tiles = (await Promise.allSettled(want.map(([x, y]) => T.get(x, y)))).flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
  const lines: Line[] = [];
  for (const t of tiles) for (const f of t.layers.transportation?.features ?? []) {
    if (f.type !== 2) continue;
    for (const ring of f.geo()) if (ring.length > 1) lines.push({ pts: ring.map(([x, y]) => [t.x * TILE + x, t.y * TILE + y] as [number, number]), props: f.props, tile: [t.x, t.y] });
  }
  return buildRoads(lines, T.metresPerG(lat));
}

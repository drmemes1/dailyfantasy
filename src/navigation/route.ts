// Standard directions use per-ride consent. Only live.ts can request automatic rerouting.
export type Point = [number, number]; // longitude, latitude
export type Destination = { label: string; point: Point };
type Maneuver = { type: string; modifier?: string; exit?: number };
type Step = { geometry: { coordinates: Point[] }; maneuver: Maneuver; name: string; duration: number };
type Segment = { a: Point; b: Point; length: number; at: number; step: number };
export type Route = {
  live?: import('./live').Live;
  spoken?: boolean; label: string; points: Point[]; segments: Segment[]; metres: number; seconds: number;
  steps: { at: number; instruction: string; seconds: number }[];
};
export const valid = (p: Point) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const last = new Map<string, number>();
async function read(url: URL, signal: AbortSignal) {
  // Queue a recent edit behind the provider limit. Superseded edits never leave this device.
  while(true){
    if(signal.aborted)throw Error('Cancelled');
    const delay=1100-performance.now()+(last.get(url.host)??-Infinity);
    if(delay<=0)break;
    await new Promise(resolve=>setTimeout(resolve,Math.ceil(delay)));
  }
  last.set(url.host, performance.now());
  const r = await fetch(url, { signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'origin', redirect: 'error' });
  if (!r.ok) throw Error('Lookup failed');
  return r.json();
}
export async function search(q: string, signal: AbortSignal): Promise<Destination[]> {
  const u = new URL('https://photon.komoot.io/api/');
  u.search = new URLSearchParams({ q, limit:'15', lang:'en' }).toString();
  const { features } = await read(u, signal);
  const seen=new Set<string>();
  return features.flatMap((f: { geometry: { coordinates: Point }; properties: Record<string,string> }) => {
    const p = f?.properties, point = f?.geometry?.coordinates;
    if(!p || !valid(point))return [];
    const label = [...new Set([p.name, [p.housenumber,p.street].filter(Boolean).join(' '), p.city || p.town || p.village, p.state, p.postcode, p.country].filter(Boolean))].join(', ');
    const key=label.toLowerCase();
    if(!label || seen.has(key))return [];
    seen.add(key);
    return [{label,point}];
  });
}
// Manual single lookup only. No autocomplete or automatic provider switching.
export async function alternateSearch(q:string,signal:AbortSignal):Promise<Destination[]>{
  const url=new URL('https://nominatim.openstreetmap.org/search');
  url.search=new URLSearchParams({q,format:'jsonv2',limit:'8','accept-language':'en'}).toString();
  const rows=await read(url,signal);
  if(!Array.isArray(rows))throw Error('Invalid results');
  const out:Destination[]=[];
  for(const row of rows){
    if(!row?.display_name||typeof row.display_name!=='string'||!row.lon||!row.lat)continue;
    const point:Point=[Number(row.lon),Number(row.lat)];
    if(valid(point)&&!out.some(d=>d.label===row.display_name))out.push({point,label:row.display_name});
  }
  return out;
}
// Prefer nearby branches among the returned matches. No position leaves the device.
export function nearbyMatches(matches:Destination[],fix?:{lon:number;lat:number}|null){
  if(!fix||!valid([fix.lon,fix.lat]))return matches;
  const east=Math.cos(fix.lat*Math.PI/180);
  const score=({point:[x,y]}:Destination)=>Math.hypot((x-fix.lon)*east,y-fix.lat);
  return [...matches].sort((a,b)=>score(a)-score(b));
}
export function instruction(m: Maneuver, name: string) {
  const mod = m.modifier || '';
  const road = name ? ' onto ' + name : '';
  if (m.type === 'arrive') return 'Destination ahead';
  if (['roundabout','rotary','roundabout turn'].includes(m.type)) return (m.exit ? 'Take exit ' + m.exit + ' at the roundabout' : 'Enter the roundabout') + road;
  if (m.type.startsWith('exit ')) return 'Exit the roundabout' + road;
  if (m.type === 'off ramp') return 'Take the exit' + (mod.includes('left') ? ' left' : mod.includes('right') ? ' right' : '') + road;
  if (m.type === 'on ramp') return 'Take the ramp' + (mod.includes('left') ? ' left' : mod.includes('right') ? ' right' : '') + road;
  if (m.type === 'merge') return 'Merge' + (mod.includes('left') ? ' left' : mod.includes('right') ? ' right' : '') + road;
  if (m.type === 'fork') return 'Keep ' + mod + road;
  if (mod === 'uturn') return 'Make a U-turn' + road;
  if (m.type === 'new name' || !mod || mod === 'straight') return name ? 'Continue on ' + name : 'Continue straight';
  return 'Turn ' + mod + road;
}
function offset(a: Point, b: Point) {
  return [(b[0]-a[0])*111320*Math.cos(a[1]*Math.PI/180), (b[1]-a[1])*111320];
}
export function parseRoute(label: string, steps: Step[]): Route {
  const r: Route = { label, points: [], segments: [], steps: [], metres: 0, seconds: 0 };
  for (const s of steps) {
    if (!Number.isFinite(s.duration) || s.duration < 0) throw Error('Invalid time');
    r.steps.push({ at: r.metres, instruction: instruction(s.maneuver,s.name), seconds: r.seconds });
    r.seconds += s.duration;
    for (const b of s.geometry.coordinates) {
      if (!valid(b)) throw Error('Invalid route');
      const a = r.points[r.points.length-1];
      if (a) {
        const length = Math.hypot(...offset(a,b));
        if (!length) continue;
        r.segments.push({ a,b,length,at:r.metres,step:r.steps.length-1 });
        r.metres += length;
      }
      r.points.push(b);
    }
  }
  if (!r.segments.length || steps[steps.length-1].maneuver.type !== 'arrive') throw Error('No route');
  return r;
}
export async function directions(start: Point, dest: Destination, signal: AbortSignal) {
  if (!valid(start) || !valid(dest.point)) throw Error('Bad point');
  const coords = [start,dest.point].map(p => p.map(n => n.toFixed(5)).join(',')).join(';');
  const u = new URL('https://routing.openstreetmap.de/routed-car/route/v1/driving/' + coords);
  u.search = 'overview=false&geometries=geojson&steps=true&radiuses=100;500';
  const data = await read(u, signal);
  return parseRoute(dest.label, data.routes[0].legs[0].steps);
}

// Match the fix to a road segment. Avoid jumping forward at crossings and backtracking on GPS jitter.
export function match(route: Route, point: Point, previous = 0, maxAdvance = Infinity) {
  let best: Segment | undefined, score = Infinity, along = 0;
  for (const s of route.segments) {
    if (s.at + s.length < previous - 45 || s.at > previous + maxAdvance) continue;
    const [x,y] = offset(s.a,s.b), [px,py] = offset(s.a,point);
    const f = Math.min(1, Math.max(0,(px*x+py*y)/(s.length*s.length)));
    const d = Math.hypot(px-x*f,py-y*f), at = s.at + f*s.length;
    const cost = d + Math.min(22, Math.abs(at-previous)*.025);
    if (d <= 55 && at <= previous + maxAdvance && cost < score) { score = cost; best = s; along = at; }
  }
  if (!best) return null;
  const step = route.steps[best.step], next = route.steps[best.step+1];
  if (!next) return null;
  const remaining = Math.max(0, next.at - along);
  const seconds = route.seconds-next.seconds+(next.seconds-step.seconds)*remaining/Math.max(.01,next.at-step.at);
  return { step:best.step, along, remaining, seconds, left: route.metres-along, instruction: next.instruction };
}
export const distance = (m: number) => m < 160 ? Math.max(0,Math.round(m*3.28084/25)*25) + ' ft' : (m/1609.344).toFixed(1) + ' mi';
export const duration = (s: number) => Math.max(1, Math.round(s/60)) + ' min';

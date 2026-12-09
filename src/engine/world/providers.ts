// Where fixes come from. The rest of the game never knows which one is running.
//   BrowserGPS      the device's location (the car, a phone or a tablet)
//   RouteSimulator  a route file from routes/, for desk testing and simulated drives (?sim=sample&speed=10)
// Later: VirtualExplorer (Free Explore, step F9) and a vehicle provider only if a manufacturer offers an approved way.
import type { Clock } from '../clock';
import type { RawFix } from './motion';

/** Why a provider gives no fixes. The world engine turns it into the grown-ups' status line. */
export type LocationTrouble = 'denied' | 'unsupported' | 'insecure' | 'unavailable' | 'timeout' | 'no-route';

export interface LocationProvider {
  readonly kind: 'gps' | 'simulator' | 'virtual' | 'vehicle';
  start(onFix: (f: RawFix) => void, onTrouble?: (t: LocationTrouble) => void): void;
  stop(): void;
}

/** The browser's error codes (GeolocationPositionError): 1 permission denied, 2 position unavailable, 3 timeout. */
export function troubleFromCode(code: number): LocationTrouble {
  return code === 1 ? 'denied' : code === 3 ? 'timeout' : 'unavailable';
}

// A still device may report its position once and then go quiet, and an old fix says nothing about now, so it would never
// count as parked. Starting the watch again every 2 seconds gives fresh fixes from the same spot, which is how stillness
// is measured. (Asking with getCurrentPosition while a watch runs never answers in Chromium.)
export function browserGPS(clock: Clock, o: { pollMs?: number } = {}): LocationProvider {
  let id: number | null = null, again: ReturnType<typeof setInterval> | null = null;
  return {
    kind: 'gps',
    start(onFix, onTrouble = () => {}) {
      if (!('geolocation' in navigator)) return onTrouble(typeof isSecureContext !== 'undefined' && !isSecureContext ? 'insecure' : 'unsupported');
      if (again) return;
      const got = (p: GeolocationPosition) => {
        const c = p.coords;
        onFix({ lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, speed: c.speed, heading: c.heading, at: clock.now() });
      };
      const watch = () => {
        if (id != null) navigator.geolocation.clearWatch(id);
        id = navigator.geolocation.watchPosition(got, e => onTrouble(troubleFromCode(e.code)), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      };
      watch(); again = setInterval(watch, o.pollMs ?? 2000);
    },
    stop() {
      if (again) clearInterval(again);
      if (id != null) navigator.geolocation.clearWatch(id);
      id = null; again = null;
    },
  };
}

// Route file: {"points": [[lat, lon, mph], ...]}. mph is optional and applies from that point on (default 30). mph 0 parks the car there.
type Point = [number, number, number?];
export function routeSimulator(name: string, clock: Clock, opts: { noSpeed?: boolean; load?: (name: string) => Promise<Point[] | null> } = {}): LocationProvider {
  let iv: ReturnType<typeof setInterval> | null = null, stopped = false;
  const load = opts.load ?? (async (n: string) => {
    try { return (await (await fetch('routes/' + encodeURIComponent(n) + '.json')).json()).points as Point[]; } catch { return null; }
  });
  return {
    kind: 'simulator',
    async start(onFix, onTrouble = () => {}) {
      const pts = await load(name);
      if (stopped) return;
      if (!pts || pts.length < 2) return onTrouble('no-route');   // no route (for example ?sim=none): no location at all
      const R = 3958.8, r = Math.PI / 180, seg: { a: Point; b: Point; len: number; mph: number; hd: number }[] = [];
      let mph = 30;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (a[2] != null) mph = a[2];
        const x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r;
        seg.push({ a, b, len: R * Math.hypot(x, y), mph, hd: (Math.atan2(x, y) / r + 360) % 360 });
      }
      let i = 0, into = 0, lastEmit = clock.now();
      iv = setInterval(() => {
        const now = clock.now(), dt = (now - lastEmit) / 1000;
        if (dt < 1) return;
        lastEmit = now;
        // Spend the time segment by segment, each at its own speed. A segment at mph 0 is a parking spot: the car
        // stays there however far the clock jumps (a busy computer), and keeps reporting that it is still.
        let t = dt;
        while (i < seg.length && t > 0 && seg[i].mph > 0) {
          const need = (seg[i].len - into) / seg[i].mph * 3600;
          if (t >= need) { t -= need; into = 0; i++; } else { into += seg[i].mph * t / 3600; t = 0; }
        }
        if (i >= seg.length) { if (iv) clearInterval(iv); return; }
        const s = seg[i], f = into / s.len;
        onFix({ lat: s.a[0] + (s.b[0] - s.a[0]) * f, lon: s.a[1] + (s.b[1] - s.a[1]) * f, accuracy: 8,
          speed: opts.noSpeed ? null : s.mph / 2.23694, heading: opts.noSpeed ? null : s.hd, at: now });
      }, 250);
    },
    stop() { stopped = true; if (iv) clearInterval(iv); iv = null; },
  };
}

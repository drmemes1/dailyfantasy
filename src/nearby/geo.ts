export type Point = { lat: number; lon: number };
export type Place = Point & { id: string; name: string; fact: string; image: string };
const rad = Math.PI / 180;

// Haversine gives a straight-line distance even far outside the pack. Only plot local offsets.
export function relative(origin: Point, p: Place) {
  const dy = (p.lat - origin.lat) * rad, dx = (p.lon - origin.lon) * rad;
  const a = Math.sin(dy / 2) ** 2 + Math.cos(origin.lat * rad) * Math.cos(p.lat * rad) * Math.sin(dx / 2) ** 2;
  return { p, metres: 12742000 * Math.asin(Math.min(1, Math.sqrt(a))),
    east: dx * Math.cos(origin.lat * rad) * 6371000, north: dy * 6371000 };
}

export function nearby(origin: Point, places: Place[]) {
  return places.map(p => relative(origin, p)).filter(x => x.metres <= 5000).sort((a,b) => a.metres - b.metres);
}

export function reliable(fix: GeolocationPosition, now: number) {
  const { latitude, longitude, accuracy } = fix.coords;
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && accuracy >= 0 && accuracy <= 65
    && now >= fix.timestamp && now - fix.timestamp < 15000;
}

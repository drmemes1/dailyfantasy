// What is around the car. Today this is tiles.js reading the OpenStreetMap tiles the map already uses.
export type PlaceKind = 'bridge' | 'river' | 'lake' | 'coast' | 'forest' | 'park' | 'farm' | 'town';   // mountains: not in the map tiles we use
/** Landmarks close by, for collectible cards. Cliffs and mountain peaks are not in our tiles either. */
export type Landmark = 'railway' | 'tunnel' | 'castle' | 'viewpoint';
export interface Place { kind: PlaceKind | null; name: string | null; town: string | null }
export interface Surroundings {
  here(lat: number, lon: number): Promise<Place>;
  landmarks(lat: number, lon: number): Promise<Landmark[]>;
}

/** The adapter for tiles.js (the page's Tiles object). */
export function fromTiles(tiles: { describe(lat: number, lon: number): Promise<Place>; landmarks(lat: number, lon: number): Promise<Landmark[]> }): Surroundings {
  return { here: (lat, lon) => tiles.describe(lat, lon), landmarks: (lat, lon) => tiles.landmarks(lat, lon) };
}

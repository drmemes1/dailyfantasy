// What is around the car. Today this is tiles.js reading the OpenStreetMap tiles the map already uses.
export type PlaceKind = 'bridge' | 'river' | 'lake' | 'coast' | 'forest' | 'park' | 'farm' | 'town';   // mountains: not in the map tiles we use
export interface Place { kind: PlaceKind | null; name: string | null; town: string | null }
export interface Surroundings { here(lat: number, lon: number): Promise<Place> }

/** The adapter for tiles.js (the page's Tiles object). */
export function fromTiles(tiles: { describe(lat: number, lon: number): Promise<Place> }): Surroundings {
  return { here: (lat, lon) => tiles.describe(lat, lon) };
}

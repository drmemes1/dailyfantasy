# The map

`map.js` draws the storybook world around the car with MapLibre GL from the [regional atlas](TRIP_GPS.md) sourced from OpenFreeMap. Nobody
touches it while the car moves. If a screen cannot draw it, the game carries on by voice.

## The sharper map (flag `map_style_v2`, on)

The style lives in `src/mapstyle/index.ts`, built into `mapstyle.js` by `vite.mapstyle.config.mjs`.
`map.js` fetches it only when the flag is on, so without the flag the first map and the start-up scripts are
unchanged. Try it with `?flags=map_style_v2`. Add `&sim=sample` to drive across the Golden Gate Bridge.

The style builds on the day and night colours in `world.json`. The miniature scene uses
a WebGL 2 layer in the same camera and depth buffer as the map. The layer draws in metres
relative to each model origin. The browser converts the origin to camera space before
reducing the matrix to single precision. No additional assets are downloaded for these models.

* `crossings.ts` uses mapped pier centres for Brooklyn and Manhattan bridges. Portal sizes,
  suspension cables, road widths and lights are stylised. The little ferry in `harbor.ts`
  is scenery and never appears in the place index or mission list.
* `neighborhood.ts` samples nearby atlas tiles. Trees are decorative, with exclusion masks
  for roads, buildings and water. Roof shapes are illustrations based on footprint geometry.
  The local scene refreshes after 95 metres of movement with at most 510 trees and 440
  nearby roof candidates. No player positions are persisted.
* The simple map skips the new geometry. If the shaders are unsupported, the native
  map keeps its bridge icons. To check rendering on a real car, follow the
  [vehicle checklist](TESLA_CHECK.md) and compare Automatic and Full while parked.

| What | How |
| --- | --- |
| Roads | Darker casing, lighter centre. At driving zoom a big road is about 1.5 times the car's width; streets are a little under one car. Dashed centre line on big roads. |
| Car | In the lower third, facing up, and the map turns to the heading. A soft shadow under it. At night, a faint headlight beam ahead (`.m2beam`). |
| Tilt | 42–55 degrees while following the car, easing down as the camera pulls back at speed. Flat while exploring (panning or zooming, parked only) and on the simple map. |
| Water | World-aligned procedural water texture with fine ripples and a lighter shoreline. At night, one soft moon reflection, shown only while there is water under it. |
| Parks | Soft clusters of trees, not a flat fill. |
| Bridges | Drawn from the map's own bridge lines: a shadow on the water, a deck, cables along both sides, lamps at night and towers across it. Where a bridge is two carriageways side by side (within about 40 m), `src/mapstyle/bridges.ts` joins them on the device into one deck as wide as both, with one set of cables and lamps on the outer edges. Generic bridges at least 300 m long get two tower markers. Steel grey, unless an entry in `bridges` in `world.json` gives the true colour for bridges inside its area (the Golden Gate is International Orange). |
| Buildings | Raised to 85 % of the map's real heights where it has them (6 m where not, up to 80 m), lit from the upper right so each has a bright and a shaded side, with a soft shadow on the ground and a 1 px edge (by day `#E6DCC6` with `#C9BBA0`, so they stand apart from the cream roads). At night, a few warm lit windows. |
| Lamps | At night, along bridges and motorways. |
| Labels | Place names on a pill (white by day, dark by night). A road name never lies across a bridge deck. A marker label that the card would cover moves above its dot. |
| Cards | The question card keeps its size. The answer and fact card is compact (at most 40% of the screen's width, lower centre) on screens 900 px wide or more. Phones keep the full-width card. |
| Credit | The full map credit always shows inside the right edge. |
| Sharpness | Drawn at the screen's pixel ratio, capped at 2 (the first map caps at 1.5). The small pictures are drawn on the device at twice the pixels. |
| Slow screens | Below 30 frames a second for half a minute, it switches to the simple map (no tilt, no raised buildings, no trees, highlights or lamps). This uses the existing "Map detail" setting: Automatic does this, Full never does, Simple always is. |

Nothing in the sharper map talks to a server. All of it is drawn from the bundled regional data.

### Not done yet

- Generic tower markers outside the two modelled East River spans have approximate positions.
- Map labels drawn by MapLibre (town and road names) cannot be kept out from under the card; only the game's own
  markers move. The compact answer card covers much less of the map.

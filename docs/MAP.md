# The map

`map.js` draws the storybook world around the car with MapLibre GL from the [regional atlas](TRIP_GPS.md) sourced from OpenFreeMap. Nobody
touches it while the car moves. If a screen cannot draw it, the game carries on by voice.

## The sharper map (flag `map_style_v2`, off)

Stage 1 of the sharper map. It is `src/mapstyle/index.ts`, built into `mapstyle.js` by `vite.mapstyle.config.mjs`.
`map.js` fetches it only when the flag is on, so without the flag the first map and the start-up scripts are
unchanged. Try it with `?flags=map_style_v2`. Add `&sim=sample` to drive across the Golden Gate Bridge.

The colours are data: `palette2` in `world.json` (day and night; nothing at night is darker than `#10182C`). The look
matches `docs/reference/sharper-map/` (the owner's drawings of the bridge by day and by night).

| What | How |
| --- | --- |
| Roads | Darker casing, lighter centre. At driving zoom a big road is about 1.5 times the car's width; streets are a little under one car. Dashed centre line on big roads. |
| Car | In the lower third, facing up, and the map turns to the heading. A soft shadow under it. At night, a faint headlight beam ahead (`.m2beam`). |
| Tilt | 52 degrees while driving (raised from 40, December 2026: the owner asked for a more 3D map). Flat while exploring (panning or zooming, parked only) and on the simple map. |
| Water | Flat colour, a soft lighter band at the shore and a few sparse highlights that drift slowly (one picture, moved a pixel at a time). At night, one soft moon reflection, shown only while there is water under it. |
| Parks | Soft clusters of trees, not a flat fill. |
| Bridges | Drawn from the map's own bridge lines: a shadow on the water, a deck, cables along both sides, lamps at night and towers across it. Where a bridge is two carriageways side by side (within about 40 m), `src/mapstyle/bridges.ts` joins them on the device into one deck as wide as both, with one set of cables and lamps on the outer edges. A bridge at least 300 m long gets one pair of towers, a quarter and three quarters of the way along; shorter bridges (overpasses) get none. Steel grey, unless an entry in `bridges` in `world.json` gives the true colour for bridges inside its area (the Golden Gate is International Orange). Landmark records (Stage 2) will add entries and the real tower positions. |
| Buildings | Raised to 85 % of the map's real heights where it has them (6 m where not, up to 80 m), lit from the upper right so each has a bright and a shaded side, with a soft shadow on the ground and a 1 px edge (by day `#E6DCC6` with `#C9BBA0`, so they stand apart from the cream roads). At night, a few warm lit windows. |
| Lamps | At night, along bridges and motorways. |
| Labels | Place names on a pill (white by day, dark by night). A road name never lies across a bridge deck. A marker label that the card would cover moves above its dot. |
| Cards | The question card keeps its size. The answer and fact card is compact (at most 40% of the screen's width, lower centre) on screens 900 px wide or more. Phones keep the full-width card. |
| Credit | The full map credit always shows inside the right edge. |
| Sharpness | Drawn at the screen's pixel ratio, capped at 2 (the first map caps at 1.5). The small pictures are drawn on the device at twice the pixels. |
| Slow screens | Below 30 frames a second for half a minute, it switches to the simple map (no tilt, no raised buildings, no trees, highlights or lamps). This uses the existing "Map detail" setting: Automatic does this, Full never does, Simple always is. |

Nothing in the sharper map talks to a server. All of it is drawn from the bundled regional data.

### Not done yet

- Towers are placed a quarter and three quarters of the way along, not at the real towers. Landmark records in Stage 2
  will set the real positions.
- Map labels drawn by MapLibre (town and road names) cannot be kept out from under the card; only the game's own
  markers move. The compact answer card covers much less of the map.

# Groo

A calm, voice-led trivia game for kids on a drive. It runs as a web page in a car browser, phone or tablet.

The real drive is the game board. A storybook map follows the car: roads become trails, water becomes enchanted water, parks become forests and buildings become cottages and castles. Treasures appear at real spots on the road ahead (bridges, rivers, lakes, parks, villages) and are collected automatically as the car passes. Each treasure brings a spoken question from Juniper the fox.

## Privacy
- No accounts, no names, no location history. Treasures and scores stay in this browser's local storage.
- **The map reveals rough location to OpenFreeMap.** To draw the map, the game downloads OpenStreetMap pieces (tiles) from [OpenFreeMap](https://openfreemap.org). Each tile covers about a square mile, so their servers can tell roughly where the car is. OpenFreeMap says it keeps no IP addresses in its access logs; error logs may hold an IP address and the requested tile for up to 7 days, and requests pass through Cloudflare. Tiles already downloaded are kept in the browser's cache. The start screen says this, and unticking "Show the storybook map" turns it off completely.
- Microphone audio never leaves the device. The game only measures loudness to tell when someone has answered.
- Coming, switched off for now: parent accounts with cloud sync, and voice recognition with an AI Juniper. Both follow section 0 of [RULES.md](RULES.md): pseudonymous child profiles, short listening windows, no voiceprints, and nothing for children until the privacy review and parental consent are done.

## Add questions
Edit `content/trivia.txt`. All content lives in `content/` and is checked by the build. Run `python3 tools/studio.py` for the content studio (on your computer only); see [docs/CONTENT.md](docs/CONTENT.md). Each question has an `id` line (any new short name, like `t-mynew1`) and then `ages`, `ask`, `answer`, `say`, with a blank line between questions. Add new ones at the end.

Add an optional `place:` line (bridge, river, lake, park, forest or town) to make a question come up when the treasure sits at that kind of place.

## Re-theme the world
Edit `world.json`: the colours for day and night, which real map things become which story things, and the names and lines Juniper uses for special places. No code changes needed.

## Places on the map

`places.json` lists the kinds of place Groo shows as icons (bridges, lakes, airports, lighthouses, ferries, museums, libraries, fire stations, schools, playgrounds and parks): which OpenStreetMap entries each one matches, its outline icon, a two-sentence fact and the line Juniper says when the car passes one. Facts and lines become audio at build time. At most five icons show at once, well spaced, and only bridges, lakes and airports at highway speed. Icons respond to a tap only while the car is parked; the card shows the real name, the fact and a "Hear Juniper tell it" button. Driving within 80 m of one counts as a discovery (kept as a count per kind; names only if the grown-up travel journal is on). While parked, "Explore the map" lets children drag and zoom the map to find places and tap them; the moment the car moves, the map locks and follows the car again. `window.Groo.nearestPoi()` and `Groo.tellAbout(p)` are ready for a future "what is that?" voice question.

Groo uses only real places. Real names come from the map data on the device and are shown on screen (Juniper's voice is recorded ahead, so she says the kind of place, or a landmark's own name). When the car passes a real place, Juniper tells its fun fact straight away (a longer one ends with "Want to hear more?"); places they have heard about become their collection in the Garage, kept on the device, and she doesn't tell the same fact twice.

## I spy

While driving, small sparkles appear beside the road the car is already on: bridges, rivers, lakes, woods, parks, farms and towns, read from the map on this device. Drive past one and Juniper says what you spotted; it counts in the sparkle number. Nothing to tap, and nothing ever leads off your route: sparkles come from whatever road you choose. The lines Juniper says are in `content/juniper.txt` (the spy_ lines), recorded at build time.

## Ask Groo
While the car is parked, an "Ask Groo" button appears. It opens six starter questions with fixed, pre-recorded answers. Edit them in `ask.txt`. The buttons disappear as soon as the car moves; there is no open voice question yet (that needs a speech service and a kid-safe filter, and is not built).

## Pick your ride

The rides are listed in `rides.json`. A new ride is one entry plus four pictures in `assets/cars/`: `<id>-side.png`, `<id>-top.png`, `<id>-side-mask.png`, `<id>-top-mask.png`. Use `"status": "soon"` for a locked "Coming soon" tile. `tools/cut_cars.py` cuts the car sheet and `tools/cut_rides.py` cuts the ATV, jet ski and plane from `assets/reference/ride-sheet-2.png`.
Before the trip, children pick a car shape and paint, or draw their own car (or choose a photo on this device). A grown-up holds a button for two seconds before a drawing is used. The choice and the drawing stay in this browser. The cars (Swift, Pebble, Roamer, Timber and Wander) are original concept art from `assets/reference/car-sheet.png`. `tools/cut_cars.py` cuts that sheet into `assets/cars/`: for each shape, a grey base picture and a mask marking the painted panels, which the game paints on a canvas. Without the pictures it draws a simple car instead.

## Add kindness missions
Edit `kindness.txt`, one mission per line.

## Rules
The product vision and development rules are in [RULES.md](RULES.md) (version 2.0). They replace every earlier brief where they conflict.

## Rules for contributions
Every addition is read by a person before it goes live. Questions must be true, kind, free of brands and scary topics, and easy to say out loud. Templates for AI-generated content are reviewed the same way (RULES.md, section 10).

## Build
`bash build.sh` turns the text files into narrator audio and writes the site to `public/`.

## Test without a car
- **Simulated drive:** open `index.html?sim=sample&speed=10`. It replays `routes/sample.json` ten times faster through the same code as real GPS. `?sim=brake` includes a hard stop, so no calm star should be given. `?sim=park` drives a short way and then stays parked, to try Ask Groo. `?sim=none` tests the no-location fallback. A route is a list of `[lat, lon, mph]` points; mph is optional.
- **Car browser check:** open `/test.html` in the car. It checks audio, microphone, location timing and speed, speech recognition, WebGL, wake lock and page pauses, and keeps a log you can copy. The log never contains your position.

## How the map works

Map labels use the game's own Nunito font, turned into map glyph files by `tools/make_glyphs.py` (in `vendor/glyphs`), so no font server is used. `world.json` lists the looks and labels; ones marked `detail` are left out of the simpler style. Open the game with `?fps=1` to see how many frames a second the map draws; under 20 for half a minute switches to the simpler style automatically (or choose Full or Simple on the start screen).
- `tiles.js` downloads and caches vector tiles, decodes them, follows the road the car is on, and chooses treasure spots on it. If the network is slow, treasures simply come by distance instead.
- `map.js` draws the world as a gently tilted MapLibre GL map (in `vendor/`, BSD licence), with the family's car drawn on top. If there is no location yet, the map is turned off, or the screen cannot draw 3D, Juniper shows a short note instead and the game carries on by voice.
- Map data © OpenStreetMap contributors, tiles from OpenFreeMap © OpenMapTiles.
- The Nunito font is stored in `vendor/fonts/` (SIL Open Font License), so no font is fetched from another site.

## Tests and flags
Run `./test.sh` for the content and game tests. Features that are built but not live are switched off in `flags.json`; add `?flags=name` to the address to try one. Family play (roll call, turn-taking, energy, family games, names pack) is described in [docs/FAMILY.md](docs/FAMILY.md).

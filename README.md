# Groo

A calm, voice-led trivia game for kids on a drive. It runs as a web page in a car browser, phone or tablet.

The real drive is the game board. A storybook map follows the car: roads become trails, water becomes enchanted water, parks become forests and buildings become cottages and castles. Treasures appear at real spots on the road ahead (bridges, rivers, lakes, parks, villages) and are collected automatically as the car passes. Each treasure brings a spoken question from Juniper the fox.

## Privacy
- No accounts, no names, no location history. Treasures and scores stay in this browser's local storage.
- **The map reveals rough location to OpenFreeMap.** To draw the map, the game downloads OpenStreetMap pieces (tiles) from [OpenFreeMap](https://openfreemap.org). Each tile covers about a square mile, so their servers can tell roughly where the car is. OpenFreeMap says it keeps no IP addresses in its access logs; error logs may hold an IP address and the requested tile for up to 7 days, and requests pass through Cloudflare. Tiles already downloaded are kept in the browser's cache. The start screen says this, and unticking "Show the storybook map" turns it off completely.
- Microphone audio never leaves the device. The game only measures loudness to tell when someone has answered.

## Add questions
Edit `trivia.txt`. Each question is four lines (`ages`, `ask`, `answer`, `say`) with a blank line between questions. Add new ones at the end.

Add an optional `place:` line (bridge, river, lake, park, forest or town) to make a question come up when the treasure sits at that kind of place.

## Re-theme the world
Edit `world.json`: the colours for day and night, which real map things become which story things, and the names and lines Juniper uses for special places. No code changes needed.

## I spy

While driving, small sparkles appear beside the road the car is already on: bridges, rivers, lakes, woods, parks, farms and towns, read from the map on this device. Drive past one and Juniper says what you spotted; it counts in the sparkle number. Nothing to tap, and nothing ever leads off your route: sparkles come from whatever road you choose. The lines Juniper says are in `lines.py` (SPY), recorded at build time.

## Ask Groo
While the car is parked, an "Ask Groo" button appears. It opens six starter questions with fixed, pre-recorded answers. Edit them in `ask.txt`. The buttons disappear as soon as the car moves; there is no open voice question yet (that needs a speech service and a kid-safe filter, and is not built).

## Pick your ride
Before the trip, children pick a car shape and paint, or draw their own car (or choose a photo on this device). A grown-up holds a button for two seconds before a drawing is used. The choice and the drawing stay in this browser. The cars (Swift, Pebble, Roamer, Timber and Wander) are original concept art from `assets/reference/car-sheet.png`. `tools/cut_cars.py` cuts that sheet into `assets/cars/`: for each shape, a grey base picture and a mask marking the painted panels, which the game paints on a canvas. Without the pictures it draws a simple car instead.

## Add kindness missions
Edit `kindness.txt`, one mission per line.

## Rules for contributions
Every addition is read by a person before it goes live. Questions must be true, kind, free of brands and scary topics, and easy to say out loud.

## Build
`bash build.sh` turns the text files into narrator audio and writes the site to `public/`.

## Test without a car
- **Simulated drive:** open `index.html?sim=sample&speed=10`. It replays `routes/sample.json` ten times faster through the same code as real GPS. `?sim=brake` includes a hard stop, so no calm star should be given. `?sim=park` drives a short way and then stays parked, to try Ask Groo. `?sim=none` tests the no-location fallback. A route is a list of `[lat, lon, mph]` points; mph is optional.
- **Car browser check:** open `/test.html` in the car. It checks audio, microphone, location timing and speed, speech recognition, WebGL, wake lock and page pauses, and keeps a log you can copy. The log never contains your position.

## How the map works
- `tiles.js` downloads and caches vector tiles, decodes them, follows the road the car is on, and chooses treasure spots on it. If the network is slow, treasures simply come by distance instead.
- `map.js` draws the world as a gently tilted MapLibre GL map (in `vendor/`, BSD licence), with the family's car drawn on top. If there is no location yet, the map is turned off, or the screen cannot draw 3D, Juniper shows a short note instead and the game carries on by voice.
- Map data © OpenStreetMap contributors, tiles from OpenFreeMap © OpenMapTiles.
- The Nunito font is stored in `vendor/fonts/` (SIL Open Font License), so no font is fetched from another site.

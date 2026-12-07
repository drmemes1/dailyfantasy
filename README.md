# Treasure Road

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

## Add kindness missions
Edit `kindness.txt`, one mission per line.

## Rules for contributions
Every addition is read by a person before it goes live. Questions must be true, kind, free of brands and scary topics, and easy to say out loud.

## Build
`bash build.sh` turns the text files into narrator audio and writes the site to `public/`.

## Test without a car
- **Simulated drive:** open `index.html?sim=sample&speed=10`. It replays `routes/sample.json` ten times faster through the same code as real GPS. `?sim=brake` includes a hard stop, so no calm star should be given. `?sim=none` tests the no-location fallback. A route is a list of `[lat, lon, mph]` points; mph is optional.
- **Car browser check:** open `/test.html` in the car. It checks audio, microphone, location timing and speed, speech recognition, WebGL, wake lock and page pauses, and keeps a log you can copy. The log never contains your position.

## How the map works
- `tiles.js` downloads and caches vector tiles, decodes them, follows the road the car is on, and chooses treasure spots on it. If the network is slow, treasures simply come by distance instead.
- `map.js` draws the world: a 3D MapLibre GL map (in `vendor/`, BSD licence) when the car has good WebGL, a simple 2D drawing when it does not, and the original side-view road scene when there is no location at all. Force one for testing with `?map=gl`, `?map=2d` or `?map=side`.
- Map data © OpenStreetMap contributors, tiles from OpenFreeMap © OpenMapTiles.

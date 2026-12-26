# Local map and finish lines

Use **Play now as guests** to start without setting up profiles. A ride can
start without a finish line, microphone, GPS fix or map download. The browser
still controls access to GPS, the microphone and sound playback. Motion
switches the front screen to passive play. Set up a finish line while parked.

## What the family sees

Type at least three letters of a town, park or landmark and pick a match.
The game shows straight-line distance. Play three rounds together for three
bonus stars once per ride. Driving speed, distance and the route taken do
not affect the award. Two accurate nearby fixes at least four seconds apart
trigger a welcome. Cancelling or leaving clears the destination.

Use the vehicle's navigation for routing, turns and traffic. The game has no
online routing, traffic updates, automatic rerouting, address lookup or Tesla
destination import. Map coverage includes the Westfield to Brooklyn area and
a Golden Gate demo area. Beyond the atlas, or without a usable fix, play
continues without a street map. The map needs a modern browser with gzip
DecompressionStream support and a connection for the first download.

## Data flow

* tiles.js fetches one fixed atlas (about 33 MB) from Groo. The browser indexes
  the entire file in memory and decompresses individual tiles on demand.
  MapLibre and the gameplay engine share it. No external tile service, tile URL
  parameters or byte ranges identify the player's position.
* The local picker searches the same static place index for everyone (about
  3.6 MB uncompressed). GPS, typed text and destination stay in memory.
  Distance, ranking and arrival checks run on the device. The wallet stores
  the bonus without coordinates or place names.
* Groo's web host still receives normal web requests including an IP address.
  Browser caching can save bandwidth on repeat rides. A cached atlas alone
  does not guarantee a fully offline game. Studio's editorial preview of
  published landmarks is separate from the player map.

## Rebuilding the map

Run `python tools/atlas.py CACHE` with mapbox-vector-tile installed. The
builder reads cached PBFs or downloads a fixed public OpenFreeMap snapshot
at zooms 9 through 14. If retiring a snapshot, update the URL and provenance.
Each record contains three little-endian uint16 values (z, x, y), a
little-endian uint32 compressed length and the gzip-compressed MVT. The place
index stores name, kind, longitude and latitude. Keep the tile bounds in
tiles.js and map.js in sync with the builder.

Run `python tools/relief.py CACHE` with NumPy, SciPy and Pillow for the
regional shaded relief. See [credits and licensing](../assets/atlas/LICENSE.txt).
Version changed files with new URLs before release to avoid stale cached data.
Check a fresh load, an out-of-area fix and the network log for two distant
points. Neither place names nor coordinates should be part of search or tile
requests. See also [in-car checks](TESLA_CHECK.md).

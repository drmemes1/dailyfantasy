# Private discoveries

Open Grown-ups → Map → Private discoveries or go directly to /nearby.html. Start while parked. The optional landmark selector measures straight-line distance. It does not calculate road routes or give directions. The tour uses sample coordinates without asking for GPS.

## What stays local

The page loads one fixed pack before enabling location. tools/private_pack.py builds it from Studio’s published landmark export, daytime artwork and the existing star recording when available. The initial download is about 14 MiB before compression. Every visitor gets the same files, even outside coverage. The page uses no online tiles, geocoder, routing service, account, microphone, speech generation or analytics. A content security policy blocks network connections and restricts images to embedded data.

The map plots real relative positions north-up. Groo rejects fixes older than 15 seconds or less precise than 65 metres. The distance plus reported accuracy must fit inside 250 metres to award a star. Discoveries pause for 20 seconds between awards. IDs and stars stay in memory for this ride only. Ending a ride or leaving the page clears the watch, timers, selected landmark and discoveries. The setup preview always shows the same sample area.

Hosting can log normal page requests, including IP addresses. Browsers and operating systems may contact location services independently. This is offline play after page load, not offline installation or a guarantee of anonymity.

## Scope of the privacy audit

The regular driving game still uses OpenFreeMap. Tile URLs in tiles.js reveal map areas and can remain in the browser cache. In index.html, collectPlace stores up to 500 discovered names locally even with the optional dated journal off. The regular game also has its own microphone and account features. None of these scripts run on the private page. Choosing private discoveries does not erase previous regular-game data.

## Verification

After bash build.sh, run node tests/browser/run.js --quick "Private discoveries". The test disconnects the browser after load, observes requests, injects synthetic fixes, and checks cleanup and location loss. For coverage expansion, publish reviewed public landmarks in Studio and rebuild the shared pack. Avoid fetching art, narration or regions based on GPS.

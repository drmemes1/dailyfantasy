# Optional GPS directions

While parked, a grown-up can type in **Where to?** on the map or open GPS from Home. Allow online directions for this trip to get a dropdown after three characters. Pick a place, review the route and start guidance. Spoken turns require a local English voice. Follow posted signs. The game works without directions.

## What leaves the device

After consent, Photon receives partial searches for suggestions. Selecting a result sends the start and destination directly to the chosen provider. Standard directions use FOSSGIS OSRM, exclude live traffic and pause off route. See [Photon](https://github.com/komoot/photon) and [FOSSGIS](https://routing.openstreetmap.de/about.html) for public service limits. Arrange dedicated capacity before broad rollout.

Live GPS is a second opt-in, off by default. It uses TomTom Routing for the initial trip and sends the current position and destination again for traffic updates and missed turns. Either can change the route automatically. Orange and red sections show reported delays on the selected route. The ETA already includes traffic. Coverage varies.

Provider requests bypass Groo servers and Supabase. Providers can log requests, including IP addresses, and repeated fixes can reveal a journey. OpenFreeMap sees the approximate area requested for tiles. Guided trips use in-memory tiles and skip place and travel journal writes. Normal game progress remains. Ending guidance, arrival or leaving the page stops updates. Existing device history is unaffected.

## Configuration

Leave VITE_TOMTOM_ROUTING_KEY unset to hide Live GPS. Use a dedicated browser key restricted to Routing API and the exact deployment domain. Vite embeds it in public JavaScript. Never use an unrestricted or private key. Set it in the Vercel target environment and rebuild. Verify domain restrictions, evaluation terms, attribution, quotas and billing before rollout. No Location History API or traffic tile service is needed.

## Vehicle checks

- Confirm no TomTom requests before opt-in or during standard guidance. Check search, spoken turns, delay and map on a parked device.
- Expect traffic refresh after five minutes when at least 350 m from the next turn. A missed turn requires three distinct accurate fixes spanning at least six seconds. Backgrounding cancels pending updates.
- Simulate poor GPS, offline operation and recovery. Failed updates retain the prior route and back off. No automatic provider switch.
- End guidance while parked and check that a new trip requires fresh consent. Verify on the actual Tesla with a passenger observing. Browser tests alone cannot establish vehicle compatibility.

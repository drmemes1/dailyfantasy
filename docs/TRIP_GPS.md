# Optional GPS directions

With the map on, open Add GPS directions on Home while parked. Directions are visual, with optional spoken prompts when an on-device English voice is available. They are for passengers. Posted signs take priority. The time estimate excludes traffic. The normal play button continues without a route.

Each trip requires an explicit checkbox. Search sends only the submitted query to photon.komoot.io. Selecting a result sends origin and destination coordinates to routing.openstreetmap.de for a car route. Both are direct browser requests with no cookies, origin-only referrer and no browser HTTP caching. The providers can log requests. No route passes through Groo's servers. These are low-volume public endpoints. Before a broad rollout, arrange capacity or host dedicated services. See https://routing.openstreetmap.de/about.html and https://github.com/komoot/photon.

Directions update locally. On a route departure, guidance pauses. It never silently uploads a replacement starting point. End directions in the parked menu. Leaving the page clears the route. The game still uses OpenFreeMap tiles (approximate location visible to the provider) and normal game progress. Guided trips use memory-only tiles and skip discovered place names and travel journal writes. Existing device history is not erased.

Test with the browser suite's trip GPS filter using mocked providers. The real public-service smoke check used a simulated point at the Golden Gate Bridge and a ferry terminal. No real driving validation yet.

# Groo in-car check

Unverified until run in an actual Tesla. Record vehicle model, software version, Groo build, date and pass, fail or blocked per row. Leave out places, routes, voices and names. Use a parked adult for setup and a passenger for observations. Stop testing if anything distracts the driver.

- [ ] **Parked setup**. Open Groo from a fresh tab. Decline microphone and location first. Confirm a playable fallback with no invented location. Check the parked controls and screen edges.
- [ ] **GPS**. Grant location for the test. Compare the marker at two known intersections with the vehicle map. Confirm heading, recentering and recovery after GPS loss. Test local search and a finish line while parked. Use the car for directions.
- [ ] **Microphone**. An adult checks permission, listening indicator, end of capture, mute and denial. Mark blocked if the browser exposes no microphone. Verify play continues without it.
- [ ] **Local recognition**. Load the model while online. With the page open, confirm the browser is actually offline, including vehicle cellular data. Try five known adult answers twice. Count correct, wrong and empty results plus time to reply. If offline status is uncertain mark locality unverified.
- [ ] **Narration**. At normal cabin volume compare a saved greeting, a new prompt and a guardian sound. Check local fallback availability, clipping, overlap and whether navigation instructions remain intelligible. Test quiet mode.
- [ ] **Rendering and motion**. A passenger watches map tracking, intersections and a reward for freezes or obscured guidance over 20 minutes. Check that rich reveals and setup controls stay off the moving front display. Never ask a driver to look, tap or search.
- [ ] **Connectivity**. Test a dropout while parked. Check missing audio, map and finish-line behavior, recovery when connected and absence of duplicate rewards.
- [ ] **Recovery**. Switch apps, return, reload and reopen after sleep. Check collections, stars, microphone state and that no route history appears. End the trip and verify the finish line clears.
- [ ] **Decision**. Block road use on distracting visuals, hidden guidance, capture after mute, or a privacy failure. Record unsupported features separately from passes.

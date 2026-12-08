# Tesla compatibility

Groo must work in the Tesla browser, but never depend on it, and never try to get around Tesla's restrictions. This file records what has actually been checked in a car. Nothing here is assumed: a row is filled in only after someone tried it.

## How to check

1. **Parked**, open `/diagnostics` on the car's screen (for example `car-groo.vercel.app/diagnostics`).
2. Press each button: Play a sound, Test location, Test microphone, Test the map (20 s). Switch away from the browser and back once.
3. Press **Copy the report** and paste the text into a new section below, with the date, the car model and its software version.
4. Then a short drive **with a passenger operating the screen**. Nobody touches the screen while moving. Use the checklist.

## Checklist for the drive

| # | Check | Expected |
|---|---|---|
| 1 | Start a trip while parked, then drive off | Juniper speaks through the car speakers; the screens that are for parked use only lock |
| 2 | Treasures on the way | A treasure about every half mile to mile; the question card is readable at a glance |
| 3 | Answer out loud | The microphone notices an answer (loudness only), or Juniper reveals the answer after a pause |
| 4 | Stop at a light or park | Ask Groo appears only once stopped for a few seconds |
| 5 | 20 minutes of driving | The map keeps moving smoothly, or switches itself to the simpler style |
| 6 | Leave the browser and come back | The game picks up where it was |
| 7 | Lose signal (a garage or tunnel) | The game carries on with what it already loaded |

## Results

No in-car results yet. The game has only been tested in desktop Chromium, including the simulated drives in `tests/simulated-drives/`.

<!-- Copy this block for each check:
### YYYY-MM-DD · Model · software version
Diagnostics report:
```
(paste)
```
Drive checklist: 1 ✔ 2 ✔ …
Notes:
-->

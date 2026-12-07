# Groo design handoff

Read this first. It tells you how to bring the approved mockups into the Groo codebase.

## What to do

Restyle the existing game screens to match these mockups, and add two new screens: Pick your ride and Ask Groo. Keep all current game behaviour (GPS tracking, treasures, questions, calm stars, kindness hearts, simulate mode). This is a visual and interaction pass, not a rewrite.

Start by opening every file in `reference/` in a browser and reading this document. Then propose which existing components change, and wait for a go-ahead before editing.

## What is in this folder

- `reference/garage.html`: working plain HTML, CSS and JavaScript for the Pick your ride screen, including live repainting. Port this directly.
- `reference/driving.html`, `question-listening.html`, `answer-reward.html`, `driving-night.html`: static layout references at 1280 x 800. The map in them is a hand-drawn stand-in; in the app the real MapLibre map sits behind the same overlays.
- `assets/cars/`: ten car images and ten paint masks (see "Car images").
- `assets/reference/chosen-look-garage.png` and `chosen-look-question.png`: the owner's target look. Where a reference HTML file and these pictures disagree, follow the pictures.
- `assets/reference/car-sheet-original.png`: the source sheet the cars were cut from.
- `tools/cut_cars.py`: the script that cut the sheet and built the masks. Rerun it if the car art changes (needs Pillow, NumPy, SciPy).

## Design tokens

Type: Nunito, weights 600, 700, 800. Fall back to system-ui.

| Token | Light | Night |
| --- | --- | --- |
| Ink (text) | #1F2440 | #E8ECF5 |
| Muted text | #5A6078 | #A9B3C7 |
| Accent | #6C5CE7 | #9D8CFF |
| Accent text on light | #4B3FC4 | #B7ABFF |
| Chip and card surface | #FFFFFF at 94 to 100% | #101624 at 92% |
| Hairline border | rgba(31,36,64,0.08) | rgba(232,236,245,0.10) |
| Map water | #CFE3EA (softer #D8E9F2 in the chosen look) | #14233A |
| Map land | #DDE6D3 | #1C3038 |
| Map park | #CCDABF | #213B3F |
| Road fill / casing | #F7F1E1 / #E0D6BA | #3B4D61 / #2B3B4C |
| Treasure amber | #F2B544 | #D9A03A |
| Success green | #2E8B57 | #5FCB93 |
| Reward panel | #FBF1DC with #4A2E05 text | n/a |
| Screen background (garage) | #F3F6F7 | n/a |

Shape: pills are fully rounded; cards use 22 to 32 px radius; no heavy shadows, no gradients. Touch targets are at least 44 px, and most are 52 px or larger for children.

## Screens

Driving
- Top left: one pill with Juniper's avatar and a status line.
- Top right: one pill with three counts (treasures, calm stars, kindness hearts), each an outline icon and a number.
- Map: next-treasure pin with a name label above it; the route ahead drawn in the accent colour.
- Bottom centre: a 520 px card with the next treasure's name, distance, and a slim progress bar.
- Bottom left: two small status lines (mic, location). Bottom right: map attribution, always visible.
- The player's car on the map is the chosen top-down car image in the chosen paint, rotated to the heading. Do not also draw a separate round position marker.

Question, listening
- Map stays visible under a light white scrim (about 30%).
- One card across the bottom: avatar with an accent ring, place name in small caps, the question at about 42 px, then a waveform and "Listening. Say your answer out loud."

Answer and reward
- Same card: the question in muted text, a green check with the answer at about 48 px, the fun fact, and a reward panel on the right naming the treasure.

Driving, night
- Same layout with the night tokens. Follow the system dark mode.

Pick your ride (new, parked only)
- Port `reference/garage.html`. Five shapes plus "My drawing", eight paints, a large side-view preview on a road, and a small "On the map" tile showing the top-down view.
- Save the choice in local storage and use it for the map car.
- "My drawing": let a child draw on a canvas while parked, or load a photo sent from a phone. A grown-up must confirm before it is shown. Keep drawings on the device.

Ask Groo (new)
- A card with the title "Ask Groo anything", a "Tap to talk" button, and a 3 by 2 grid of large question buttons, each with an outline icon. Below it, a panel where the answer appears and is spoken.
- Starter questions: Why is the sky blue? How do bridges stay up? What animals live near water? How far have we gone? Tell me a joke. Where does a river go?
- Tapping is for parked use. While moving, only voice triggers it. Show the line "Tap only while parked. On the road, Groo listens for your voice."
- Answers to the starter questions are fixed, pre-written and pre-recorded. Open spoken questions need the speech service and a kid-safe AI filter; do not build that part without asking.

## Car images

Each car has four files in `assets/cars/`:

- `<shape>-side.png` and `<shape>-top.png`: the car with its paintwork turned neutral grey, transparent background. Shapes: sedan, hatch, suv, pickup, van. Side views are 560 px wide and face right; top views are 360 px wide with the front to the right.
- `<shape>-side-mask.png` and `<shape>-top-mask.png`: same size; the alpha channel marks the painted panels only.

To paint a car, stack the base image and a plain element filled with the paint colour, masked with the matching mask and blended with multiply:

```css
.car { position: relative; isolation: isolate; }
.car .tint {
  position: absolute; inset: 0;
  background: var(--paint);
  mix-blend-mode: multiply;
  -webkit-mask: url(sedan-side-mask.png) center / 100% 100% no-repeat;
          mask: url(sedan-side-mask.png) center / 100% 100% no-repeat;
}
```

Windows, wheels, lights and trim are outside the mask, so they keep their look. Any colour works without new art.

For the map, MapLibre cannot blend layers this way. Pre-render the painted top view once to an offscreen canvas when the paint changes (draw the base, then the paint through the mask with `globalCompositeOperation = "multiply"`), and register the result with `map.addImage`.

Known flaws in the art: the hatchback's side windows pick up a little paint. Test in the Tesla browser that CSS masks and multiply blending work; if not, pre-render every car on a canvas the same way as the map sprite.

## Rules that still apply

- Nobody touches the screen while moving. New tap targets (garage, Ask Groo buttons) work only when the car is stopped.
- Slow, low-contrast motion. Praise only. Nothing rewards speed.
- No accounts and no stored location history.
- Keep the map attribution visible.
- Before release, confirm the car renders are original or licensed; some resemble real production cars. Do not use car maker names or logos.

## Suggested order

1. Add the tokens and the Nunito font; restyle the driving overlays.
2. Restyle the question and answer cards.
3. Add Pick your ride and wire the chosen car into the map.
4. Add the night palette.
5. Add Ask Groo with the six fixed questions.
6. Test in simulate mode, then give the owner a checklist to try in the car.

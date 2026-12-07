# Treasure Road

A calm, voice-led trivia game for kids on a drive. It runs as a web page in a car browser, phone or tablet.

## Add questions
Edit `trivia.txt`. Each question is four lines (`ages`, `ask`, `answer`, `say`) with a blank line between questions. Add new ones at the end.

## Add kindness missions
Edit `kindness.txt`, one mission per line.

## Rules for contributions
Every addition is read by a person before it goes live. Questions must be true, kind, free of brands and scary topics, and easy to say out loud.

## Build
`bash build.sh` turns the text files into narrator audio and writes the site to `public/`.

## Test without a car
- **Simulated drive:** open `index.html?sim=sample&speed=10`. It replays `routes/sample.json` ten times faster through the same code as real GPS. `?sim=brake` includes a hard stop, so no calm star should be given. `?sim=none` tests the no-location fallback. A route is a list of `[lat, lon, mph]` points; mph is optional.
- **Car browser check:** open `/test.html` in the car. It checks audio, microphone, location timing and speed, speech recognition, WebGL, wake lock and page pauses, and keeps a log you can copy. The log never contains your position.

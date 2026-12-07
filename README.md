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

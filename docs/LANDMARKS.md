# Landmark art (Stage 2)

Flag: `landmark_art` (off). The map shows the best art there is for each place:

| Tier | What | Where it comes from |
|---|---|---|
| A | A famous landmark's own sprite, day and night | Drawn per landmark, approved in the Studio, published |
| B | One illustration per kind of place (about 40 kinds, `KINDS` in `src/landmarks/pick.ts`), with the place's real name | Drawn per kind, approved, published (not drawn yet) |
| C | The map style itself (Stage 1) | Nothing added |

`tierFor()` in `src/mapstyle/landmarks.ts` picks the tier. A landmark matches a place on the map by name within 400 m, or by position within 60 m.

## 1. Finding landmarks

```bash
NODE_USE_ENV_PROXY=1 node tools/landmarks.mts find 30
```

This asks Wikidata (query.wikidata.org) for places within the home area's radius and writes the result to `content/landmarks.json`. The home area is Midtown Manhattan with a 16 km (ten-mile) radius, set in that file's `home`. OpenStreetMap's Overpass service refuses connections from the development container, and Wikidata alone gives everything the finder needs:

- **Notability**: the number of encyclopedia articles that link to the place (sitelinks), scaled from 0 to 1.
- **Facts**: type, height, colour, year built, and the OpenStreetMap id where Wikidata has one.
- **Place ID**: the Wikidata id (`qid`), plus a slug `id`.
- **Footprint orientation** (`rot`): left empty (`null`). The game takes it from the building or bridge in the map tiles. Landmark records may set it later.

**Public landmarks only** (`excluded()` in `src/landmarks/pick.ts`):

- Never included: homes and flats, hotels, shops, restaurants and clubs; names known mainly as a brand or a person's business, or that are political (Trump Tower, for example).
- Never included, as sensitive: places of worship, memorials, cemeteries, the sites of attacks or disasters, hospitals, police, prisons, the military and schools.
- Not single places to draw: cities, districts, streets, organisations, events and works.
- Tags such as "company" or "publishing house" leave a place out only when nothing else says what it is. That is how the Met stays in.

Two records within 120 m count as one spot, the less notable one is dropped, and an island merges with what stands on it. For example, Liberty Island goes into the Statue of Liberty.

## 2a. Hand-drawn art (the default)

Each landmark is drawn by hand as an SVG in `assets/landmarks/src/<id>.svg`, with no outside service. The drawings use class names only (`stone`, `steel-side`, `glass`, `window`, `copper` and so on). `node tools/landmark_art.mjs [id ...] [--sheet out.png]` renders each one twice, with the day and night palettes in that file, to `assets/landmarks/<id>-day.png` and `<id>-night.png` (256 px, transparent). Windows glow at night by themselves. The style is the one in `content/landmarks.json` (`style`): flat storybook, the map's tilt, lit from the upper left, one soft shadow, no text, logos or people.

A place with `art` and `status: published` in `content/landmarks.json` goes straight into the build. The owner flags anything that looks wrong while testing.

## 2b. Drawing on the server (optional)

`POST /api/landmarks` (`src/server/landmarks.ts`). It runs only on the server, and no key ever reaches a browser.

1. **Claude writes the brief** (`GROO_VERCEL`, model `GROO_ART_BRIEF_MODEL`, default `claude-opus-5-5`). The brief comes from the place's name, kind and facts, using general knowledge only. It describes shape, materials, colours and two or three recognisable features, in under 90 words. It never mentions photographs, text, logos or people, and `checkBrief()` drops any brief with a link or a request to copy something.
2. **The image provider draws it**, behind the `ImageProvider` interface (`draw`, `restyle`). The default is OpenAI (`OPENAI_API_KEY`, model `GROO_ART_MODEL`, default `gpt-image-1.5`). It draws a 1024 px transparent PNG in the fixed style (`STYLE`): flat storybook, Groo palette, the map's tilt and light, one soft shadow, no text, logos or people. The night sprite is the day sprite restyled (`NIGHT`), so the two match.
3. Both pictures go to the staff-only `generated-temp` bucket under `landmarks/<id>/`, uploaded with the caller's own session. They are recorded as a draft (`admin_landmark_drafted`).

Pictures are generated from the description only. Nothing is fetched, copied or traced from the web.

Who can call it: a signed-in staff member with `assets.manage`. A car's Device token is refused. `GROO_ART=on` in Vercel switches it on; until then it answers 503. Each drawing is a paid OpenAI request, plus a short Claude request for the brief.

## 3. Review and publishing (Studio → Landmarks)

`src/admin/landmarks.ts` and the migration `supabase/migrations/20261209042948_landmarks.sql`. The flow:

1. **Load the found places.** This imports `content/landmarks.json` into `public.landmarks` with status `found`. Reloading refreshes facts but keeps each place's brief, art and status.
2. **Draw drafts.** One place, or every found place in turn, stopping at the first failure.
3. **Review each draft.** The page shows the brief and the sprite on the real map, in the game's style, by day and by night. The choices:
   - **Approve.** The Studio scales the draft to 256 px (2x for the 128 px sprite) and copies it to `public-assets`, where it becomes the landmark's art.
   - **Regenerate**, with an optional note on what to change.
   - **Save brief and redraw.** The edited brief is drawn as written, without asking Claude.
   - **Reject.** A reason is required, and it is kept in `landmark_art_log` and shown with the place.
4. **Publish** (`content.publish`). Only approved art can be published.

Every draft and decision is logged in `landmark_art_log`.

The build reads `current_landmarks()` when `GROO_CONTENT_SOURCE=published` (`tools/published.py`). It checks each record, copies the art into the site (`art/landmarks/`) and writes `content/landmarks.json`. The game keeps the pack and the sprites in the Cache API (`groo-landmarks-1`), so they work offline. A landmark whose record or art has a problem is left out with a warning and never stops the build.

## In the game

When `landmark_art` is on, `map.js` loads `mapstyle.js` and the pack. Tier A sprites stand on their spot at the map's tilt, with the name under them, switching with day and night. Tier B illustrations go on the map's own named places of a known kind, once kind art exists.

Each landmark has a `kid` fact and a discovered line in `content/landmarks.json`, recorded in Juniper's voice at build time (`lm_<id>_fact`, `lm_<id>_spot`). Driving within 500 m of a landmark on the map discovers it, once a drive, the same way as a place with an icon: a sparkle and the discovered line. While parked, tapping the sprite opens the place panel with the fact, and Juniper reads it out.

## Status

- **Done:** the finder and the 30 NYC landmarks in `content/landmarks.json`; the server pipeline; the database and its tests; the Studio page; the build step; the game layers behind the flag.
- **Done:** all 30 drawn by hand and published in the files, with facts and discovered lines.
- **Next:** the 40 Tier B kind illustrations (same pipeline, one per kind), and orientation from the tiles.

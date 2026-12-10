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

The build reads `current_landmarks()` when `GROO_CONTENT_SOURCE=published` (`tools/published.py`). It checks each record, copies the art into the site (`art/landmarks/`) and writes `content/landmarks.json`. The hand-drawn landmarks in `content/landmarks.json` always ship as well; the database's published landmarks are added to them, and a place published in both uses the database's record and art. The game keeps the pack and the sprites in the Cache API (`groo-landmarks-1`), so they work offline. A landmark whose record or art has a problem is left out with a warning and never stops the build.

## In the game

When `landmark_art` is on, `map.js` loads `mapstyle.js` and the pack. Tier A sprites stand on their spot at the map's tilt, with the name under them, switching with day and night. Tier B illustrations go on the map's own named places of a known kind, once kind art exists.

Each landmark has a `kid` fact and a discovered line in `content/landmarks.json`, recorded in Juniper's voice at build time (`lm_<id>_fact`, `lm_<id>_spot`). Driving within 500 m of a landmark on the map discovers it, once a drive, the same way as a place with an icon: a sparkle and the discovered line. While parked, tapping the sprite opens the place panel with the fact, and Juniper reads it out.

## Status

- **Done:** the finder and the 30 NYC landmarks in `content/landmarks.json`; the server pipeline; the database and its tests; the Studio page; the build step; the game layers behind the flag.
- **Done:** all 30 drawn by hand and published in the files, with facts and discovered lines.
- **Next:** the 40 Tier B kind illustrations (same pipeline, one per kind), and orientation from the tiles.

## Daily expansion

A scheduled task runs every night and adds one more area, working outward from Manhattan, then Brooklyn, then Westfield, NJ and the towns around it. The order is `content/landmark_areas.json`. Each run follows these steps, and the owner flags anything wrong while testing.

1. **Start from main.** Make a branch `claude/landmarks-<area id>`.
2. **Find the places:** run the line below. It adds the area's best-known places as drafts (`area: <id>`) and lists what it left out.
   ```bash
   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node --no-warnings tools/landmarks.mts area
   ```
   If a town finds nothing, its name is different on Wikidata. Fix `towns` and run again.
   **Small towns** have few Wikidata entries: Westfield's are mostly its train station. For them, list the named parks, museums, gardens, theatres and libraries from the map tiles the game uses, and add the ones a family would know:
   ```bash
   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node --no-warnings tools/osm_places.mjs list <area id>
   ```
   ```bash
   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node --no-warnings tools/osm_places.mjs add <area id> "<exact name>" <kind>
   ```
   Pick 4 to 8: the town's main park, a historic house museum, a nature center, a lake, the old train station, a well-known theatre. Skip tiny pocket parks, sports fields, little free libraries, town offices, memorials and anything private. When every area is done, add the next ring of neighbouring towns to `content/landmark_areas.json`, nearest first, then go on.
3. **Curate.** Remove drafts that are not a good landmark for a family game:
   - private homes and residential towers;
   - small archives;
   - places that no longer exist;
   - neighbourhoods, and obscure places a child would not recognise;
   - anything sensitive: worship, memorials, cemeteries, hospitals, schools, police and military.
   Keep the ones a family would point at from the car: parks, bridges, museums, stadiums, zoos and aquariums, famous buildings, boardwalks and beaches, historic sites, statues.
4. **Draw** each kept place by hand: `assets/landmarks/src/<id>.svg`. Follow the rules in "Hand-drawn art" above, and match three existing drawings (the Statue of Liberty, the Brooklyn Bridge, the Met). Render them all and look at the sheet:
   ```bash
   node tools/landmark_art.mjs <ids> --sheet /tmp/sheet.png
   ```
   Fix anything not recognisable at 128 px.
5. **Write** each place's `kid` lines in `content/landmarks.json`: a `fact` (one or two sentences, 30 to 220 characters, a well-known true thing a child would enjoy) and a `spot` line (under 90 characters). Facts must be true. When unsure, use a simpler fact you are sure of. Never say where to drive.
6. **Publish:** set `status: "published"` and `art` (`day`, `night`, `anchor` `[0.5, 0.86]`, `by`) on each place. Mark the area `done` with today's date.
7. **Test:** run each of these.
   ```bash
   ./test.sh
   ```
   ```bash
   bash build.sh
   ```
   ```bash
   node tests/browser/run.js --quick
   ```
   A test that times out once under load and passes alone is fine.
8. **Merge** to main, keeping history and never forcing. Fetch main, merge it into the branch, test again if anything changed, then push the branch and `HEAD:main`.
9. **Report:** the area, the places added (and any left out with why), and the sheet.

What it never does: spend money or call a paid image or AI service, change flags, touch files outside landmarks, or merge when a test fails. In that case it pushes the branch and reports.

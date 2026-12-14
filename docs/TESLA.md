# The family's Tesla (Fleet API, read-only)

A parent can link the family's Tesla on the account page. Groo then reads three things while the family drives:

- **the gear** (P, R, N, D), so setup screens unlock only in Park instead of after the location has been still for a while;
- **speed and heading**, as a second opinion next to the browser's location;
- **the route set in the car's navigation**: destination name, minutes and miles to arrival, traffic delay, and the destination's position, so surprises and countdowns can follow the real trip.

It never reads the car's own position into the game, never sends a command, and never wakes a sleeping car. Nothing about where the car is or goes is stored or logged (RULES.md: no precise location history). Everything is behind the `teslaLink` flag (off) and the server's `GROO_TESLA=on` kill switch. `TeslaTelemetry` stays "optional, never required" (ARCHITECTURE.md): without it the game plays exactly as before.

## How it fits together

| Piece | Where |
|---|---|
| Tesla app "Groo" (personal account, Authorization Code and Machine-to-Machine; scopes Vehicle Information and Vehicle Location only) | developer.tesla.com, owned by the owner |
| Allowed origin `https://car-groo.vercel.app`, redirect `https://car-groo.vercel.app/api/tesla/callback` | Tesla's dashboard; `REDIRECT_PATH` in `src/server/tesla.ts` |
| Public key (prime256v1) at `/.well-known/appspecific/com.tesla.3p.public-key.pem` | `.well-known/` in the repo, copied by `build.py` |
| `TESLA_CLIENT_ID`, `TESLA_CLIENT_SECRET`, `GROO_TESLA` | Vercel environment variables (Production), never in the repo or the browser |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (Production), server only. Needed only for cars connecting themselves |
| Server: `api/tesla/login`, `callback`, `car`, `register` | `src/server/tesla.ts` |
| Sealed tokens, daily request count | `private.tesla_links`, `private.tesla_usage` (migration `…220406_tesla_link.sql`) |
| "Connect your Tesla" / "Unlink Tesla" | account page, per family (`src/account/main.ts`) |
| The game's reader: `teslaCar({ token })` with `gear()` and `route()` | `src/backend/tesla.ts` |

**No private key is kept.** Reading data doesn't need one: only car commands and Fleet Telemetry streaming do. The pair was generated once, the private half destroyed. If streaming is wanted later, make a new pair, publish its public half here, register again, and keep the private half only in Vercel.

## Linking, step by step

1. A parent taps **Connect your Tesla**. The account page calls `POST /api/tesla/login` with their session; the server checks they manage that family and answers with Tesla's sign-in address. The `state` carries the family, the parent and a ten-minute expiry, signed with a key derived from the client secret.
2. Tesla shows its own consent screen (read vehicle information and location only), then sends the parent to `/api/tesla/callback?code=…&state=…`.
3. The server checks the state, swaps the code for tokens (the code's prefix names the region: `NA_` or `EU_`), lists the account's cars once and takes the first.
4. It seals `{refresh token, access token, expiry, region, car}` with AES-GCM under a key derived from `TESLA_CLIENT_SECRET`, bound to the family's id, and sends the parent to `/account?tesla=linked#<family>.<blob>`. A fragment never reaches any server.
5. The account page saves the blob with the parent's own session (`tesla_link_save`) and cleans the address.

Unlinking deletes the blob at once. Parents can also remove Groo in the Tesla app (Security & Privacy → Third-Party Apps), which stops the tokens on Tesla's side. Changing `TESLA_CLIENT_SECRET` makes every blob unreadable: families link again.

## Connecting from the car (one tap, no account)

The simple way, for a family that just wants Groo to know their Tesla. Nothing to sign up for, no pairing code, no phone.

1. Parked, in **Grown-ups**, the grown-up taps **Connect your Tesla**. The game sends the browser to `GET /api/tesla/login` (`CONNECT_URL` in `src/backend/tesla.ts`).
2. The server puts a one-time value in an `HttpOnly; Secure; SameSite=Lax` cookie on `/api/tesla` (ten minutes) and sends the browser to Tesla's sign-in page with a signed state saying "car" and that value.
3. Tesla asks the grown-up to sign in and allow vehicle information and location, then sends them to `/api/tesla/callback`. The server checks the state and that the cookie matches, so a sign-in started on another browser can't be finished in this car.
4. It swaps the code for tokens, finds the car, makes a new random secret for this car (32 bytes), seals the tokens bound to the secret's hash, and saves them with `tesla_car_create` (only the hash of the secret is stored, in `private.tesla_car_links`). Then it sends the car to `/?tesla=linked#tesla=<secret>`.
5. The game reads it with `takeConnectResult()`, which also cleans the address, keeps the secret on this device only (`GrooEngine.saved`), and gives `teslaCar` the token `carToken(secret)`, which is `Car <secret>`. It tells the grown-up the outcome (`CONNECT_SAYS`): linked, declined, expired, nocar, busy or failed.

**Disconnect** in Grown-ups calls `forgetCarLink(secret)` (`POST /api/tesla/car {forget:true}` with `Car <secret>`), and then the game drops the secret. Clearing the browser's data also loses the secret; the link is then never used and is forgotten after 90 days. The grown-up can also remove Groo in the Tesla app.

**Who can create a link.** Only our server: `tesla_car_create` is granted to `service_role` alone, and the callback calls it with `SUPABASE_SERVICE_ROLE_KEY` (Vercel, server only; docs/SECURITY.md). Without that key, `GET /api/tesla/login` and the callback send the car back with `?tesla=off`. So nobody can fill the table or use up the hourly cap by calling the database directly.

**Limits.** Reading, saving, spending and forgetting are callable signed out, so each needs the car's secret. New links are capped per hour for everyone together (config `tesla.car_links_per_hour`, default 20), so nobody can fill the table, and reads share the same daily request cap as family links. A link nobody has used for 90 days stops working and is deleted at the next new link. The Studio's Tesla tab counts **Cars linked**.

**Personal data.** No name, email or account; only Tesla's tokens (sealed) and the VIN inside the sealed blob. The car's position is never returned to the game, as for family links.

## Reading the car

`POST /api/tesla/car`, from a car with its own link (`Car <secret>`), a car the family linked to Groo (`Device <secret>`), or a parent (`Bearer`, with `{family}`):

1. one answer per family (or car) per 20 seconds, from memory;
2. refresh the access token when it is about to expire (Tesla rotates refresh tokens, so the new pair is sealed and saved at once);
3. count one request against today's budget (`tesla_spend`); over the cap → `429 {state:'budget'}` and Tesla is not asked;
4. `GET /api/1/vehicles/{vin}/vehicle_data?endpoints=drive_state;location_data`. Asleep → `{state:'asleep'}` (408, never woken). Otherwise `{state:'online', gear, mph, heading, route}`.

Asking for `location_data` shows the location-sharing icon on the car's screen, as Tesla requires.

## What it costs

Tesla bills Fleet API requests. The owner's account has a **$50 a month spending limit**, and Tesla's free monthly credit comes first. Groo's own cap is the config key `tesla.daily_requests` (default **300 a day, every family together**). At the commonly quoted $0.002 per data request that is at most about **$18 a month**, under the limit even before the credit. Change the cap in the Studio's configuration; `tesla_usage_today()` shows today's count. Third-party price lists disagree, so check Tesla's own billing page (developer.tesla.com → Billing and limits) before raising it.

How the game should spend it (the client enforces this): the gear only when a setup screen or a tap wants to know whether the car is in Park (at most every 15 seconds), and the route at most every 3 minutes while driving. A two-hour drive is then about 40 to 60 requests.

## Turning it on (owner)

1. Vercel, Production: `TESLA_CLIENT_ID`, `TESLA_CLIENT_SECRET` (done), then `GROO_TESLA=on`.
2. Deploy, and check that `https://car-groo.vercel.app/.well-known/appspecific/com.tesla.3p.public-key.pem` shows the key (no redirect, no login page).
3. Register the domain once: in the Studio, Settings → Tesla → **Register with Tesla** (needs `config.manage`). It should say the domain is registered and Tesla has the key on file.
4. Try it with `?flags=teslaLink` on `/account`: Connect your Tesla, approve on Tesla's page, come back to "Your Tesla is linked".
5. For cars connecting themselves (one tap, no account): Vercel, Production, server only: `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys, the secret key). Never a `VITE_` name.
6. When the game uses it (the voice chat wires `teslaCar` into the front page and the world engine), drive with `?flags=teslaLink`.

If Groo moves off `car-groo.vercel.app`, update the origin, the redirect and the public key's location in Tesla's dashboard, set `TESLA_SITE`, and register the new domain.

## In the game

`tesla.js` (from `src/tesla/`) is fetched only with `teslaLink` on, and only a car the family linked to Groo can read
(`Device <secret>`); without a link the reader asks nothing.

- **Setup:** Home opens immediately. The game requests location when the trip starts. If permission was already
  granted, detected movement pauses setup until the vehicle is still. Losing the signal alone does not unlock it.
  With the Tesla linked and movement no longer detected, the gear button can confirm Park for a minute.
  Motion cancels that confirmation. In-trip controls still require a positive parked reading.
- **Arrival moments:** while driving, the route is read at most every 3 minutes. Only the minutes left are used:
  "halfway there" (trips of 20 minutes or more), "about ten minutes to go" (18 or more) and "almost there" (8 or
  more), each once per destination. They are the `arrival` encounter (lines `arrive_half`, `arrive_ten`,
  `arrive_almost` in `content/family.txt`). The destination's name and position are never said, kept or sent on.
  Saying the name ("halfway to Grandma's!") waits for the owner's decision.

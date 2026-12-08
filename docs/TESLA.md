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

## Reading the car

`POST /api/tesla/car`, from a car the family linked to Groo (`Device <secret>`) or a parent (`Bearer`, with `{family}`):

1. one answer per family per 20 seconds, from memory;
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
3. Register the domain once: signed in to the Studio with `config.manage`, run `POST /api/tesla/register` (the Studio's console: `await fetch('/api/tesla/register',{method:'POST',headers:{authorization:'Bearer '+(await sb.auth.getSession()).data.session.access_token}})`). The answer should say `registered: true, key_on_file: true`.
4. Try it with `?flags=teslaLink` on `/account`: Connect your Tesla, approve on Tesla's page, come back to "Your Tesla is linked".
5. When the game uses it (the voice chat wires `teslaCar` into the front page and the world engine), drive with `?flags=teslaLink`.

If Groo moves off `car-groo.vercel.app`, update the origin, the redirect and the public key's location in Tesla's dashboard, set `TESLA_SITE`, and register the new domain.

## In the game

`tesla.js` (from `src/tesla/`) is fetched only with `teslaLink` on, and only a car the family linked to Groo can read
(`Device <secret>`); without a link the reader asks nothing.

- **Park to set up:** the front page is covered until the location says the car has been still (RULES section 0). With
  the Tesla linked, tapping the cover asks the car once: `P` opens the page for a minute, and real movement covers it
  again at once. Anything else, or no answer (asleep, over budget, not linked), keeps the location rule.
- **Arrival moments:** while driving, the route is read at most every 3 minutes. Only the minutes left are used:
  "halfway there" (trips of 20 minutes or more), "about ten minutes to go" (18 or more) and "almost there" (8 or
  more), each once per destination. They are the `arrival` encounter (lines `arrive_half`, `arrive_ten`,
  `arrive_almost` in `content/family.txt`). The destination's name and position are never said, kept or sent on.
  Saying the name ("halfway to Grandma's!") waits for the owner's decision.

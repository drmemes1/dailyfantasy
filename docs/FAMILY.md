# Family play (Phase B)

Everything here is built but switched **off** in `flags.json`. Try it with `?flags=rollCall,turnTaking,energy,familyGames,namesPack`.

## What each flag turns on

| Flag | What it does |
|---|---|
| `rollCall` | "Who's riding?" on the start screen (parked). Each person gets a first name or nickname, an age band (4 to 6, 7 to 10, grown-up), an avatar, a callsign and a favourite ride. One person can be marked as the driver. At the start of the trip Juniper greets each person. |
| `turnTaking` | Treasure questions go to one person, the kids, the grown-ups or the whole car, in turn. The question's difficulty follows whoever is asked (the youngest of them for a group). The driver is never asked, unless "the driver plays along" is ticked; then the driver answers out loud like everyone else. |
| `energy` | Calm, Lively or Non-stop on the start screen, little lines from Juniper between treasures, and a **Quiet time** switch in Ask Groo (parked). |
| `familyGames` | Five family games in the gaps between treasures, or on request from Ask Groo (parked). Share a moment saves a dated family moment card, shown on the start screen. |
| `namesPack` | Adds "Juniper says first names" to the roll call. See below. |

## How Juniper says names

Juniper's voice is recorded when the game is built, so she cannot say a name she has never heard. Each rider picks a **callsign** (Captain Comet, Star Scout, and so on, in `content/callsigns.txt`) and Juniper says that.

With the names pack on, a grown-up can tick **Juniper says first names**. The game then downloads Juniper's whole list of about 500 recorded first names (`content/names.txt`) in one file, about 2 MB, and looks the typed name up on the device. Because the whole list is downloaded, the server never learns which name the family typed. Names that aren't on the list use the callsign.

## The three layers and how energy changes them

| Layer | Lively | Calm | Non-stop |
|---|---|---|---|
| Little lines (never need an answer) | every 30 to 60 s | every 60 to 120 s | every 18 to 36 s |
| Beats (treasure questions, or surprise beats with the surprise layer on) | 15 to 25 s after the last beat ended | 40 to 60 s | 8 to 15 s |
| Family games (in a gap after an encounter) | every 5 to 8 min | every 8 to 13 min | every 3 to 5 min |

Pacing by chattiness is the owner's decision (December 2026); it applies on every trip, flag or not, and the Studio sets it (`encounters.*` settings, 5 to 600 s; the build copies them into the content bundle as `pacing`). A change in the Studio reaches the game at the next build, and only builds that read the database (`GROO_CONTENT_SOURCE=published`: today preview builds, not production). A treasure may come sooner when the road brings one, never before the shortest gap; on Lively nothing leaves more than 30 s of quiet. The gap restarts when anything that talks ends. Little lines wait 20 s after an encounter. A family game that is due gets the next gap, and the next treasure then waits after the game. Quiet time stops all three until it is switched off. The rules are in `family.js` (`Pace`) and tested in `tests/family.test.js`.

## The five family games (`content/games.json`)

| Game | How turns work |
|---|---|
| Ask each other | Juniper gives each person a question to ask the next person. The question suits the person being asked. |
| Share a moment | Everyone answers the same question. A family moment card is saved with the date, the question and who played. |
| Story chain | Juniper starts a story, each person adds the next part (two rounds for one or two people), and Juniper ends it. |
| Would you rather | Juniper asks, and each person says which they would choose. |
| Memory chain | Juniper starts a list; each person says the whole list and adds one thing. |

Without a roll call the games still work: Juniper asks "Who wants to go first?" and gives three open turns.

## What is kept, and where

- Riders and the energy setting: this browser only (`groo_family`). Only the fields listed above can be stored.
- Family moment cards: this browser only (`groo_moments`): the date, the game, the question and the first names of who played. **Nothing anyone says is recorded or kept.** The microphone only tells Juniper that somebody spoke.
- Nothing in this phase sends anything to a server.

## Trying it at a desk

```
?sim=sample&speed=20&riders=Mia:4-6,Leo:7-10,Mum:grown-up,Dad:grown-up:driver&energy=nonstop
```

`riders` makes a temporary family (never saved) and switches the family flags on; add `:joins` after `driver` for a driver who plays along. A log in the top left shows each layer as it fires (`&log=1` shows it on any drive). In a sped-up drive Juniper's recordings still play at normal speed, so the log's times stretch while she talks.

## Not done yet

- Quiet time "spoken": Juniper can't understand words yet (the microphone only measures loudness, so no audio leaves the car). Quiet time is a parked switch for now. `window.Groo.quiet(true)` and `window.Groo.play('story_chain')` are ready for on-device voice understanding later.
- Avatars are emoji. They depend on the car browser's emoji font; check in the Tesla.
- There are no grown-up trivia questions yet, so grown-ups get the 7 to 10 questions.

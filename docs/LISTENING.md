# On-device listening

Children answer out loud and Juniper understands them, with speech recognition running in the car's browser.
**Nothing a child says leaves the device**: no audio and no words, ever, to any server, log, analytics or storage.
Cloud speech for children (`childVoiceCloud`) stays off and is not part of this work.

Built in stages. The owner tests each stage in the car before the next.

| Stage | What | Status |
|---|---|---|
| 1 | Owner tester mode | built |
| 2 | Speech bench (tester page) | built: **run it in the car next** |
| 3 | Recognizer in the game (worker, downloads on the start screen while parked) | built: on for everyone (December 2026) |
| 4 | Answer matching (exact, fuzzy, sounds-alike, numbers, children's pronunciations) and voice commands | |
| 5 | Live overlay, practice mode, noise check, model switch | |
| 6 | Privacy tests for the game itself, the Grown-ups line | |

## Owner tester mode

- `tester.html`, opened from Grown-ups ("Tester tools", shown when tester mode is on or the `accounts` or
  `devicePairing` flag is on). Parked only, like every grown-up screen.
- Switched on by signing in with the owner's account: the page checks `my_admin_permissions()` holds `*` (the
  super-admin role, whose email is on the allow-list). Any other account is refused.
- Saved on this device only (`GrooEngine.saved`, key `tester`: the owner's user id and an end date 30 days ahead).
  Each visit by the owner renews it; another account signed in on the page switches it off.
- Tester mode changes no flags: the finished layers are on for everyone (RULES.md section 17, "Gameplay ships on by default"). It adds only the test tools: the tester page shows the bench, the voice test and the Hey Groo switch (docs/VOICE.md), and the game shows the tester overlay (`overlay.js`): seconds since the last beat, the longest gap this trip, and what was heard for each answer (on screen only, never kept).
- Tester mode never turns on any cloud speech for children: it does not touch the voice gate.

## The speech bench

Downloads each candidate model once (kept in the browser's cache for offline use), then recognizes 12 three-second
clips of synthetic voices (`bench/`, made with Piper; no real person recorded), clean and with simulated road noise
mixed in at about 5 dB. It reports download size, load time, the first result, time per clip, the slowest clip,
how many were heard right, frame rate on the page while it works, page memory, and WebGPU or WASM. Pass: every clip
within 3 seconds, no frame longer than 100 ms, and an average within 1.5 seconds (slower is a pass with a warning).
"Copy the results" puts a text summary on the clipboard.

"Try your own voice" (grown-ups) records three seconds into memory, shows what was heard and forgets both.

### Files and hosting

- Runtime: transformers.js 4.3.2 (npm) with onnxruntime-web. The worker (`src/listen/worker.ts`, built into
  `listen-worker.js`) loads `/vendor/ort/ort-wasm-simd-threaded.asyncify.wasm` (26 MB, shared by every model).
- Models (`listen/models.json`): downloaded from Hugging Face **at build time only** by `tools/fetch_models.py`, kept in
  `.cache/models` between builds and served from our own domain at `/models/<id>/`. The page never fetches a model
  or a script from anywhere else.
- `onnxruntime-node` and `sharp`, which transformers.js needs only under Node, are replaced by an empty package
  (`tools/empty-package`, npm `overrides`), so installs stay small.

### First results (this build machine, 9 December 2026)

Headless Chromium, 4 cores, no WebGPU, so WASM, single-threaded (no cross-origin isolation). Synthetic adult voices:
these numbers compare the models with each other; they say little about children. Silence around the speech is
trimmed first, as the game's listening window does.

| Model | Download | Load | Per clip | Slowest | Heard right, clean | With road noise |
|---|---|---|---|---|---|---|
| Moonshine tiny | 32 MB | 3.5 s | 0.13 s | 0.32 s | 8 of 12 | 3 of 12 |
| **Moonshine base** | 67 MB | 3.0 s | 0.27 s | 0.41 s | 8 of 12 | 7 of 12 |
| Whisper tiny (English) | 44 MB | 1.7 s | 1.90 s | 2.32 s | 7 of 12 | 8 of 12 |

Each also needs the 26 MB runtime once. "Heard right" here is plain transcription; stage 4 compares what was heard
with the answers the game expects ("Up to this" for octopus, "Hogwarts" for horse), which should recover many misses.
Whisper always works on a 30-second window, so it is slow for short answers. Moonshine base is the provisional pick,
with Moonshine tiny for slow devices; the car's own bench decides.

## In the game (stage 3)

With `onDeviceListening` on (on for everyone, owner's decision, December 2026), the start screen starts
`GrooEngine.onDeviceSpeech()` while the car is parked (front.js calls `warmListening()`), so the model is usually ready by the first question; (a small handle in `ondevice-lazy.ts`; the recognizer, `src/engine/voice/ondevice.ts`, is in `hear.js`, fetched on first use): the worker and Moonshine base download once and are kept by the browser. Each answer window records the clip (the gate allows it because it stays on the device), decodes it to 16 kHz,
trims the silence, recognizes it in the worker and drops it. The words go straight to `understand()`, so Juniper says
"You got it!" or "So close!" instead of "I heard you!". Until the model is ready, or if it fails to load, answers fall
back to loudness as before. Mini-games use the same `voice.listen()`, so they understand words too.

Not yet: unloading after five idle minutes, and the better answer matching of stage 4 (sounds-alike, numbers,
children's pronunciations). On this machine, synthetic clips: "Elephant", "I think it's a giraffe" and "Is it
Jupiter?" judged right (0.4 s each); "horse" and "seven" misheard.

## Privacy rules (hard limits)

- Audio is processed in memory in the worker and dropped when the window closes. It is never written to disk,
  storage, logs, analytics, error reports or the network.
- Recognized text is used for matching and then dropped; the game keeps only the outcome (right, wrong, not sure).
- Juniper never asks a child for a name, address, school, age or any personal detail.
- `tests/browser/listening.js` fails if the bench fetches anything from another host, sends anything (any request
  other than a GET), writes to local or session storage, or caches anything but the model and runtime files.

To check by hand: open the tester page, open the browser's network panel, run the bench, and filter by "Fetch/XHR"
and "Other": every request is a GET to this site's `/models/`, `/vendor/ort/` or `/bench/`.

## Checking a car before a ride

While parked, open Grown-ups, enable Microphone and tap Test answers. Wait for the local download if prompted and tap again. Allow microphone access, then say “elephant” when the listening prompt appears. Test from a passenger seat with the usual fan and music levels. Only the success message confirms recognition of that word. Playing Juniper's greeting checks the speakers alone. Start the ride by tapping Play. Auto rides leave the mic off by default. To enable it, turn on **Mic on auto rides** in Grown-ups while parked, allow microphone access, then use **Test answers**. Setup releases the input immediately. The switch remembers the choice on this device. Disabling Microphone also clears this choice.

On automatic start Groo checks for an existing browser grant. A missing permission query, a prompt or a denial leaves the mic closed. Start manually with **Let’s play** while parked if the browser forgets permission. Automatic rides use local speech only. The auto mic closes while the page is hidden and can reconnect when visible. Test on a second drive after closing and reopening the Tesla browser.

The game uses the bundled WebAssembly runtime. A failed or stalled Moonshine base load gets a fresh worker with Moonshine tiny. A failed recognizer can retry on a later answer window or reconnection, at most once every two minutes during a ride. If MediaRecorder is unavailable, Web Audio can supply mono samples for the same short, permitted answer windows. The game discards empty local transcripts and gives no answer credit for loudness alone. Hardware permissions, speech clarity and cabin noise still affect recognition.

Run the browser test filtered to “offline answers” with a built game. It blocks the main model, disables MediaRecorder, injects a synthetic microphone and takes the browser offline before testing the compact model.

## Microphone recovery from the map

While parked, open the top-right menu. If auto access was unavailable, tap **Enable microphone**. **Retry microphone** requests access again after a failed request, disconnection or silent input. If the browser blocks the request or exposes no input to websites, Groo cannot override it. A microphone disabled in Grown-ups stays disabled.

**Main menu → End ride and go home** waits for saved progress, closes the microphone and ends directions. **Stay on map** leaves the ride running. From Home, use **Grown-ups → Test answers** to verify spoken words before starting again.

## Passenger phone for trivia

While parked, open Grown-ups, enable Microphone and select Pair phone. Anyone who can scan the QR code can join, so only show it to a trusted passenger. The first pairing must complete within two minutes. Open the link on one phone, tap Connect microphone, allow access and keep that tab visible. A first model download needs an internet connection. Wait for the paired message on both devices before starting the ride. No account is necessary.

The car asks the phone to check one trivia answer at a time. Other games still use the car's controls. The phone opens its microphone stream on consent and reads audio only during indicated windows. It checks answers using its copy of the published question library. If a question is missing, the car uses its normal answer path. Tapping Disconnect on the phone stops its microphone. Hiding either page, closing the ride or losing the link ends pairing. A lost connection can take up to 16 seconds to detect. Pairing expires after four hours.

The browsers use Supabase Realtime Broadcast. A random 128-bit topic and independent 256-bit AES-GCM key are passed in the URL fragment and cleared on phone load. No key is sent to the relay. Only connection controls, public trivia IDs, turn IDs, durations, and a bounded answer result or command are sent, encrypted and padded. No database writes, replay subscriptions, names, child profiles, coordinates, audio or transcripts. The service can observe IP addresses, connection timing, and encrypted traffic. Without this opt-in the passenger code and relay are unused.

For a parked test use a published trivia question. Check a correct answer, a skip, a repeat, a quiet turn and a disconnect. Confirm an answer only earns once and the phone stops listening when hidden. Test again on the actual vehicle and phone before relying on this setup.

### Checking the last few turns while parked

Open the map menu after playing. Under the microphone status, **This device · Listening turns** counts completed voice windows on this browser while its mic was active. Each retry is a new turn. Words means the recognizer returned text, even if it misheard it. Sound only means activity without text. Quiet means the detector found no speech. Matched answers count accepted guesses, including retries. Paired phone answers are handled separately. The summary is in memory, never uploaded, and resets with the ride.

An exact supported question about the current crossing can also request its extra fact before the normal follow-up window. For example, “What are bridge cables made of?” on the suspension bridge card will play the answer and the cable fact. Other cards keep their own facts. A request for information does not earn a correct-answer star.

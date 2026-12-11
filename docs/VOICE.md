# Voice and AI (step F8, decision D4)

Juniper should understand what players say and answer like an adventure companion: answers judged by meaning, hints, "tell me more", voice commands, choices and family challenges, inside the game's limits. This file holds the design, the provider evaluation and the costs. The rules are in section 0 of `RULES.md`.

## Design

```
microphone window ─▶ privacy gate ─▶ speech-to-text ─▶ understand (on the device) ─▶ game
   (indicator on)      may audio leave?   (provider)      commands, answers by meaning     │
                        no ─▶ loudness only                         unsure ─▶ conversation ─▶ checked reply ─▶ voice
```

- **Listening windows.** The microphone opens only when the game asks (an answer, a choice, a command window), for a few seconds, with an indicator on screen (`VOICE_LISTENING`). Only that clip may be sent. Nothing listens in between; cabin conversation is never streamed.
- **Adaptive listening** (`createEndpoint`, `src/engine/voice/endpoint.ts`). The window learns the car's noise in its first half second, follows it as the road changes, and waits through pauses before deciding an answer is finished: 2 seconds for ages 4 to 6, 1.6 for 7 to 10, 1.2 for grown-ups. While someone keeps talking it stays open (up to 20 seconds), so long and hesitant answers are kept whole. The same code serves loudness-only play, so there is one listening path, not two.
- **The microphone** (`openMicrophone`, `src/engine/voice/browser.ts`) opens once after the tap that starts the trip, and is read only inside windows. A clip is recorded only when the gate allows it, and only for that window.
- **The privacy gate** (`createGate`, `src/engine/voice`) runs for every window:
  - `voice` and `voiceCloud` flags off: nothing leaves the device.
  - A child listening, or nobody known (guest mode): audio stays on the device unless `childVoiceCloud` is on **and** a parent's consent is recorded. Unknown listeners count as children.
  - Offline: on the device only.
- **Understanding on the device first** (`understand`, `src/engine/voice/understand.ts`). Free, instant and offline:
  - commands: pause, resume, repeat, skip, hint, tell me more, how many gems, a different game, "I don't know";
  - wishes: "I want to discover something about space";
  - answers by meaning: "I think it's a dinosaur", "a fwog" for a frog (young children's r/l/w and th), years and numbers as said, yes and no.
  - Tested against all 194 questions: every answer matches its own question, and fewer than 0.2% of other questions' answers count as right.
- **Conversation** (next): only what the device can't settle goes to the AI, with the encounter's question, answer, fact and the age band, never a name. The reply must fit a schema (what to say, at most a few sentences; whether the answer was right) and pass the same checks as content (no contact details, allowed topics) before Juniper says it. Otherwise a recorded line plays.
- **Speaking.** Recorded clips stay for everything known in advance. New sentences are spoken by a text-to-speech provider; a child's nickname is never sent to it (section 11 of `RULES.md`).
- **Fallback.** When the network or a provider fails (2.5 seconds at most), the window still reports that someone spoke, and the game plays on with its recordings.
- **Events** carry what kind of thing was understood (`VOICE_UNDERSTOOD`: command, topic, answer, unclear), never the words.
- **In the game today** (behind the `voice` flag): the treasure question understands answers ("You got it!" when right, "So close!" when nearly, still praise when not), "say it again" repeats the question, and "I don't know" or "skip" goes gently to the answer. With `voiceAi` on as well: "Can I have a hint?" gets one clue without the answer and another try; words the device can't settle are judged by meaning; after the answer, "tell me more" gets one more true fact. Juniper says she is a computer helper once a trip before her first AI sentence (`v_ai_hello`). Riders' names are removed before anything is sent (`withoutNames`). Gems and topic wishes are understood and wait for their pre-written lines. `?ai=mock` answers from the content itself, for simulated drives.
- **Simulated drives** use `scriptedSpeech` (`?say=…`), which sends nothing anywhere. `tests/simulated-drives/voice.js` checks answers, commands, the indicator, the gate and that voice off changes nothing.

## Providers (researched 8 December 2026)

The OpenAI, Deepgram and ElevenLabs sites (and one Tesla news site) were not reachable from the research session, so their figures come from search excerpts of the vendors' own pages. **Check each price and policy on the live page before a key is turned on.** Prices marked * are unverified.

### Speech-to-text

| Provider | Price | Children and noise | Retention and training |
|---|---|---|---|
| **OpenAI gpt-4o-mini-transcribe** | $0.003 a minute | Whisper family: the best published results on children's speech | Transcription keeps no abuse-monitoring copy and can have zero data retention. **OpenAI requires an approved zero-retention account before any under-13 data** |
| OpenAI gpt-4o-transcribe | $0.006 a minute | as above | as above |
| Deepgram Nova-3 | $0.0077 a minute* | no published data on children | **Trains on audio by default**; every request must send `mip_opt_out=true`, then nothing is kept |
| Google Chirp | $0.024 a minute without logging ($0.016 only if Google may train on it: not acceptable) | none found | not logged by default |
| ElevenLabs Scribe | $0.22 to $0.39 an hour (pages disagree) | none found | zero retention only on enterprise plans |
| AssemblyAI streaming | $0.15 to $0.30 an hour* | none found | zero retention for streaming after opting out of training |
| On the device: Moonshine, Whisper tiny, Vosk | free; 40 to 400 MB download | much weaker on children in noise; untested on the car's computer | nothing leaves the device |

### Text-to-speech

| Provider | Per 1,000 characters | Notes |
|---|---|---|
| **Piper in the browser** | free | **The same voice as Juniper's recordings**; download size to measure |
| Google Cloud TTS | $0.004 to $0.03 (1 to 4 million characters free a month) | |
| Deepgram Aura-2 | $0.03 | streaming |
| OpenAI gpt-4o-mini-tts | about $0.015 a minute* | **Shuts down 6 January 2027** (OpenAI moves speech to its Realtime API): not offered |
| ElevenLabs Flash | $0.05 | the most natural and fastest; zero retention only on enterprise plans |
| Kokoro (in the browser) | free | about 90 MB; a different voice from Juniper's |

### Conversation (per million tokens: input / cached input / output)

| Model | Price | Notes |
|---|---|---|
| **Claude Haiku 5.5** | $0.10 / $0.01 / $0.50 | Not kept by default and never used for training without permission. Zero retention by arrangement with Anthropic. Anthropic's rules for products used by minors: say it is an AI, comply with COPPA publicly. |
| Claude Sonnet 5.5 | $2 / $0.10 / $10 | for harder conversations, if needed |
| OpenAI GPT-5 nano | $0.05 / $0.005 / $0.40 | logs kept 30 days without zero retention |
| Gemini Flash-Lite | $0.25 / – / $1.50 | the direct API keeps logs up to 55 days; zero retention only through Vertex AI |

No vendor takes on COPPA for us: every one puts it on the customer.

## Cost per drive

A 60-minute drive with 40 listening windows (about 3.3 minutes of audio sent), 40 AI turns and about 2,500 characters of new speech:

| Stack | Per drive | Per 100 drives |
|---|---|---|
| **Recommended:** gpt-4o-mini-transcribe + Claude Haiku 5.5 + Piper in the browser | **about 1.5 to 2 cents** | **about $1.40 to $1.80** |
| Same with Deepgram for speech-to-text | about 3 cents | about $3.30 |
| Highest quality: gpt-4o-transcribe + Claude Sonnet 5.5 + ElevenLabs | about 21 to 27 cents | about $21 to $27 |

Answers matched on the device cost nothing, so real use should be lower than this.

## Recommendation

1. **Speech-to-text: OpenAI gpt-4o-mini-transcribe**, one short clip at a time through our server, with the expected answers as a hint. Cheapest, and the best published evidence on children's speech. **Deepgram Nova-3** (with `mip_opt_out=true` on every request) as the second provider behind the same interface.
2. **Conversation: Claude Haiku 5.5**, with a fixed system prompt that keeps it inside the game, structured replies, and the content checks on every reply.
3. **Text-to-speech: Piper in the browser**, so new sentences sound like the Juniper families already hear. No cloud voice (the owner's decision, 8 December 2026).
4. **Before choosing for good: a bake-off** on consented adult recordings and synthetic child-like speech mixed with real cabin noise, scoring accuracy and delay for OpenAI, Deepgram and ElevenLabs.
5. **Before children's voices go anywhere:** zero-retention agreements with the chosen vendors (OpenAI requires one for under-13 data), the privacy review, and verifiable parental consent.

## Open risks

- **Tesla microphone.** A 2026 Tesla software update reportedly lets websites ask for the cabin microphone, but reports say only on AMD Ryzen cars and possibly only while parked. If the car cuts the microphone while driving, voice in the car uses a paired phone or tablet instead. We never work around the car's limits. This needs the in-car test on the diagnostics page.
- **Connection.** Every window needs a round trip; the fallback (loudness and recordings) and the on-device understanding keep the game going in tunnels and dead zones.
- **Delay.** About 1 to 2 seconds per turn is expected; answers matched on the device skip the AI entirely.
- **Children's accuracy** in a noisy car is unpublished for every vendor: our own bake-off decides.

## Anthropic's rules for products used by children

Read on 8 December 2026: "Responsible Use of Anthropic's Models: Guidelines for Organizations Serving Minors" (support.claude.com, article 9307344) and "Child safety guidance for developers" (article 15591275). Recheck both before launch.

| Rule | Must or should | How Groo meets it |
|---|---|---|
| Tell users they are talking to an AI, not a person | **must** | Juniper says `v_ai_hello` once a trip, before her first AI answer. Parents read `AI_NOTICE` (`src/engine/ai`) before switching AI answers on |
| Follow the Usage Policy, including all child-safety rules | **must** | Bounded prompt, both filters, no images, no uploads, no contact between users |
| Comply with children's privacy laws (COPPA) and say so publicly | should (our responsibility) | Legal review before launch; children's audio and AI answers stay behind flags until then |
| Age checks: only intended users | should | Only a signed-in grown-up, or a car a grown-up linked to the family, can reach the AI endpoints (`guard`); children have no accounts. An unlinked car with nobody signed in gets no AI answers |
| Content moderation and filtering | should | What was heard is checked before it is sent (`checkHeard`: contact details, off-limits words, attempts to instruct the AI); every reply is checked before Juniper says it (`checkReply`) |
| Monitoring and reporting | should | Metrics on every turn (dropped replies and why, never content); "report this answer" (`/api/report`) keeps Juniper's words for a person to review; logs for transparency reporting |
| Child-safety system prompt from Anthropic | should, where offered | Not published; ask Anthropic for it when the key is set up and add it to `SYSTEM_PROMPT` |
| Report apparent CSAM to NCMEC (US law) | **must** if it ever occurs | Groo takes no images or uploads and has no contact between users; reports name the process if anything is found |

Anthropic audits organizations serving minors and can suspend accounts that don't have these safeguards.

**Models.** Live answers: Claude Haiku 5.5 (`MODELS.live`; a child is waiting). Drafting questions, facts and voice lines in the Studio: Claude Sonnet 5.5 (`MODELS.draft`), with batch processing (50% off) because a person reviews every draft anyway.

**Saved answers.** Hints, "tell me more" and wishes don't depend on what the player said, so each reply is saved by question, age and step, in the game for the trip and on the server, and costs nothing the second time. The pregenerated voice library will hold the common ones ahead of time.

## Speaking

The owner chose (8 December 2026) to use only Anthropic's API for AI, with no cloud voice (no ElevenLabs, Google or OpenAI speech). Anthropic's API has no audio in or out, so:

- **Juniper's voice:** her recordings for everything known in advance (Piper, made at build time), and **Piper in the browser** for new sentences, the same voice, on the device. Until Piper in the browser is measured on the car, new sentences are shown on screen. The interface (`TextToSpeech` in `src/engine/ai`) stays, so a provider can be added later without touching the game.
- **Listening:** on-device understanding first (free). The speech-to-text server (`api/stt`, OpenAI or Deepgram) stays built but dormant: it costs nothing and sends nothing until a key and `GROO_STT=on` are set.

Server settings (Vercel environment variables, never in the repository):

| Variable | What |
|---|---|
| `GROO_AI`, `GROO_STT` | `on` to switch each paid service on |
| `GROO_VERCEL` (the Anthropic key; `ANTHROPIC_API_KEY` also works), `GROO_AI_MODEL` | Juniper's answers (default `claude-haiku-5-5`) |
| `OPENAI_API_KEY` or `DEEPGRAM_API_KEY`, `GROO_STT_PROVIDER`, `GROO_STT_MODEL` | speech-to-text (default OpenAI `gpt-4o-mini-transcribe`) |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | checks the caller: a grown-up's session (`Bearer`, at `/auth/v1/user`) or a linked car's secret (`Device`, with `device_call` op `whoami`, migration `20261208181708_device_whoami.sql`) |

## Hey Groo (the owner's tester car, December 2026)

A player says "Hey Groo" (or "Juniper"), then a question; Juniper answers in two short sentences and speaks it with a cloud
voice. The owner approved this for their own car first, with a $10 monthly cap.

- **Listening stays in short windows.** A 4-second wake window a few seconds after each beat, once per gap, with the
  listening indicator and "Say "Hey Groo" to ask me anything" on screen; "Hey Groo, …" also works inside any answer window.
  A window where nobody says it leaves the pace as it was. Recognition is on the device (`onDeviceListening`).
- **Only text leaves the car:** the question's words, with riders' names replaced by "friend", to `api/ai` (`ask:
  'question'`, Claude Haiku 5.5, the same character prompt and checks), then Juniper's checked reply to `api/tts`. Never
  audio, never a name. Nothing is stored; the server log has counts, timings and cost only.
- **Exactly two sentences.** The prompt asks for two short sentences, 30 words at most, and the server cuts anything after
  the second sentence (`firstSentences` in `src/engine/ai`), whatever the model sends.
- **"Tell me more" for grown-ups.** After each answer a 5-second window opens ("Grown-ups: say "tell me more"" on screen).
  "Tell me more", "why…", "how…" or "explain…" sends `ask: 'followup'` with the question and Juniper's last answer (names
  out). The last answer goes as `alreadySaid` (not as the encounter's fact, which made her repeat it) and the task asks
  for a different fact, one step further or sideways; Juniper says it in two more sentences, pitched at the youngest rider. One per answer, and it
  counts toward the 30. The last answer is held in memory only until that window closes.
- **A thinking clip** (`hey_think`) plays at once while the answer is fetched; `hey_sorry` if it fails or is dropped.
- **Limits:** 30 questions a trip (`hey_limit`), and every paid call from the tester car checks the month's spending first
  (`tester_car_budget`, `GROO_MONTHLY_CAP_USD`, $10 unless set) and adds its cost afterwards (`tester_car_spend`, table
  `paid_spend`: amounts and counts per month and service).
- **The tester car's pass:** tester.html, tester mode on, "Turn Hey Groo on for this car" (the owner, signed in). The server
  keeps only its hash (`tester_cars`); a new pass revokes the old one; "Turn Hey Groo off" revokes it. The servers accept it
  as `Tester <pass>` on `api/ai` and `api/tts` only; it does nothing anywhere else, and no other account can issue one.
- **The cloud voice is one interface** (`CloudVoice` in `src/server/tts.ts`: `speak(text, { character, style, mode })`).
  **ElevenLabs voices every character** (`ELEVENLABS_API_KEY`, server only): the recorded model for the library, the live
  model for Hey Groo answers, the same voice in both. **OpenAI `gpt-4o-mini-tts` is the fallback only**, used when an
  ElevenLabs call fails (or before ElevenLabs is set up), with Juniper's style instruction (`JUNIPER_STYLE`).
- **Narration settings** are in the Studio's Settings (`game_config_keys` `narration.*`, read through `get_public_config`,
  cached a minute): provider, `voice_juniper`, `voice_goblin`, `voice_creature`, `voice_narrator` (empty: Juniper's voice),
  `model_recorded` (default `eleven_v3`), `model_live` (default `eleven_flash_v2_5`), the price per 1,000 characters of each
  (set them from your ElevenLabs plan) and a monthly cap. The model IDs are settings because ElevenLabs renames models.
- **Samples (tester.html, "Juniper's voice (ElevenLabs)")**: the same greeting, question and silly gag with the best and the
  fast model, made on first play with the car's pass; each says which voice actually spoke.

| Variable | What |
|---|---|
| `GROO_AI`, `GROO_STT` | `on` to switch each paid service on |
| `GROO_VERCEL` (the Anthropic key; `ANTHROPIC_API_KEY` also works), `GROO_AI_MODEL` | Juniper's answers (default `claude-haiku-5-5`) |
| `OPENAI_API_KEY` or `DEEPGRAM_API_KEY`, `GROO_STT_PROVIDER`, `GROO_STT_MODEL` | speech-to-text (default OpenAI `gpt-4o-mini-transcribe`) |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | checks the caller: a grown-up's session (`Bearer`, at `/auth/v1/user`) or a linked car's secret (`Device`, with `device_call` op `whoami`, migration `20261208181708_device_whoami.sql`) |

## Hey Groo (the owner's tester car, December 2026)

A player says "Hey Groo" (or "Juniper"), then a question; Juniper answers in two short sentences and speaks it with a cloud
voice. The owner approved this for their own car first, with a $10 monthly cap.

- **Listening stays in short windows.** A 4-second wake window a few seconds after each beat, once per gap, with the
  listening indicator and "Say "Hey Groo" to ask me anything" on screen; "Hey Groo, …" also works inside any answer window.
  A window where nobody says it leaves the pace as it was. Recognition is on the device (`onDeviceListening`).
- **Only text leaves the car:** the question's words, with riders' names replaced by "friend", to `api/ai` (`ask:
  'question'`, Claude Haiku 5.5, the same character prompt and checks), then Juniper's checked reply to `api/tts`. Never
  audio, never a name. Nothing is stored; the server log has counts, timings and cost only.
- **Exactly two sentences.** The prompt asks for two short sentences, 30 words at most, and the server cuts anything after
  the second sentence (`firstSentences` in `src/engine/ai`), whatever the model sends.
- **"Tell me more" for grown-ups.** After each answer a 5-second window opens ("Grown-ups: say "tell me more"" on screen).
  "Tell me more", "why…", "how…" or "explain…" sends `ask: 'followup'` with the question and Juniper's last answer (names
  out). The last answer goes as `alreadySaid` (not as the encounter's fact, which made her repeat it) and the task asks
  for a different fact, one step further or sideways; Juniper says it in two more sentences, pitched at the youngest rider. One per answer, and it
  counts toward the 30. The last answer is held in memory only until that window closes.
- **A thinking clip** (`hey_think`) plays at once while the answer is fetched; `hey_sorry` if it fails or is dropped.
- **Limits:** 30 questions a trip (`hey_limit`), and every paid call from the tester car checks the month's spending first
  (`tester_car_budget`, `GROO_MONTHLY_CAP_USD`, $10 unless set) and adds its cost afterwards (`tester_car_spend`, table
  `paid_spend`: amounts and counts per month and service).
- **The tester car's pass:** tester.html, tester mode on, "Turn Hey Groo on for this car" (the owner, signed in). The server
  keeps only its hash (`tester_cars`); a new pass revokes the old one; "Turn Hey Groo off" revokes it. The servers accept it
  as `Tester <pass>` on `api/ai` and `api/tts` only; it does nothing anywhere else, and no other account can issue one.
- **The cloud voice is one interface** (`CloudVoice` in `src/server/tts.ts`); `GROO_TTS_PROVIDER` picks the provider. The
  model is OpenAI `gpt-4o-mini-tts` with Juniper's style instruction (`JUNIPER_STYLE`: "warm, playful storyteller for
  young children, unhurried, smiling, natural pauses"), about $0.015 a minute (counted at $20 per million characters).
- **Voice samples (tester.html, "Juniper's voice: pick one"):** six voices (coral, sage, shimmer, nova, fable, marin) saying
  the same greeting, question and silly gag, made on first play through `api/tts` with the car's pass (the request may
  name any voice on the `VOICES` list, nothing else) and kept on the page until it closes. The owner picks a letter; that
  voice goes in `GROO_TTS_VOICE` and `content/voice.json`, and the recorded library is made in it.

| Variable | What |
|---|---|
| `GROO_TTS` | `on` to switch the cloud voice on |
| `ELEVENLABS_API_KEY` | ElevenLabs (server only, Sensitive) |
| `GROO_TTS_VOICE` | the OpenAI fallback's voice (default `coral`) |
| `GROO_MONTHLY_CAP_USD` | the tester car's monthly cap on paid calls (default 10) |

## Recording the library (ElevenLabs, owner's decision, December 2026)

Content changes daily for a while, so recording is cheap to redo.

- **Draft or final.** Every line is a draft (the fast model, `narration.model_live`) or final (the best model,
  `narration.model_recorded`), always in Juniper's voice (`narration.voice_juniper`). `content/recording.json` lists what
  starts final: greetings, praise and reactions, prompts, numbers, roll call, tutorial lines, mini-game rules. Names are
  always final. Everything else starts as a draft. **Mark final / Mark draft** in the Studio (Library, in bulk; Voice, per
  line) overrides it (table `voice_line_status`).
- **Cache by exact text + voice + model.** A recording's id is sha256 of `text|voice|model`
  (`src/voice/plan.ts`, mirrored in `tools/voice_clips.py`). The audio is in the public-assets bucket at
  `voice/<hash>.mp3` and listed in `voice_clips`. Editing a line re-records only that line; an unchanged line is never
  recorded again, whatever deploys or rebuilds happen. The build keeps downloads in `.cache/voice-clips/`.
- **Recording is a Studio action, never automatic.** The Voice page shows what is waiting (new, edited, final upgrades,
  voice or model changes) with characters and cost. Record sends chunks of up to 20 lines (5,000 characters) to
  `api/record`, which calls ElevenLabs with the server's key, uploads with the staff member's own session and files the
  recording. A batch over 20,000 characters asks for an explicit OK with the count and cost. If ElevenLabs fails, the line
  stays unrecorded: the OpenAI fallback never enters the library. The month's cap is `narration.monthly_cap_usd`.
- **A voice or model change is a full re-record.** Settings warns with the total lines, characters and cost before saving,
  and nothing records until someone starts it on the Voice page. Until then the build keeps the earlier recordings
  (listed as "old voice").
- **What the game plays.** The build takes, for each line, the recording for its exact words: its own model in the current
  voice, else the other model, else an earlier voice. Lines nobody has recorded are spoken by Piper. The old-voice check is
  in the build log and in `voice/report.json` (shown on the Voice page). Recorded lines are 64 kbps, names 32 kbps; audio
  loads by need, so the start-up size does not change.
- **Landmarks.** Only those near home (`content/landmarks.json` home area) are recorded in batches; the rest are recorded
  the first time a trip comes near them.
- **Credits are the real limit** (Starter: 30,000 a month, $6; best model `eleven_v4` 1 credit a character, about $0.20
  per 1,000; fast model `eleven_v4_turbo` 0.5, about $0.10). The Studio shows credits beside dollars everywhere.
  `api/credits` reads ElevenLabs' own count (`/v1/user/subscription`); if the key may not read it, an estimate from what
  Groo recorded and answered this month (`voice_month_usage()`), labelled as such. Recording stops while
  `narration.credit_reserve` (3,000) credits are left; a live answer the credits can't cover is refused (402) and Hey Groo
  plays the recorded `hey_sorry` line, never the OpenAI voice (nor when ElevenLabs itself reports the quota spent).
- **This month's plan** (Voice page): every final line; then drafts for questions and answers, gags, dares,
  would-you-rathers and mini-games, in that order (how often the game schedules each kind; there are no play counts in
  the cloud) and by each beat's weight; then landmarks near home if credits remain, otherwise each on first approach.
  It never jumps the order. The rest waits for next month and is listed on the page.
- **Overview.** Characters recorded this month, split into new lines, edited lines and final upgrades (and re-records and
  landmarks), from `admin_voice_usage()`.

## Recording on Turbo, upgrading the final lines later (owner, December 2026)

The library records with Eleven v4 Turbo (0.5 credits a character, $0.10 per 1,000): `narration.model_recorded` and `narration.model_live` are both `eleven_v4_turbo`. Final lines use the recorded model and drafts the live one, so the draft/final marking still matters: setting `narration.model_recorded` back to Eleven v4 records only the final lines again, never the drafts. The Voice page's "Upgrade the final lines" card shows that cost in credits (the model and its rates are `narration.upgrade_*`, which change nothing by themselves), and the Settings warning names only the group a model change records again.

## Even lines (owner, December 2026)

Recorded lines sounded uneven from one to the next. What keeps them even:

- **The same request for every clip.** `VOICE_SETTINGS` in `src/server/tts.ts`: stability 0.75 (high, so the tone varies less), similarity 0.8, style 0.15, speaker boost on; and one fixed `seed` (`VOICE_SEED`). Recorded and live lines alike. Changing them changes how every line sounds, so it means recording again.
- **The lines around it.** The Studio sends each line's neighbours in the game's own order as `previous_text` and `next_text` (never for a name). A model that refuses them is asked again without them, and remembered.
- **Made even as it plays.** `voiceplay.js` (`src/voiceplay`, using `src/engine/voice/smooth.ts`; fetched with together.js when a trip starts, never start-up code) plays every clip in the game, the names pack, Hey Groo's answers and the Studio's listen-through: silence before and after is cut, then the same 60 ms lead-in and 160 ms tail are added; the speech is brought to the same level (about -20 dBFS RMS, peaks under full scale); and consecutive clips crossfade over 80 ms.
- **No old voice.** A line with no ElevenLabs recording ships no audio (`tools/voice_clips.py`, `build.py`). On the owner's tester car the game says it live with the fast model, once: the clip is kept in the browser's cache (`groo-voice-fill`, its address holds the voice, model and line) and played from there afterwards, up to 40 new lines a trip. Everywhere else it is skipped with a short pause. Names are never said live. Piper speaks only in desk builds that can't read the project at all (the tests, local runs); a Vercel build never ships it.
- **The Voice page** shows how many lines are still unrecorded, and "Listen through" plays 20 random recorded lines in a row the way the game does.

## Comparing models (tester.html)

`tester.html`, with tester mode and Hey Groo on for the car, lists every speech model ElevenLabs offers the account (read live from ElevenLabs), with:

- credits a character;
- dollars per 1,000 characters (the plan's price of a credit: $0.20 per 1,000 on Starter);
- what the whole library would cost with that one model: credits, dollars and months of the plan, keeping the reserve back each month;
- what 100 live answers of about 150 characters would cost.

Each model has the same three sample lines in Juniper's voice. Only the tester car may name a model (`api/tts` with `model`), only one ElevenLabs lists for speech right now, and a chosen model never falls back to OpenAI. Each sample's credits come back in `x-groo-credits` and count toward the car's cap. Picking a model for the game is still done in the Studio's Settings.

## Grown-up test (OpenAI listening, Anthropic thinking)

For adult testers only. Children's voices never leave the car: the gate refuses whenever anyone riding is an Explorer
or nobody is set up (unknown counts as a child).

1. In Vercel (Production): `OPENAI_API_KEY`, `GROO_STT=on`, `GROO_AI=on` (`GROO_VERCEL` already holds the Anthropic key).
2. Open the game with `?flags=voice,voiceCloud,voiceAi,devicePairing,accounts`.
3. Grown-ups, Link this car, and approve the code from the family account. Both servers accept the car's link.
4. Set up riders as Grown-ups only, and play. Without a link, both servers refuse and Juniper plays her recordings.

## Switching it on

| Flag | What it does | When |
|---|---|---|
| `voice` | Listening windows, on-device understanding, voice commands | after in-car testing |
| `voiceCloud` | Clips from grown-ups may go to the speech provider | after the owner approves the providers and costs |
| `voiceAi` | Juniper's AI answers (hints, tell me more, wishes, judging unclear answers); off until a parent switches it on after reading the AI notice | after keys, the owner's approval and in-car testing |
| `childVoiceCloud` | Clips may go out while a child is listening (also needs recorded consent) | after the privacy review, zero-retention agreements and verifiable parental consent |

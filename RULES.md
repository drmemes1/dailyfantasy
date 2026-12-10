# GROO — Product Vision & Development Rules V2.0

This document supersedes all previous project rules and briefs wherever they conflict.

## 0. Rules that never bend (added December 2026 with the family and community brief)

These are stricter than some sections below and win wherever they differ (notably sections 9, 13 and 15).

* Nobody touches the screen while the car is moving. Setup and all browsing happen while parked.
* Praise only. Nothing rewards speed. Slow, calm visuals.
* Children never have accounts of their own. Only a parent signs in; children are player profiles under the parent's family account, with random (pseudonymous) ids. A child's email, full name or date of birth is never asked for. Nicknames and age bands stay on the device.
* A child's progress (collections, gems, rides, avatars, missions, achievements) syncs to the cloud only after verifiable parental consent, and only once the privacy review is done. Until then children's cloud sync stays switched off; development uses synthetic profiles and adult testers. Guest mode, with nothing sent anywhere, always stays available. (Decision D2, December 2026.)
* Parents can export everything and delete the account and all its data. No precise location history is kept.
* The microphone listens only in short windows the game opens, with a clear indicator on screen. Cabin conversation is never streamed or uploaded continuously. Only the short clip needed for one gameplay moment may go to an approved speech service, which must keep as little as possible, never train on it and never build voiceprints. Sending children's voices to a speech service stays switched off until the privacy review and parental consent are in place; development uses adult testers and synthetic audio. (Decision D4, December 2026.)
* Juniper's AI conversation stays inside the game: gameplay and age-appropriate learning only, never an open chatbot. Its answers are checked before a child hears them, and a child's nickname never goes to an AI or voice service.
* Nothing written by the public reaches a child without review.
* No contact of any kind between contributors and children.
* Real place names are shown. Keep the map attribution visible.

Voices and names (owner's decisions, December 2026, as the parent and the owner):

* Every word the characters speak comes from a voice service (ElevenLabs; OpenAI only as the fallback). Only the
  characters' own lines go to it as text, never what anyone said and never audio.
* Riders' names: the owner, as their parent, allows their own family's first names to be sent as text to the voice
  service so they can be recorded (three tones: excited, curious, gentle). For any other family a rider's name is
  recorded only if a parent opts in; otherwise Juniper uses the bundled public names list (matched on the device) or
  says no name. A name recorded this way is never linked to the child, a family id or a place on the server.
* Live "Hey Groo" answers (the AI and the live voice) are on only for the owner's car and for families whose parent opts
  in. The recorded library is on for everyone.

What this changes below:

* Section 9: accounts are for adults only (parents, contributors, reviewers, admins). Children are profiles inside a parent's family account, synced only as above.
* Section 11: Juniper cannot say a child's typed name with server text-to-speech, because that would send the name off the device. Names are spoken from recordings bundled with the game, or replaced by the avatar's callsign.
* Section 15: community features connect adults to the review team only, never to children.

VISION.md section 10's "cloud-synced progress" is allowed under decision D2, with the safeguards above.

## 1. Product vision

Groo is an open-world, location-based family adventure game that transforms ordinary travel into an interactive experience.

Think Pokémon Go for family travel, combined with exploration, education, digital collecting, customization and discovery.

The real world is the game board. Every journey should feel like an opportunity to discover something new, whether it is a five-minute drive to school or a family road trip across the country.

Groo is not simply a trivia game. Trivia is one of many possible gameplay mechanics.

Our guiding principles:

* Make ordinary journeys extraordinary.
* Encourage curiosity about the real world.
* Give players a sense of ownership and progression.
* Create experiences the entire family can participate in.
* Make every journey feel a little different.
* Prioritize fun without compromising safety.

## 2. Platform and accessibility

Groo is a browser-first game, with the Tesla browser as a primary target.

It should also support phones, tablets, computers and other compatible in-car browsers.

Do not unnecessarily restrict the technology stack to accommodate the original prototype.

Modern frameworks, databases, APIs, cloud services, AI models, mapping libraries and rendering engines are permitted when they meaningfully improve the experience.

Maintain a lightweight, performant experience on older Tesla hardware. Provide graceful fallbacks when particular browser capabilities are unavailable.

Do not require Tesla ownership.

### Start-up code (owner's standing rule, December 2026)

* Start-up code holds only what every trip needs in its first seconds: the map, the car, Juniper's first line, the beat scheduler and star counting.
* Everything else loads on demand: mini-games, the garage, the shop, the collection, Ask Groo, the Tesla layer, tester tools and parked screens.
* Content (questions, gags, art, voice clips, landmark data) is never part of the start-up code. It loads and caches separately, by area and by need.
* The world can grow without limit; the start-up size must not grow with it. The limit is checked on every push (`tests/browser/screens.js`). Raising it needs the owner's say-so each time, with the reason.

## 3. Gameplay modes

Groo should have three distinct gameplay modes.

### Car Mode

Designed for a shared front-facing vehicle display.

* Passive, smoothly moving geographic map where permitted.
* Audio-first storytelling and gameplay.
* Automatic discoveries and treasure collection.
* Passenger voice interaction.
* No required driver participation.
* No touch-based gameplay while moving.
* No distracting animations, flashing effects or urgent visual notifications.
* Audio-only fallback when visual gameplay is inappropriate or restricted.
* Never circumvent manufacturer-imposed safety restrictions.

### Passenger Mode

Designed for passengers using their own phone, tablet or compatible rear entertainment screen.

* Interactive map exploration.
* Collection management.
* Mini-games.
* Avatar and vehicle customization.
* Interactive discoveries.
* Family multiplayer challenges.
* Touch and voice interaction.

### Free Explore / Parked Mode

A fully interactive experience without the limitations of the front-facing in-motion display.

Players can freely explore the world map, customize their vehicles, browse collections, discover educational content, plan expeditions and interact with the broader Groo world.

Groo should also be enjoyable at home without requiring a physical journey. Virtual exploration should have its own progression opportunities.

When vehicle motion cannot be reliably determined, default the front-screen experience to the more restrictive mode.

## 4. The open world

The real geographic world is the foundation of Groo.

Use real roads, bodies of water, parks, mountains, towns, cities, buildings and landmarks wherever reliable map data is available.

Real geographic names are permitted and encouraged.

Players should be able to recognize the places through which they are traveling.

**Places are always real** (owner's decision, December 2026). Groo never gives a real place a made-up name, and never invents a place: every school, river, park, bridge and landmark it names is the real one, with its real name from the map. Discovering real places is part of the game: when the car passes one, Juniper tells its fun fact straight away (owner's decision, December 2026: no asking first); only a longer fact, one with a `more` part, ends with "Want to hear more?" and waits for a yes. The discovery cooldown keeps places close together from all firing. She never repeats a fact the family has already heard, and places they have heard about become their collection in the Garage (a name and a kind only, kept on the device; never where or when).

The world may contain additional fictional layers on top of real places, never instead of them, including:

* Hidden treasures.
* Discoverable animals and creatures.
* Fossils and gemstones.
* Traveling merchants.
* Expedition sites.
* Seasonal events.
* Virtual characters.
* Educational encounters.
* Hidden worlds and themed environments.

Events should be influenced by geography, time of day, season, previous discoveries, player interests and selected expedition themes.

Repeated journeys should not always produce identical experiences.

Clearly distinguish fictional game content from factual information about real locations.

Never require a driver to change routes, stop unexpectedly, speed up or travel farther to obtain a reward.

## 5. Core gameplay and progression

The primary gameplay loop is:

Explore → Discover → Learn → Collect → Customize → Explore again.

Gameplay may include trivia, riddles, audio recognition, storytelling, observation challenges, imagination exercises, family challenges, educational mini-games and contextual discoveries.

Do not limit gameplay to answering questions.

The encounter engine should be modular and extensible, allowing new experiences to be introduced without rewriting the entire game.

Progress should persist across journeys and devices.

## 6. Digital collections

The digital collection is a central feature of Groo.

Players should be able to build permanent collections of:

* Gemstones and minerals.
* Animals and wildlife.
* Dinosaurs and fossils.
* Vehicles.
* Planets and astronomical objects.
* Geographic landmarks.
* Plants and insects.
* Ocean creatures.
* Historical discoveries.
* Original fictional creatures.
* Special achievements and expedition rewards.

Collectibles may include original artwork, educational facts, audio narration, discovery dates, categories and rarity classifications.

Collections should expand over time through new content packs and expeditions.

Collectible cards should feel like valuable digital possessions, not disposable points.

The first discovery unlocks a permanent collection entry. Duplicate discoveries may provide spendable resources.

Players should never be forced to sacrifice permanent collectibles to obtain upgrades.

## 7. Game economy and rewards

**Stars are the one currency** (owner's decision, December 2026). Every reward in the game is stars: a right answer earns a star, a calm leg earns the driver a star, a new card earns stars, and so do kindness missions, chest games and surprises. A wrong answer or "I don't know" gets warm praise but no star. There are no other reward tokens (no acorns, gems or hearts to count); gemstone cards are collectibles, not money. Stars are shown to everyone, and are spent in the star shop in the garage, only while parked.

Stars may be exchanged for:

* New vehicles.
* Paint colors and finishes.
* Wheels, decals and accessories.
* Avatar outfits.
* Pets and companions.
* Homes, islands and virtual environments.
* Special expeditions.
* Cosmetic effects.
* Craftable items.
* Other original customization options.

Rarity, surprise discoveries, achievement systems, optional missions and collection-completion rewards are encouraged.

Randomized discoveries are permitted, but avoid gambling mechanics, paid randomized rewards, manipulative scarcity and punitive progression systems.

No rewards may encourage unsafe driving, unnecessary travel or distracted driving.

## 8. Vehicles and avatars

Players should be able to select, unlock and customize a growing collection of vehicles.

Vehicles are not limited to cars. They may include trucks, ATVs, motorcycles, jet skis, boats, airplanes, helicopters, spacecraft and fictional vehicles.

A virtual vehicle does not need to match the player's physical transportation.

Vehicles should have consistent visual assets for garage previews and live-map rendering.

Players should also be able to create and personalize their own avatars, characters and companions.

Allow children to draw their own vehicles or characters on paper and import them into Groo with parental approval.

Preserve the individuality of children's original artwork.

All default artwork must be original or appropriately licensed. Avoid copying distinctive branded vehicle designs, protected characters or artwork from existing games.

## 9. Accounts and family profiles

Guest mode should remain available wherever practical.

Optional parent accounts are permitted and encouraged for persistent progression and cross-device synchronization.

A parent account may manage multiple family member profiles, each with independent collections, avatars, vehicles and achievements.

Shared family collections and collaborative missions are also permitted.

Children may use nicknames and custom avatars.

Do not require children to provide personal email addresses or full legal names.

Supabase or another appropriate authentication and database provider may be used.

Support collection export, import and account recovery.

## 10. AI and dynamic content

AI is permitted as a core component of Groo.

Appropriate applications include:

* Dynamic trivia generation.
* Age-adaptive questions.
* Contextual geographic facts.
* Interactive storytelling.
* Personalized expeditions.
* Answer interpretation.
* Natural voice narration.
* Artwork processing.
* Dynamic encounter generation.
* Translation.
* Educational follow-up questions.

Juniper may evolve into an intelligent adventure guide rather than being limited to fixed prerecorded lines.

AI interactions with children must remain age-appropriate, bounded to the gameplay experience and subject to appropriate safety controls.

Do not create an unrestricted chatbot for children.

Use structured prompts, validated outputs, trusted factual sources where appropriate, moderation and safe fallback content.

Human review is required for foundational content, safety policies and content-generation templates. Individual dynamically generated questions do not necessarily require manual review when adequate validation systems are in place.

Avoid presenting uncertain AI-generated information as established fact.

## 11. Voice and audio

Prerecorded narration remains a reliable fallback, not a permanent architectural restriction.

Groo may use:

* Prerecorded narration.
* Server-generated text-to-speech.
* Browser speech synthesis where supported.
* Speech-to-text APIs.
* Constrained real-time AI voice interaction.
* Sound effects and ambient audio.

Design the audio system to support interchangeable providers.

Cache generated narration when appropriate to reduce costs, latency and connectivity requirements.

Microphone permissions must be clearly explained.

Do not continuously upload ambient cabin conversations.

Only transmit audio necessary for an approved gameplay interaction, and minimize retention.

Support gameplay without microphone access or internet connectivity where practical.

## 12. Age-adaptive family gameplay

Groo is intended for the whole family, not exclusively four-year-olds.

Content should adapt to selected age groups, interests and difficulty levels.

Support young children, older children, teenagers, adults and mixed-family groups.

Family mode may alternate questions and challenges between participants or encourage collaborative problem-solving.

Praise curiosity, effort, creativity and participation rather than only correct answers.

Never shame players for incorrect answers.

## 13. Privacy and parental controls

Privacy is a foundational product requirement, not a prohibition against useful features.

Location services, account synchronization, voice processing, image uploads and personalized experiences are permitted with appropriate disclosures, consent and safeguards.

* Collect only data necessary for the feature being used.
* Provide appropriate verifiable parental consent where legally required.
* Do not treat ordinary account registration as sufficient parental consent.
* Make travel history optional and private by default.
* Allow families to review, export and delete their information.
* Avoid retaining precise location history unless explicitly necessary and authorized.
* Remove unnecessary location metadata from uploaded images.
* Do not sell children's personal data or use it for targeted advertising.
* Do not publicly expose children's locations, travel patterns, identities or profiles.
* Do not introduce unrestricted child-to-stranger communication.
* Assess applicable children's privacy laws before public release.

Real place names and optional private travel journals are permitted.

Live location access should not automatically imply permission to permanently store that location.

## 14. Maps and external APIs

External APIs and services are permitted where they improve gameplay.

These may include mapping, geolocation, weather, geographic landmarks, educational content, AI, speech recognition, text-to-speech and authentication services.

Choose providers based on reliability, licensing, privacy, performance, cost and scalability.

Keep API credentials on the server rather than exposing secrets in browser code.

Implement caching, rate limiting, error handling and fallback behavior.

Core gameplay should degrade gracefully when external services are unavailable.

## 15. Multiplayer and community

Groo may evolve into a connected multiplayer world.

Potential features include:

* Shared family adventures.
* Collaborative collections.
* Private friend and family groups.
* Cooperative expeditions.
* Parent-approved collectible exchanges.
* Community-created educational content.
* Community expeditions.
* Shared achievements.

Public multiplayer features involving children require a separate safety and privacy review.

Competition should never be based on driving speed, distance traveled in a limited period or unsafe travel behavior.

## 16. Design direction

Groo should feel like a premium, modern game rather than a generic children's educational application.

The visual language should be:

* Clean.
* Semi-realistic.
* Playful.
* Geographically recognizable.
* Consistent.
* Customizable.
* Appropriate for both children and adults.

Avoid excessive cartoon styling, clutter and generic AI-generated aesthetics.

Use high-quality original sprites, consistent lighting, restrained animation and thoughtful interface design.

The live front-screen map should remain calm. Other gameplay modes may have considerably richer visual experiences.

## 17. Development philosophy

Do not treat the limitations of the original prototype as permanent product requirements.

Choose the simplest reliable implementation that supports the broader product vision.

Build modular systems that allow new vehicles, collectibles, encounters, questions, expeditions and environments to be added independently.

Make reasonable technical and design decisions autonomously.

Do not request approval for every implementation detail.

Explicit approval is still required before:

* Publishing the repository publicly.
* Launching the game publicly.
* Introducing materially new collection or transmission of sensitive personal data.
* Introducing payments or recurring paid services.
* Changing production domains or critical infrastructure.
* Making irreversible changes to user data.

**Gameplay ships on by default** (owner's decision, December 2026). A gameplay feature is on for everyone once its
checks pass (the tests, the build and the quick browser tests). A flag that stays off is only for something that
touches other people's data, money, an outside service, or needs legal review (for example `childVoiceCloud`,
`cloudSync`, `voiceCloud`, `voiceAi`, `accounts`, `teslaLink`). A flag can still turn a finished feature off for a
test (`?flags=-name`). Tester mode adds only the tester overlay and the test tools, never a feature.

Continue to test features on desktop browsers and real Tesla hardware where possible.

Clearly distinguish verified functionality from assumptions.

Maintain a working game throughout development.

## 18. Product success

Groo succeeds when children look forward to ordinary family journeys.

It should make a short drive to school, a grocery run, a commute or a weekend trip feel like a small adventure.

Education should feel like discovery, not homework.

Collecting should create ownership, not pressure.

Technology should support the experience, not define its limitations.

Groo — Every journey is an adventure.

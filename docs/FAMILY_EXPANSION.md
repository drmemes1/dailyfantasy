# Family rides

Before departure choose a ride mode and optionally a first game. Adventure keeps the regular map and chest mix. Family Game Show rotates team, sound, fact, choice and guessing rounds. Mystery builds a three-piece board on the device. Expeditions bias games toward dinosaurs, wildlife, space, engineering or oceans. Story alternates story prompts, inventions and the alien. Cruise reduces interruptions. Choosing an activity queues it for the next available encounter slot. Real places still come from the map. A marked Game icon belongs to the fictional layer. No trip is needed to play the timed passenger games.

Use Studio → Mini-games to enable games or adjust chest weights. Older configurations inherit missing definitions only. Explicit switches and weights win. The simulator can force a game. Use local content files for scripted line changes, regenerate the seed and review the lines in Studio before recording. Keep the same ID only for the same spoken text. Stars are the existing spendable wallet.

## Adding an activity

Add a GameDef to the registry with its pick, intro, round, finish and optional prize. Use ctx.players, theme, nearby, results and saved for age, context and repeat selection. Add a fixed reveal drawing, an optional atlas cell, content lines and Studio registration. Set loot in content/minigames.json. Register independent picks in modes.ts. Keep first-play instructions short and leave time to read them without a recording. Follow the field art guide.

The engine publishes introduction, instructions, listening, interpretation, feedback, resolution and rewards. A family round can accept a transient local transcript and return an approved line ID. Never interpolate passenger speech. In a listening window try “another clue” during a box or “switch to mystery mode”. The mic must be enabled and on-device listening available. Without it families play aloud against timed prompts. No passenger touch is needed. The new freeform prompts use finite branches. No transcript, nickname or coordinate is added to the saved game. The existing minigames store holds collection IDs, the previous game and counts. Stamps and riding buddies clear on reload.

## Verification boundaries

The story and inventions use scripted branches. There is no cloud AI story generation or saved personal artwork. Twenty Questions supports a small vocabulary and three secrets with a time cap. Bingo relies on family observation. Team scoring recognizes participation. The first guardian is Moss. Thematic markers are passive and disabled on low-performance screens and guided rides. Seasonal color and local time influence encounters. No live weather service is used. A real-car test, additional voice recordings, more characters, deeper themed content and passenger-device controls remain work for future releases.

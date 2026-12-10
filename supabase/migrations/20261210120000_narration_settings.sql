-- Narration (owner's decision, December 2026): every word the characters speak comes from ElevenLabs, with OpenAI's voice
-- only as the fallback when an ElevenLabs call fails. These are the Studio's narration settings (Settings page). None is a
-- secret: the keys (ELEVENLABS_API_KEY, OPENAI_API_KEY) live only in the server's environment. The live voice function
-- (api/tts) reads them through get_public_config; the build reads them when it records the library.
-- A character with no voice ID of its own speaks in Juniper's voice.
insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('narration.provider',        'string', '"elevenlabs"',        null, null, 'Who voices the characters: elevenlabs (OpenAI is the fallback only)', true, false),
  ('narration.model_recorded',  'string', '"eleven_v3"',         null, null, 'ElevenLabs model for the recorded library (their best)', true, false),
  ('narration.model_live',      'string', '"eleven_flash_v2_5"', null, null, 'ElevenLabs model for live answers (their fastest)', true, false),
  ('narration.voice_juniper',   'string', '""',                  null, null, 'ElevenLabs voice ID for Juniper', true, false),
  ('narration.voice_goblin',    'string', '""',                  null, null, 'ElevenLabs voice ID for the goblin (empty: Juniper''s voice)', true, false),
  ('narration.voice_creature',  'string', '""',                  null, null, 'ElevenLabs voice ID for hatched creatures (empty: Juniper''s voice)', true, false),
  ('narration.voice_narrator',  'string', '""',                  null, null, 'ElevenLabs voice ID for the story narrator (empty: Juniper''s voice)', true, false),
  ('narration.recorded_usd_per_1k', 'number', '0.10', 0, 5, 'What 1,000 characters cost with the recorded model, in dollars (from your ElevenLabs plan)', true, false),
  ('narration.live_usd_per_1k',     'number', '0.05', 0, 5, 'What 1,000 characters cost with the live model, in dollars (from your ElevenLabs plan)', true, false),
  ('narration.monthly_cap_usd',     'number', '20',   0, 1000, 'Monthly cap on voice spending; at the cap live answers play the recorded "can''t look that up" line', true, false)
on conflict (key) do update set default_value = excluded.default_value, description = excluded.description,
  min_value = excluded.min_value, max_value = excluded.max_value, is_public = excluded.is_public, is_locked = excluded.is_locked;

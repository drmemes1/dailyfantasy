-- Pacing by chattiness (owner's decision, December 2026). Juniper's beats come every 15 to 25 seconds on Lively (the
-- default), 40 to 60 on Calm and 8 to 15 on Non-stop: seconds of quiet from the end of one beat to the start of the next.
-- The shortest value the Studio may set is 5 seconds. The build copies these into the game (content bundle, "pacing").
-- Treasure spacing no longer holds a question back: beats come by time, and distance can only bring one sooner.
insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('encounters.quiet_min_seconds',   'integer', '15',  5, 600, 'Lively (the default): shortest quiet time between beats, in seconds', true, false),
  ('encounters.quiet_max_seconds',   'integer', '25',  5, 600, 'Lively (the default): longest quiet time between beats, in seconds', true, false),
  ('encounters.calm_min_seconds',    'integer', '40',  5, 600, 'Calm: shortest quiet time between beats, in seconds', true, false),
  ('encounters.calm_max_seconds',    'integer', '60',  5, 600, 'Calm: longest quiet time between beats, in seconds', true, false),
  ('encounters.nonstop_min_seconds', 'integer', '8',   5, 600, 'Non-stop: shortest quiet time between beats, in seconds', true, false),
  ('encounters.nonstop_max_seconds', 'integer', '15',  5, 600, 'Non-stop: longest quiet time between beats, in seconds', true, false),
  ('encounters.treasure_spacing_miles', 'number', '0.6', 0.1, 10, 'A treasure question may come sooner once the car has gone this far (pacing only, never a reward for distance)', true, false)
on conflict (key) do update set default_value = excluded.default_value, description = excluded.description,
  min_value = excluded.min_value, max_value = excluded.max_value, is_public = excluded.is_public, is_locked = excluded.is_locked;

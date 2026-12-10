-- The Studio's Finances page (src/admin/finances.ts): what Groo costs to run each month, as one private setting.
-- Not public (is_public false): get_public_config() and the build never see it; staff with config.read can read it and
-- config.manage can change it, with versions and notes like every setting. Each line is one price for one service
-- over a span of months (YYYY-MM); a price change is a new line from the month it starts.
insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('finances.costs', 'json', '{"currency":"USD","items":[
     {"service":"Vercel","plan":"Pro","monthly":20,"from":"2026-12","to":null,"note":"Hosting"},
     {"service":"ElevenLabs","plan":"","monthly":1,"from":"2026-12","to":"2026-12","note":"Voice: first month"},
     {"service":"ElevenLabs","plan":"","monthly":6,"from":"2027-01","to":null,"note":"Voice"}]}',
   null, null, 'Running costs by month for the Studio''s Finances page. Private: never sent to the game.', false, false)
on conflict (key) do update set description = excluded.description, is_public = excluded.is_public;

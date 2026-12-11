-- Upgrading only the final lines later (owner, December 2026). The library records with Eleven v4 Turbo; the Voice
-- page shows what recording the final lines again with a better model would cost. These keys only describe that
-- model: nothing changes until narration.model_recorded is set to it in Settings, and then only final lines re-record.
insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('narration.upgrade_model',            'string', '"eleven_v4"', null, null, 'Model the final lines could be upgraded to (shown on the Voice page; changes nothing by itself)', true, false),
  ('narration.upgrade_credits_per_char', 'number', '1',    0, 10, 'ElevenLabs credits per character with the upgrade model', true, false),
  ('narration.upgrade_usd_per_1k',       'number', '0.2',  0, 10, 'USD per 1,000 characters with the upgrade model', true, false)
on conflict (key) do update set default_value = excluded.default_value, description = excluded.description,
  min_value = excluded.min_value, max_value = excluded.max_value, is_public = excluded.is_public, is_locked = excluded.is_locked;

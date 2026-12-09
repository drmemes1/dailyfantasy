-- Chest mini-games (docs/MINIGAMES.md), Studio stage 3.
--
-- 1. The Studio Library holds each game's content: riddles, sound packs, eggs, tunes, map scraps, things to spy, story
--    stones and potions, with the same statuses, review rules, history and permissions as the other types. Each needs
--    a card and what Juniper says (content_item_ok's general rule); the rest is checked by the build and the Studio.
-- 2. minigames.config: which games are on, which chest rarities drop each one and how often, and the gems. One JSON
--    value with versions and rollback like every setting; public, so the build reads it with the publishable key.
--    Checked here, so a bad edit can't reach the build: weights 0 to 10, gems whole numbers, a miss always gets at
--    least one gem, and nothing ever depends on speed (there is no such field).

-- 1. The new content types.
alter table public.content_items drop constraint content_items_type_check;
alter table public.content_items add constraint content_items_type_check check (type in ('fact', 'gag', 'dare', 'voice', 'wyr', 'shout', 'line',
  'riddle', 'soundpack', 'egg', 'tune', 'scrap', 'spy', 'story', 'potion'));
comment on table public.content_items is 'Studio Library: facts, gags, dares, silly voices, would you rather, shout moments, Juniper''s lines and the chest games'' content. Never holds anything about a family or a child.';

-- 2. The mini-games' settings.
create or replace function private.minigames_config_ok(c jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(c) = 'object'
     and jsonb_typeof(c -> 'loot') = 'object'
     and (select bool_and(r.key in ('common', 'rare', 'golden') and jsonb_typeof(r.value) = 'object'
            and not exists (select 1 from jsonb_each(r.value) w where jsonb_typeof(w.value) <> 'number' or (w.value)::text::numeric not between 0 and 10))
          from jsonb_each(c -> 'loot') r)
     and jsonb_typeof(c -> 'gems') = 'object'
     and (select bool_and(g.key in ('common', 'rare', 'golden')
            and jsonb_typeof(g.value -> 'all') = 'number' and jsonb_typeof(g.value -> 'none') = 'number'
            and (g.value ->> 'none')::numeric = trunc((g.value ->> 'none')::numeric) and (g.value ->> 'all')::numeric = trunc((g.value ->> 'all')::numeric)
            and (g.value ->> 'none')::numeric >= 1 and (g.value ->> 'none')::numeric <= (g.value ->> 'all')::numeric and (g.value ->> 'all')::numeric <= 30)
          from jsonb_each(c -> 'gems') g)
     and coalesce(jsonb_typeof(c -> 'enabled'), 'object') = 'object'
     and not exists (select 1 from jsonb_each(coalesce(c -> 'enabled', '{}'::jsonb)) e where jsonb_typeof(e.value) <> 'boolean')
     and coalesce((c ->> 'duplicateGems')::numeric, 3) between 0 and 20
     and coalesce((c ->> 'setBonus')::numeric, 10) between 0 and 50
     and not exists (select 1 from jsonb_object_keys(c) k where k not in ('enabled', 'loot', 'gems', 'duplicateGems', 'setBonus'));
$$;

create or replace function private.game_config_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.key = 'minigames.config' and not coalesce(private.minigames_config_ok(new.value), false) then
    raise exception 'minigames.config: loot weights must be 0 to 10, gems whole numbers with none at least 1 and at most all (30 at most), duplicateGems 0 to 20 and setBonus 0 to 50' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger game_config_versions_check before insert on public.game_config_versions for each row execute function private.game_config_check();

insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('minigames.config', 'json', '{"enabled":{"dice":true,"riddle":true,"echo":true,"egg":true,"tune":true,"scrap":true,"compass":true,"story":true,"potion":true,"chicken":true},"loot":{"common":{"dice":3,"riddle":3,"echo":2,"compass":2,"scrap":2,"potion":2,"story":1,"chicken":1},"rare":{"riddle":2,"echo":2,"egg":3,"tune":3,"dice":1,"scrap":2,"story":2},"golden":{"egg":3,"tune":3,"echo":1,"scrap":2}},"gems":{"common":{"all":4,"none":1},"rare":{"all":7,"none":2},"golden":{"all":12,"none":3}},"duplicateGems":3,"setBonus":10}', null, null,
   'Chest mini-games: which are on, which chest rarities drop each and how often (0 to 10), the gems for a full game and for no right answers, duplicates and finished sets. Never anything for speed.', true, false)
on conflict (key) do update set description = excluded.description, is_public = excluded.is_public, is_locked = excluded.is_locked;

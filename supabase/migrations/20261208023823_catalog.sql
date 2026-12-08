-- The content catalog (decision D10): the authoring source for the dashboard. The game never reads these tables;
-- it reads the published manifest (content_publications). Ids are stable slugs, never reused.
--
-- Lifecycle: draft -> review -> approved -> published -> archived. Archiving never deletes, so ownership survives.
-- Rules the database enforces on every write (private.catalog_guard):
--   * content.edit to write; content.publish to publish, to archive or to change a published row;
--   * economy.manage to change a price or a reward amount;
--   * review rules on publish: origin ai needs an AI review, origin community needs an AI and a human review;
--   * content_version goes up on every change and a snapshot is kept in content_revisions.

create type public.content_status as enum ('draft', 'review', 'approved', 'published', 'archived');

create table public.asset_library (
  id          uuid primary key default gen_random_uuid(),
  bucket      text not null check (bucket in ('public-assets', 'generated-temp')),
  path        text not null check (length(path) between 3 and 400 and path !~ '\.\.'),
  kind        text not null check (kind in ('image', 'audio')),
  mime_type   text not null check (mime_type in ('image/png', 'image/webp', 'image/jpeg', 'audio/mpeg', 'audio/ogg', 'audio/wav')),
  width       integer check (width is null or width between 1 and 8192),
  height      integer check (height is null or height between 1 and 8192),
  bytes       integer not null check (bytes between 1 and 20971520),
  sha256      text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  variant_of  uuid references public.asset_library(id) on delete set null,   -- an optimized copy points to its original
  variant     text not null default 'original' check (variant in ('original', 'optimized', 'preview')),
  metadata    jsonb not null default '{}'::jsonb,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (bucket, path)
);
alter table public.asset_library enable row level security;

create table public.collectible_categories (
  id               text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name             text not null check (length(name) between 1 and 60),
  description      text not null default '',
  sort_order       integer not null default 0,
  status           public.content_status not null default 'draft',
  content_version  integer not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  published_at     timestamptz,
  archived_at      timestamptz
);

create table public.question_categories (
  id               text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name             text not null check (length(name) between 1 and 60),
  status           public.content_status not null default 'draft',
  content_version  integer not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  published_at     timestamptz,
  archived_at      timestamptz
);

create table public.expeditions (
  id                      text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name                    text not null check (length(name) between 1 and 60),
  description             text not null default '' check (length(description) <= 600),
  ages                    text[] not null default '{all}',
  art_asset_id            uuid references public.asset_library(id) on delete set null,
  completion_reward_gems  integer not null default 0 check (completion_reward_gems between 0 and 1000),
  status                  public.content_status not null default 'draft',
  content_version         integer not null default 1,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  updated_by              uuid,
  published_at            timestamptz,
  archived_at             timestamptz
);

create table public.collectibles (
  id                 text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name               text not null check (length(name) between 1 and 60),
  category_id        text not null references public.collectible_categories(id),
  subcategory        text check (subcategory is null or length(subcategory) <= 60),
  description        text not null default '' check (length(description) <= 300),
  fact               text not null default '' check (length(fact) <= 300),
  rarity             text not null default 'common' check (rarity in ('common', 'uncommon', 'rare', 'legendary')),
  habitats           text[] not null default '{}',     -- environments: forest, water, park, city, airport, mountain...
  time_of_day        text[] not null default '{}',
  art_asset_id       uuid references public.asset_library(id) on delete set null,
  audio_asset_id     uuid references public.asset_library(id) on delete set null,
  duplicate_reward   integer not null default 5 check (duplicate_reward between 0 and 1000),
  unlock_conditions  jsonb not null default '{}'::jsonb,
  expedition_id      text references public.expeditions(id),
  sources            text[] not null default '{}',
  origin             text not null default 'team' check (origin in ('team', 'ai', 'community')),
  reviewed           text[] not null default '{}',     -- like "ai 2026-12-08", "human 2026-12-09"
  status             public.content_status not null default 'draft',
  content_version    integer not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  published_at       timestamptz,
  archived_at        timestamptz
);
create index collectibles_category on public.collectibles (category_id);

-- Vehicles are not only cars. Upgrades are cosmetic: no field here changes how the real car is driven or how fast
-- anything happens in the game.
create table public.vehicles (
  id                 text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name               text not null check (length(name) between 1 and 40),
  description        text not null default '' check (length(description) <= 300),
  category           text not null check (category in ('sedan', 'hatchback', 'suv', 'pickup', 'van', 'truck', 'atv', 'motorcycle',
                                                       'jetski', 'boat', 'submarine', 'plane', 'helicopter', 'spacecraft', 'fictional', 'other')),
  side_asset_id      uuid references public.asset_library(id) on delete set null,
  top_asset_id       uuid references public.asset_library(id) on delete set null,
  side_mask_asset_id uuid references public.asset_library(id) on delete set null,
  top_mask_asset_id  uuid references public.asset_library(id) on delete set null,
  legacy_sprite      text,                              -- the ride id in assets/cars/ for vehicles from rides.json
  map_width          integer not null default 84 check (map_width between 16 and 256),
  top_anchor         jsonb not null default '{"x":0.5,"y":0.5}'::jsonb,
  top_rotation_deg   numeric not null default 0 check (top_rotation_deg > -360 and top_rotation_deg < 360),
  top_scale          numeric not null default 1 check (top_scale > 0 and top_scale <= 4),
  attachment_points  jsonb not null default '[]'::jsonb,
  color_variants     jsonb not null default '[]'::jsonb,
  rarity             text not null default 'common' check (rarity in ('common', 'uncommon', 'rare', 'legendary')),
  price_gems         integer not null default 0 check (price_gems between 0 and 100000),
  default_owned      boolean not null default false,
  unlock_conditions  jsonb not null default '{}'::jsonb,
  expedition_id      text references public.expeditions(id),
  sort_order         integer not null default 0,
  status             public.content_status not null default 'draft',
  content_version    integer not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  published_at       timestamptz,
  archived_at        timestamptz
);

create table public.vehicle_accessories (
  id                      text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name                    text not null check (length(name) between 1 and 40),
  slot                    text not null check (slot in ('wheels', 'paint', 'decal', 'roof', 'decoration', 'other')),
  compatible_vehicle_ids  text[] not null default '{}',   -- empty means every vehicle
  asset_id                uuid references public.asset_library(id) on delete set null,
  placement               jsonb not null default '{}'::jsonb,
  price_gems              integer not null default 0 check (price_gems between 0 and 100000),
  status                  public.content_status not null default 'draft',
  content_version         integer not null default 1,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  updated_by              uuid,
  published_at            timestamptz,
  archived_at             timestamptz
);

create table public.questions (
  id                text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  kind              text not null default 'trivia' check (kind in ('trivia', 'multiple_choice', 'open_answer', 'riddle', 'mystery_sound', 'fun_fact',
                                                                   'discussion', 'observation', 'story', 'imagination', 'follow_up')),
  prompt            text not null check (length(prompt) between 3 and 300),
  answer            text check (answer is null or length(answer) <= 80),
  accepted_answers  text[] not null default '{}',
  explanation       text not null default '' check (length(explanation) <= 300),
  choices           jsonb check (choices is null or jsonb_typeof(choices) = 'array'),
  ages              text[] not null default '{all}' check (ages <@ array['4-6', '7-10', '11-13', '14-17', 'grown-up', 'all']),
  difficulty        smallint not null default 2 check (difficulty between 1 and 5),
  category_id       text references public.question_categories(id),
  tags              text[] not null default '{}',
  place_kinds       text[] not null default '{}',
  collectible_id    text references public.collectibles(id),
  expedition_id     text references public.expeditions(id),
  audio_asset_id    uuid references public.asset_library(id) on delete set null,
  sources           text[] not null default '{}',
  origin            text not null default 'team' check (origin in ('team', 'ai', 'community')),
  reviewed          text[] not null default '{}',
  prompt_key        text generated always as (trim(regexp_replace(lower(prompt), '[^a-z0-9]+', ' ', 'g'))) stored,
  status            public.content_status not null default 'draft',
  content_version   integer not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        uuid,
  published_at      timestamptz,
  archived_at       timestamptz
);
-- The same question twice (ignoring case and punctuation) is refused unless one of them is archived.
create unique index questions_no_duplicates on public.questions (prompt_key) where status <> 'archived';
create index questions_category on public.questions (category_id);

-- Every version of every catalog row, for history and rollback.
create table public.content_revisions (
  id          bigint generated always as identity primary key,
  entity      text not null,
  entity_id   text not null,
  version     integer not null,
  data        jsonb not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);
alter table public.content_revisions enable row level security;
create index content_revisions_entity on public.content_revisions (entity, entity_id, version desc);
create trigger content_revisions_append_only before update or delete on public.content_revisions
  for each row execute function private.forbid_mutation();

-- ---------------------------------------------------------------------------------------------------------------
-- Write rules
-- ---------------------------------------------------------------------------------------------------------------

create or replace function private.review_ok(p_origin text, p_reviewed text[]) returns boolean
language sql immutable set search_path = '' as $$
  select case coalesce(p_origin, 'team')
    when 'team' then true
    when 'ai' then exists (select 1 from unnest(p_reviewed) r where r like 'ai %')
    when 'community' then exists (select 1 from unnest(p_reviewed) r where r like 'ai %')
                      and exists (select 1 from unnest(p_reviewed) r where r like 'human %')
    else false end;
$$;

create or replace function private.catalog_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  meta text[] := array['content_version', 'updated_at', 'updated_by', 'published_at', 'archived_at', 'created_at', 'prompt_key'];
  money text[] := array['price_gems', 'duplicate_reward', 'completion_reward_gems', 'amount'];
  k text;
begin
  if tg_op = 'UPDATE' and (n - meta) = (o - meta) then
    return new;                                        -- nothing real changed
  end if;
  if not private.is_trusted_session() then
    if not private.has_permission('content.edit') then
      raise exception 'permission content.edit required' using errcode = '42501';
    end if;
    if (n ->> 'status') in ('published', 'archived') or (o ->> 'status') in ('published', 'archived') then
      perform private.require_permission('content.publish');
    end if;
    foreach k in array money loop
      if n ? k and (n -> k) is distinct from (o -> k) and not (tg_op = 'INSERT' and (n ->> k)::numeric = 0) then
        perform private.require_permission('economy.manage');
      end if;
    end loop;
  end if;
  if (n ->> 'status') = 'published' and n ? 'origin'
     and not private.review_ok(n ->> 'origin', array(select jsonb_array_elements_text(n -> 'reviewed'))) then
    raise exception 'review rules: % content needs %', n ->> 'origin',
      case n ->> 'origin' when 'community' then 'an AI review and a human review' else 'an AI review' end
      using errcode = '23514', hint = 'review_required';
  end if;
  if tg_op = 'UPDATE' then
    new.content_version := old.content_version + 1;
    new.created_at := old.created_at;
  else
    new.content_version := 1;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  if (n ->> 'status') = 'published' and (o ->> 'status') is distinct from 'published' then new.published_at := now(); end if;
  if (n ->> 'status') = 'archived' and (o ->> 'status') is distinct from 'archived' then new.archived_at := now(); end if;
  return new;
end $$;

create or replace function private.catalog_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.content_version = old.content_version then return null; end if;
  insert into public.content_revisions (entity, entity_id, version, data, changed_by)
  values (tg_table_name, new.id, new.content_version, to_jsonb(new), auth.uid());
  return null;
end $$;

-- Rows are archived, never deleted.
create or replace function private.catalog_no_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.is_trusted_session() then
    raise exception 'catalog rows are archived, not deleted' using errcode = '42501';
  end if;
  return old;
end $$;

do $$
declare t text;
begin
  foreach t in array array['collectible_categories', 'question_categories', 'expeditions', 'collectibles', 'vehicles', 'vehicle_accessories', 'questions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function private.catalog_guard()', t || '_guard', t);
    execute format('create trigger %I after insert or update on public.%I for each row execute function private.catalog_revision()', t || '_revision', t);
    execute format('create trigger %I before delete on public.%I for each row execute function private.catalog_no_delete()', t || '_no_delete', t);
    execute format('create policy "published is public" on public.%I for select to anon, authenticated using (status = ''published'')', t);
    execute format('create policy "staff read everything" on public.%I for select to authenticated using (private.has_permission(''content.read''))', t);
    execute format('create policy "editors add" on public.%I for insert to authenticated with check (private.has_permission(''content.edit''))', t);
    execute format('create policy "editors change" on public.%I for update to authenticated using (private.has_permission(''content.edit'')) with check (private.has_permission(''content.edit''))', t);
  end loop;
end $$;

create policy "public assets are public" on public.asset_library for select to anon, authenticated using (bucket = 'public-assets');
create policy "staff read assets" on public.asset_library for select to authenticated using (private.has_permission('assets.manage'));
create policy "staff add assets" on public.asset_library for insert to authenticated with check (private.has_permission('assets.manage'));
create policy "staff change assets" on public.asset_library for update to authenticated
  using (private.has_permission('assets.manage')) with check (private.has_permission('assets.manage'));

create policy "staff read history" on public.content_revisions for select to authenticated using (private.has_permission('content.read'));

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

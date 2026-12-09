-- Studio Library, stage 1 (docs/ADMIN.md): every kind of content in one place, by level.
--
-- 1. Questions: level (easy, medium or hard) replaces age bands. Existing questions are moved across from their age
--    bands (4-6 easy; 7-10 and 11-13 medium; 14-17 and grown-up hard); a question for everyone takes its level from
--    its fine difficulty. The old values stay in content_revisions.
-- 2. content_items: facts, gags, dares, silly voices, would you rather, shout moments and Juniper's lines, with the same
--    statuses, review rules, version history and permissions as questions. Each type's own fields are in data.
-- 3. The manifest carries published library items (catalog.library) and archived surprise beats
--    (catalog.libraryArchived), so the build can lay them over the content files (tools/published.py).

-- 1. Level for questions.
alter table public.questions add column level text not null default 'medium' check (level in ('easy', 'medium', 'hard'));
update public.questions set level = case
  when ages && array['4-6'] then 'easy'
  when ages && array['7-10', '11-13'] then 'medium'
  when ages && array['14-17', 'grown-up'] then 'hard'
  when difficulty <= 1 then 'easy'
  when difficulty >= 4 then 'hard'
  else 'medium' end;
create index questions_level on public.questions (level);

-- 2. The other content types.
-- What a type needs in data: every type needs its spoken line (say), except a fact, which needs the fact.
create or replace function private.content_item_ok(p_type text, p_data jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_data) = 'object'
     and not exists (select 1 from jsonb_each(p_data) e where jsonb_typeof(e.value) = 'string' and length(e.value #>> '{}') > 400)
     and case p_type
       when 'fact'  then coalesce(trim(p_data ->> 'fact'), '') <> ''
       when 'line'  then coalesce(trim(p_data ->> 'say'), '') <> ''
       when 'wyr'   then coalesce(trim(p_data ->> 'card'), '') <> '' and coalesce(trim(p_data ->> 'say'), '') <> ''
       else coalesce(trim(p_data ->> 'card'), '') <> '' and coalesce(trim(p_data ->> 'say'), '') <> ''
     end;
$$;

-- The words that make two items the same (ignoring case and punctuation): the card, else the fact, else the line.
create or replace function private.content_item_key(p_data jsonb) returns text
language sql immutable set search_path = '' as $$
  select trim(regexp_replace(lower(coalesce(nullif(p_data ->> 'card', ''), nullif(p_data ->> 'fact', ''), p_data ->> 'say', '')), '[^a-z0-9]+', ' ', 'g'));
$$;

create table public.content_items (
  id               text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,48}$'),
  type             text not null check (type in ('fact', 'gag', 'dare', 'voice', 'wyr', 'shout', 'line')),
  level            text check (level in ('easy', 'medium', 'hard')),
  place_kinds      text[] not null default '{}',
  data             jsonb not null default '{}'::jsonb,
  sources          text[] not null default '{}',
  origin           text not null default 'team' check (origin in ('team', 'ai', 'community')),
  reviewed         text[] not null default '{}',
  status           public.content_status not null default 'draft',
  content_version  integer not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  published_at     timestamptz,
  archived_at      timestamptz,
  constraint content_items_fields check (private.content_item_ok(type, data))
);
comment on table public.content_items is 'Studio Library: facts, gags, dares, silly voices, would you rather, shout moments and Juniper''s lines. Never holds anything about a family or a child.';
-- The same words twice in one type are refused unless one of them is archived. Juniper's lines are exempt: two
-- recordings can say the same thing in different moments.
create unique index content_items_no_duplicates on public.content_items (type, private.content_item_key(data)) where status <> 'archived' and type <> 'line';
create index content_items_type on public.content_items (type, status);

alter table public.content_items enable row level security;
create trigger content_items_guard before insert or update on public.content_items for each row execute function private.catalog_guard();
create trigger content_items_revision after insert or update on public.content_items for each row execute function private.catalog_revision();
create trigger content_items_no_delete before delete on public.content_items for each row execute function private.catalog_no_delete();
create policy "published is public" on public.content_items for select to anon, authenticated using (status = 'published');
create policy "staff read everything" on public.content_items for select to authenticated using (private.has_permission('content.read'));
create policy "editors add" on public.content_items for insert to authenticated with check (private.has_permission('content.edit'));
create policy "editors change" on public.content_items for update to authenticated using (private.has_permission('content.edit')) with check (private.has_permission('content.edit'));
grant select on public.content_items to anon;
grant select, insert, update on public.content_items to authenticated;
revoke all on function private.content_item_ok(text, jsonb), private.content_item_key(jsonb) from public;
grant execute on function private.content_item_ok(text, jsonb), private.content_item_key(jsonb) to anon, authenticated, service_role;

-- 3. The manifest: questions by level, and the library.
create or replace function private.build_manifest(p_version text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'schema', 1,
    'source', 'groo-db',
    'version', p_version,
    'built', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'type', 'trivia', 'kind', q.kind,
        'level', q.level,
        'topic', q.category_id, 'theme', q.expedition_id,
        'place', case when cardinality(q.place_kinds) > 0 then jsonb_build_object('kind', q.place_kinds[1]) end,
        'text', q.prompt, 'answer', q.answer, 'accept', to_jsonb(q.accepted_answers), 'fact', q.explanation,
        'choices', q.choices, 'difficulty', q.difficulty, 'collectible', q.collectible_id,
        'status', 'published', 'origin', q.origin, 'reviewed', to_jsonb(q.reviewed),
        'source', q.sources[1], 'lang', 'en', 'version', q.content_version,
        'voice', null, 'data', '{}'::jsonb) order by q.id)
      from public.questions q where q.status = 'published'), '[]'::jsonb),
    'catalog', jsonb_build_object(
      'collectibleCategories', coalesce((select jsonb_agg(to_jsonb(c) - array['updated_by', 'created_at', 'updated_at'] order by c.sort_order, c.id)
                                         from public.collectible_categories c where c.status = 'published'), '[]'::jsonb),
      'collectibles', coalesce((select jsonb_agg(to_jsonb(c) - array['updated_by', 'created_at', 'updated_at'] order by c.id)
                                from public.collectibles c where c.status = 'published'), '[]'::jsonb),
      'vehicles', coalesce((select jsonb_agg(to_jsonb(v) - array['updated_by', 'created_at', 'updated_at'] order by v.sort_order, v.id)
                            from public.vehicles v where v.status = 'published'), '[]'::jsonb),
      'accessories', coalesce((select jsonb_agg(to_jsonb(a) - array['updated_by', 'created_at', 'updated_at'] order by a.id)
                               from public.vehicle_accessories a where a.status = 'published'), '[]'::jsonb),
      'expeditions', coalesce((select jsonb_agg(to_jsonb(e) - array['updated_by', 'created_at', 'updated_at'] order by e.id)
                               from public.expeditions e where e.status = 'published'), '[]'::jsonb),
      'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'currency', r.currency_id) order by r.id)
                           from public.reward_definitions r where r.status = 'published'), '[]'::jsonb),
      'library', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'type', i.type, 'level', i.level, 'place_kinds', to_jsonb(i.place_kinds),
                                                               'data', i.data, 'source', i.sources[1], 'origin', i.origin, 'reviewed', to_jsonb(i.reviewed),
                                                               'content_version', i.content_version) order by i.type, i.id)
                           from public.content_items i where i.status = 'published'), '[]'::jsonb),
      'libraryArchived', coalesce((select jsonb_agg(i.id order by i.id) from public.content_items i
                                   where i.status = 'archived' and i.type in ('gag', 'dare', 'voice', 'wyr', 'shout')), '[]'::jsonb)));
$$;

create or replace function private.manifest_entries(p_manifest jsonb) returns table (section text, id text, body jsonb)
language sql immutable set search_path = '' as $$
  select 'questions', e ->> 'id', e - 'version' from jsonb_array_elements(coalesce(p_manifest -> 'items', '[]'::jsonb)) e
  union all
  select s, e ->> 'id', e - array['content_version', 'published_at']
    from unnest(array['collectibles', 'vehicles', 'accessories', 'expeditions', 'rewards', 'library']) s,
         jsonb_array_elements(coalesce(p_manifest -> 'catalog' -> s, '[]'::jsonb)) e;
$$;

create or replace function private.manifest_counts(m jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('questions', jsonb_array_length(m -> 'items'),
    'collectibles', jsonb_array_length(m -> 'catalog' -> 'collectibles'), 'vehicles', jsonb_array_length(m -> 'catalog' -> 'vehicles'),
    'accessories', jsonb_array_length(m -> 'catalog' -> 'accessories'), 'expeditions', jsonb_array_length(m -> 'catalog' -> 'expeditions'),
    'library', jsonb_array_length(coalesce(m -> 'catalog' -> 'library', '[]'::jsonb)));
$$;
revoke all on function private.manifest_counts(jsonb) from public, anon;

create or replace function public.publish_content_manifest(p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text; m jsonb; w jsonb; counts jsonb;
begin
  perform private.require_permission('content.publish');
  v := to_char(now() at time zone 'utc', 'YYYY-MM-DD-HH24MISS') || '-' || substr(md5(random()::text), 1, 6);
  m := private.build_manifest(v);
  w := private.manifest_warnings();
  counts := private.manifest_counts(m);
  insert into public.content_publications (version, manifest, item_counts, warnings, note, published_by)
  values (v, m, counts, w, coalesce(p_note, ''), auth.uid());
  perform private.audit('content.published', 'content_publication', v, jsonb_build_object('counts', counts, 'warnings', jsonb_array_length(w)));
  return jsonb_build_object('version', v, 'counts', counts, 'warnings', w);
end $$;

create or replace function public.admin_preview_manifest() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m jsonb; live jsonb; live_version text;
begin
  perform private.require_permission('content.read');
  m := private.build_manifest('preview');
  select p.manifest, p.version into live, live_version from public.content_publications p order by p.id desc limit 1;
  return jsonb_build_object(
    'live_version', live_version,
    'counts', private.manifest_counts(m),
    'warnings', private.manifest_warnings(),
    'changes', private.manifest_diff(m, coalesce(live, '{}'::jsonb)));
end $$;

-- The Overview counts the library too.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  by_status jsonb;
begin
  perform private.require_permission('analytics.read');
  select jsonb_object_agg(t, counts) into by_status from (
    select 'questions' t, coalesce(jsonb_object_agg(status, n), '{}'::jsonb) counts from (select status::text, count(*) n from public.questions group by 1) s
    union all select 'collectibles', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.collectibles group by 1) s
    union all select 'vehicles', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.vehicles group by 1) s
    union all select 'expeditions', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.expeditions group by 1) s
    union all select 'library', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.content_items group by 1) s
  ) x;
  return jsonb_build_object(
    'catalog', by_status,
    'families', (select count(*) from public.families),
    'accounts', (select count(*) from public.user_profiles),
    'player_profiles', (select count(*) from public.player_profiles),
    'gems_earned_7d', (select coalesce(sum(amount), 0) from public.wallet_transactions where amount > 0 and created_at > now() - interval '7 days'),
    'gems_spent_7d', (select coalesce(-sum(amount), 0) from public.wallet_transactions where amount < 0 and created_at > now() - interval '7 days'),
    'discoveries_7d', (select count(*) from public.player_collectibles where first_found_at > now() - interval '7 days'),
    'deletion_requests_pending', (select count(*) from public.account_deletion_requests where status = 'pending'),
    'latest_publication', (select jsonb_build_object('version', version, 'published_at', published_at, 'item_counts', item_counts)
                           from public.content_publications order by id desc limit 1)
  );
end $$;

-- Age bands are gone from questions now that the manifest and the Studio use level.
alter table public.questions drop column ages;

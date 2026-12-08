-- B4, the Collection Studio: the collectibles table gains what the game's cards need, so the Studio edits the cards
-- the game really uses (content/collectibles.json until a publish, then the published cards; decision D10, revised).
--   icon      the card's picture until drawn art exists (an emoji)
--   question  asked on a repeat find; answer is its answer
--   hint      on a grey card: where the card lives, never where to drive
--   often     places where it turns up more often (habitats are where it can appear at all; empty means anywhere)
--   sound     a mystery-sound placeholder, not played yet
-- unlock_conditions holds a rare card's unlock: {"night": true}, {"allCommon": true} or {"found": n}.

alter table public.collectibles
  add column icon     text not null default '' check (length(icon) <= 16),
  add column question text not null default '' check (length(question) <= 200),
  add column answer   text not null default '' check (length(answer) <= 40),
  add column hint     text not null default '' check (length(hint) <= 120 and hint !~* '\m(drive|go) to\M'),
  add column often    text[] not null default '{}',
  add column sound    text check (sound is null or length(sound) <= 120);

-- Only the unlocks the game knows, each with the right kind of value.
alter table public.collectibles add constraint collectibles_unlock_known check (
  jsonb_typeof(unlock_conditions) = 'object'
  and unlock_conditions - array['night', 'allCommon', 'found'] = '{}'::jsonb
  and (not unlock_conditions ? 'night' or jsonb_typeof(unlock_conditions -> 'night') = 'boolean')
  and (not unlock_conditions ? 'allCommon' or jsonb_typeof(unlock_conditions -> 'allCommon') = 'boolean')
  and (not unlock_conditions ? 'found' or (jsonb_typeof(unlock_conditions -> 'found') = 'number'
       and (unlock_conditions ->> 'found')::numeric between 1 and 50))
);

-- Publishing warnings: an icon counts as artwork for now, and a card the game can't use is named.
create or replace function private.manifest_warnings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(w), '[]'::jsonb) from (
    select jsonb_build_object('entity', 'collectible', 'id', c.id, 'problem', 'no artwork and no icon') as w
      from public.collectibles c where c.status = 'published' and c.art_asset_id is null and c.icon = ''
    union all
    select jsonb_build_object('entity', 'collectible', 'id', c.id, 'problem', 'needs a fact, a question, an answer, a hint and an icon: left out of the build')
      from public.collectibles c where c.status = 'published'
        and (c.fact = '' or c.question = '' or c.answer = '' or c.hint = '' or c.icon = '')
    union all
    select jsonb_build_object('entity', 'vehicle', 'id', v.id, 'problem', 'no sprites')
      from public.vehicles v where v.status = 'published' and v.legacy_sprite is null and (v.side_asset_id is null or v.top_asset_id is null)
    union all
    select jsonb_build_object('entity', 'question', 'id', q.id, 'problem', 'collectible ' || q.collectible_id || ' is not published')
      from public.questions q join public.collectibles c on c.id = q.collectible_id
      where q.status = 'published' and c.status <> 'published'
    union all
    select jsonb_build_object('entity', 'collectible', 'id', c.id, 'problem', 'category ' || c.category_id || ' is not published')
      from public.collectibles c join public.collectible_categories k on k.id = c.category_id
      where c.status = 'published' and k.status <> 'published'
    union all
    select jsonb_build_object('entity', 'question', 'id', q.id, 'problem', 'the game only plays trivia so far: left out of the build')
      from public.questions q where q.status = 'published' and q.kind <> 'trivia'
    union all
    select jsonb_build_object('entity', 'question', 'id', q.id, 'problem', 'no answer or nothing for Juniper to say after it: left out of the build')
      from public.questions q where q.status = 'published' and q.kind = 'trivia'
        and (coalesce(trim(q.answer), '') = '' or coalesce(trim(q.explanation), '') = '')
  ) x;
$$;

-- The game's card book has three categories: wildlife, fossil and landmark (content/collectibles.json, loaded by the
-- seed). Two of the starter categories duplicate them under other ids; while no card uses them they are archived,
-- so the Studio doesn't offer both. Archived rows stay and can be brought back.
update public.collectible_categories k set status = 'archived', archived_at = now()
 where k.id in ('dinosaurs', 'landmarks') and k.status <> 'archived'
   and not exists (select 1 from public.collectibles c where c.category_id = k.id);

-- Cards keep their review record in the publication, as questions do, so the build can check them with the same rules.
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
        'ages', to_jsonb(q.ages),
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
                           from public.reward_definitions r where r.status = 'published'), '[]'::jsonb)));
$$;


-- Publishing, Phase 4: preview what a publish would change, roll back to an earlier version, and warn about
-- questions Juniper couldn't voice. Published content reaches the game through the build (decision D10, revised):
-- the build reads current_content_manifest(), checks every item again and records Juniper's voice for it.

-- Questions the game can't play are warnings, not refusals: the build leaves them out and says why.
create or replace function private.manifest_warnings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(w), '[]'::jsonb) from (
    select jsonb_build_object('entity', 'collectible', 'id', c.id, 'problem', 'no artwork') as w
      from public.collectibles c where c.status = 'published' and c.art_asset_id is null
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

-- Every entry of a manifest, by section and id, so two manifests can be compared.
create or replace function private.manifest_entries(p_manifest jsonb) returns table (section text, id text, body jsonb)
language sql immutable set search_path = '' as $$
  select 'questions', e ->> 'id', e - 'version' from jsonb_array_elements(coalesce(p_manifest -> 'items', '[]'::jsonb)) e
  union all
  select s, e ->> 'id', e - array['content_version', 'published_at']
    from unnest(array['collectibles', 'vehicles', 'accessories', 'expeditions', 'rewards']) s,
         jsonb_array_elements(coalesce(p_manifest -> 'catalog' -> s, '[]'::jsonb)) e;
$$;

create or replace function private.manifest_diff(p_new jsonb, p_old jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with n as (select * from private.manifest_entries(p_new)),
       o as (select * from private.manifest_entries(p_old)),
       d as (select coalesce(n.section, o.section) as section, coalesce(n.id, o.id) as id,
                    case when o.id is null then 'added' when n.id is null then 'removed' when n.body <> o.body then 'changed' end as change
             from n full join o on n.section = o.section and n.id = o.id)
  select jsonb_build_object(
    'added', count(*) filter (where change = 'added'),
    'removed', count(*) filter (where change = 'removed'),
    'changed', count(*) filter (where change = 'changed'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('section', x.section, 'id', x.id, 'change', x.change) order by x.change, x.section, x.id)
                         from (select * from d where change is not null order by change, section, id limit 500) x), '[]'::jsonb))
  from d;
$$;

-- What publishing now would change, without publishing.
create or replace function public.admin_preview_manifest() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m jsonb; live jsonb; live_version text;
begin
  perform private.require_permission('content.read');
  m := private.build_manifest('preview');
  select p.manifest, p.version into live, live_version from public.content_publications p order by p.id desc limit 1;
  return jsonb_build_object(
    'live_version', live_version,
    'counts', jsonb_build_object('questions', jsonb_array_length(m -> 'items'),
      'collectibles', jsonb_array_length(m -> 'catalog' -> 'collectibles'), 'vehicles', jsonb_array_length(m -> 'catalog' -> 'vehicles'),
      'accessories', jsonb_array_length(m -> 'catalog' -> 'accessories'), 'expeditions', jsonb_array_length(m -> 'catalog' -> 'expeditions')),
    'warnings', private.manifest_warnings(),
    'changes', private.manifest_diff(m, coalesce(live, '{}'::jsonb)));
end $$;

-- Roll back: publish an earlier version's content again, as a new version (history is never rewritten).
create or replace function public.admin_republish(p_version text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare old public.content_publications; v text; m jsonb;
begin
  perform private.require_permission('content.publish');
  select * into old from public.content_publications where version = p_version;
  if not found then raise exception 'no published version %', p_version using errcode = 'P0002'; end if;
  v := to_char(now() at time zone 'utc', 'YYYY-MM-DD-HH24MISS') || '-' || substr(md5(random()::text), 1, 6);
  m := old.manifest || jsonb_build_object('version', v, 'built', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'republished_from', p_version);
  insert into public.content_publications (version, manifest, item_counts, warnings, note, published_by)
  values (v, m, old.item_counts, old.warnings, coalesce(nullif(trim(p_note), ''), 'back to ' || p_version), auth.uid());
  perform private.audit('content.republished', 'content_publication', v, jsonb_build_object('from', p_version));
  return jsonb_build_object('version', v, 'from', p_version, 'counts', old.item_counts);
end $$;

revoke all on function public.admin_preview_manifest(), public.admin_republish(text, text) from public, anon, authenticated;
grant execute on function public.admin_preview_manifest(), public.admin_republish(text, text) to authenticated;
revoke all on function private.manifest_entries(jsonb), private.manifest_diff(jsonb, jsonb) from public, anon;

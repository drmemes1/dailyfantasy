-- Storage buckets, content publication, data export and audited support access.

-- ---------------------------------------------------------------------------------------------------------------
-- Storage. Three buckets; asset types are folders inside them (vehicles/, collectibles/, avatars/, companions/,
-- audio/). SVG is not accepted anywhere until uploads are sanitised (docs/SECURITY.md).
--   public-assets   game art and narration; anyone can read; staff with assets.manage write.
--   private-uploads family drawings; path <family_id>/...; only that family's adults, and only with image consent.
--   generated-temp  AI and processing output; staff only.
-- ---------------------------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-assets', 'public-assets', true, 10485760, array['image/png', 'image/webp', 'image/jpeg', 'audio/mpeg', 'audio/ogg', 'audio/wav']),
  ('private-uploads', 'private-uploads', false, 5242880, array['image/png', 'image/webp', 'image/jpeg']),
  ('generated-temp', 'generated-temp', false, 20971520, array['image/png', 'image/webp', 'image/jpeg', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'application/json'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.upload_family(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select private.try_uuid(split_part(p_name, '/', 1));
$$;

create policy "groo public assets readable" on storage.objects for select to anon, authenticated
  using (bucket_id = 'public-assets');
create policy "groo staff write public assets" on storage.objects for insert to authenticated
  with check (bucket_id in ('public-assets', 'generated-temp') and private.has_permission('assets.manage'));
create policy "groo staff change public assets" on storage.objects for update to authenticated
  using (bucket_id in ('public-assets', 'generated-temp') and private.has_permission('assets.manage'))
  with check (bucket_id in ('public-assets', 'generated-temp') and private.has_permission('assets.manage'));
create policy "groo staff remove public assets" on storage.objects for delete to authenticated
  using (bucket_id in ('public-assets', 'generated-temp') and private.has_permission('assets.manage'));
create policy "groo staff read generated" on storage.objects for select to authenticated
  using (bucket_id = 'generated-temp' and private.has_permission('assets.manage'));

create policy "groo family reads own uploads" on storage.objects for select to authenticated
  using (bucket_id = 'private-uploads' and private.is_family_member(private.upload_family(name)));
create policy "groo family uploads with consent" on storage.objects for insert to authenticated
  with check (bucket_id = 'private-uploads'
              and private.is_family_manager(private.upload_family(name))
              and private.has_consent(private.upload_family(name), 'image_upload'));
create policy "groo family removes own uploads" on storage.objects for delete to authenticated
  using (bucket_id = 'private-uploads' and private.is_family_manager(private.upload_family(name)));

-- ---------------------------------------------------------------------------------------------------------------
-- Content publication (decision D10). One row per publication; the newest is what the game loads. The manifest
-- uses the content bundle format (schema 1, items[]) so content.js reads it as one more source.
-- ---------------------------------------------------------------------------------------------------------------

create table public.content_publications (
  id            bigint generated always as identity primary key,
  version       text not null unique,
  manifest      jsonb not null,
  item_counts   jsonb not null default '{}'::jsonb,
  warnings      jsonb not null default '[]'::jsonb,
  note          text not null default '',
  published_by  uuid,
  published_at  timestamptz not null default now()
);
alter table public.content_publications enable row level security;
create trigger content_publications_append_only before update or delete on public.content_publications
  for each row execute function private.forbid_mutation();
create policy "publications are public" on public.content_publications for select to anon, authenticated using (true);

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
      'collectibles', coalesce((select jsonb_agg(to_jsonb(c) - array['updated_by', 'created_at', 'updated_at', 'reviewed'] order by c.id)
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

-- Problems that do not block publishing but should be fixed: published items that point to archived or draft
-- content, and art that is missing.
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
  ) x;
$$;

create or replace function public.publish_content_manifest(p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text; m jsonb; w jsonb; counts jsonb;
begin
  perform private.require_permission('content.publish');
  v := to_char(now() at time zone 'utc', 'YYYY-MM-DD-HH24MISS') || '-' || substr(md5(random()::text), 1, 6);
  m := private.build_manifest(v);
  w := private.manifest_warnings();
  counts := jsonb_build_object('questions', jsonb_array_length(m -> 'items'),
    'collectibles', jsonb_array_length(m -> 'catalog' -> 'collectibles'), 'vehicles', jsonb_array_length(m -> 'catalog' -> 'vehicles'),
    'accessories', jsonb_array_length(m -> 'catalog' -> 'accessories'), 'expeditions', jsonb_array_length(m -> 'catalog' -> 'expeditions'));
  insert into public.content_publications (version, manifest, item_counts, warnings, note, published_by)
  values (v, m, counts, w, coalesce(p_note, ''), auth.uid());
  perform private.audit('content.published', 'content_publication', v, jsonb_build_object('counts', counts, 'warnings', jsonb_array_length(w)));
  return jsonb_build_object('version', v, 'counts', counts, 'warnings', w);
end $$;

-- The newest manifest. Small enough to cache at the edge; the game keeps the last good copy offline.
create or replace function public.current_content_manifest() returns jsonb
language sql stable security definer set search_path = '' as $$
  select manifest from public.content_publications order by id desc limit 1;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Privacy: a family's own export, and audited support access.
-- ---------------------------------------------------------------------------------------------------------------

create or replace function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at) from auth.users u where u.id = auth.uid()),
    'profile', (select to_jsonb(p) from public.user_profiles p where p.id = auth.uid()),
    'deletion_requests', coalesce((select jsonb_agg(to_jsonb(d)) from public.account_deletion_requests d where d.user_id = auth.uid()), '[]'::jsonb),
    'families', coalesce((
      select jsonb_agg(jsonb_build_object(
        'family', to_jsonb(f),
        'role', m.role,
        'consents', coalesce((select jsonb_agg(to_jsonb(c)) from public.consent_records c where c.family_id = f.id), '[]'::jsonb),
        'players', coalesce((
          select jsonb_agg(jsonb_build_object(
            'profile', to_jsonb(pp),
            'preferences', (select preferences from public.player_preferences x where x.profile_id = pp.id),
            'wallet', (select balance from public.player_wallets w where w.profile_id = pp.id and w.currency_id = 'gems'),
            'transactions', coalesce((select jsonb_agg(to_jsonb(t) - 'actor_id' order by t.seq) from public.wallet_transactions t where t.profile_id = pp.id), '[]'::jsonb),
            'collectibles', coalesce((select jsonb_agg(to_jsonb(pc)) from public.player_collectibles pc where pc.profile_id = pp.id), '[]'::jsonb),
            'vehicles', coalesce((select jsonb_agg(to_jsonb(pv)) from public.player_vehicles pv where pv.profile_id = pp.id), '[]'::jsonb),
            'accessories', coalesce((select jsonb_agg(to_jsonb(pa)) from public.player_accessories pa where pa.profile_id = pp.id), '[]'::jsonb)))
          from public.player_profiles pp where pp.family_id = f.id), '[]'::jsonb)))
      from public.family_memberships m join public.families f on f.id = m.family_id where m.user_id = auth.uid()), '[]'::jsonb));
$$;

-- What support needs to help a family, without nicknames: counts and balances. Every call is audited.
create or replace function public.admin_family_summary(p_family uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.require_permission('families.read');
  if coalesce(length(trim(p_reason)), 0) < 10 then raise exception 'a reason of at least 10 characters is required' using errcode = '22023'; end if;
  select jsonb_build_object(
    'family_id', f.id, 'created_at', f.created_at,
    'adults', (select count(*) from public.family_memberships m where m.family_id = f.id),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('purpose', c.purpose, 'granted_at', c.granted_at, 'revoked_at', c.revoked_at, 'method', c.method))
                          from public.consent_records c where c.family_id = f.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'kind', p.kind, 'age_bracket', p.age_bracket,
        'balance', private.balance(p.id),
        'collectibles', (select count(*) from public.player_collectibles pc where pc.profile_id = p.id),
        'vehicles', (select count(*) from public.player_vehicles pv where pv.profile_id = p.id)))
      from public.player_profiles p where p.family_id = f.id), '[]'::jsonb))
  into result from public.families f where f.id = p_family;
  if result is null then raise exception 'no such family' using errcode = 'P0002'; end if;
  perform private.audit('support.family_viewed', 'family', p_family::text, jsonb_build_object('reason', p_reason));
  return result;
end $$;

revoke all on function public.publish_content_manifest(text), public.current_content_manifest(), public.export_my_data(),
  public.admin_family_summary(uuid, text) from public, anon, authenticated;
grant execute on function public.publish_content_manifest(text), public.export_my_data(), public.admin_family_summary(uuid, text) to authenticated;
grant execute on function public.current_content_manifest() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Final grants. The browser roles may call the private helpers that policies use, but not the ones that write.
-- ---------------------------------------------------------------------------------------------------------------

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;
revoke execute on function private.audit(text, text, text, jsonb), private.apply_tx(uuid, integer, text, text, text, text, text),
  private.finish_operation(uuid, text, text, jsonb), private.begin_profile_operation(uuid, text)
  from anon, authenticated;

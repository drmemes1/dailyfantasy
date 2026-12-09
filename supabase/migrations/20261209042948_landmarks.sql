-- Landmark art (Stage 2, docs/LANDMARKS.md). A landmark is a famous public place found through Wikidata
-- (node tools/landmarks.mts find); its art is drawn on the server (api/landmarks: Claude writes the brief, the image
-- provider draws a day and a night sprite) and lands here as a draft. A person approves it, asks for another try,
-- edits the brief or rejects it, with a reason that is kept. Only published landmarks with approved art reach the
-- game, through the build (current_landmarks(), read by tools/published.py), so they work offline.
--
-- Status: found -> review (a draft is waiting) -> approved -> published; rejected keeps the place out until redrawn.
-- Drafts live in the generated-temp bucket (staff only); approved art is copied to public-assets by the Studio.

create table public.landmarks (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{1,48}$'),
  qid          text not null unique check (qid ~ '^Q[0-9]{1,12}$'),
  name         text not null check (length(name) between 1 and 80),
  kind         text not null check (kind ~ '^[a-z][a-z_]{1,31}$'),
  lat          double precision not null check (lat between -90 and 90),
  lon          double precision not null check (lon between -180 and 180),
  rot          real check (rot is null or rot between -360 and 360),
  notability   real not null default 0 check (notability between 0 and 1),
  facts        jsonb not null default '{}'::jsonb check (jsonb_typeof(facts) = 'object'),
  brief        text not null default '' check (length(brief) <= 1200),
  status       text not null default 'found' check (status in ('found', 'review', 'approved', 'published', 'rejected')),
  draft_day    uuid references public.asset_library(id) on delete set null,
  draft_night  uuid references public.asset_library(id) on delete set null,
  art_day      uuid references public.asset_library(id) on delete set null,
  art_night    uuid references public.asset_library(id) on delete set null,
  anchor       real[] not null default '{0.5,0.86}' check (cardinality(anchor) = 2 and anchor[1] between 0 and 1 and anchor[2] between 0 and 1),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (status not in ('approved', 'published') or (art_day is not null and art_night is not null))
);
alter table public.landmarks enable row level security;
create trigger landmarks_touch before update on public.landmarks for each row execute function private.touch_updated_at();

-- Every draft and decision, kept: what was drawn from which brief, who decided, and why a draft was rejected.
create table public.landmark_art_log (
  id           bigint generated always as identity primary key,
  landmark_id  text not null references public.landmarks(id),
  action       text not null check (action in ('drafted', 'approved', 'rejected', 'redraw', 'brief', 'published', 'unpublished')),
  brief        text not null default '',
  provider     text not null default '' check (length(provider) <= 80),
  day          uuid references public.asset_library(id) on delete set null,
  night        uuid references public.asset_library(id) on delete set null,
  reason       text not null default '' check (length(reason) <= 300),
  actor_id     uuid,
  created_at   timestamptz not null default now(),
  check (action <> 'rejected' or length(trim(reason)) > 0)
);
alter table public.landmark_art_log enable row level security;
create index landmark_art_log_landmark on public.landmark_art_log (landmark_id, id desc);
create index landmark_art_log_day on public.landmark_art_log (day);
create index landmark_art_log_night on public.landmark_art_log (night);
create index landmarks_draft_day on public.landmarks (draft_day);
create index landmarks_draft_night on public.landmarks (draft_night);
create index landmarks_art_day on public.landmarks (art_day);
create index landmarks_art_night on public.landmarks (art_night);

create policy "staff read landmarks" on public.landmarks for select to authenticated using (private.has_permission('content.read'));
create policy "staff read landmark log" on public.landmark_art_log for select to authenticated using (private.has_permission('content.read'));
revoke insert, update, delete, truncate on public.landmarks, public.landmark_art_log from public, anon, authenticated;

-- An asset row for an uploaded picture. The file itself was uploaded by the caller (storage checks assets.manage).
create or replace function private.landmark_asset(p_bucket text, p_path text, p_bytes integer) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.asset_library (bucket, path, kind, mime_type, width, height, bytes, created_by)
  values (p_bucket, p_path, 'image', 'image/png', case when p_bucket = 'public-assets' then 256 else 1024 end,
          case when p_bucket = 'public-assets' then 256 else 1024 end, p_bytes, auth.uid())
  on conflict (bucket, path) do update set bytes = excluded.bytes
  returning id;
$$;

-- Drafts are drawn at 1024 px; the Studio scales approved art to 256 px (2x for a 128 px sprite) for the game.

-- The places the finder wrote to content/landmarks.json, loaded by the Studio. New places arrive as found; a place
-- already here keeps its brief, art and status, and only its facts and position are refreshed.
create or replace function public.admin_landmarks_load(p_places jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare p jsonb; n integer := 0;
begin
  perform private.require_permission('content.edit');
  if jsonb_typeof(p_places) <> 'array' or jsonb_array_length(p_places) > 200 then
    raise exception 'a list of at most 200 places' using errcode = '22023';
  end if;
  for p in select * from jsonb_array_elements(p_places) loop
    insert into public.landmarks (id, qid, name, kind, lat, lon, rot, notability, facts)
    values (p->>'id', p->>'qid', p->>'name', p->>'kind', (p->>'lat')::float8, (p->>'lon')::float8, (p->>'rot')::real,
            coalesce((p->>'notability')::real, 0), coalesce(p->'facts', '{}'::jsonb))
    on conflict (qid) do update set name = excluded.name, kind = excluded.kind, lat = excluded.lat, lon = excluded.lon,
      notability = excluded.notability, facts = excluded.facts;
    n := n + 1;
  end loop;
  perform private.audit('landmarks.loaded', 'landmark', '', jsonb_build_object('places', n));
  return n;
end $$;

-- A new draft from api/landmarks: the brief it was drawn from and the two pictures already in generated-temp.
create or replace function public.admin_landmark_drafted(p_id text, p_brief text, p_provider text,
                                                         p_day text, p_day_bytes integer, p_night text, p_night_bytes integer) returns void
language plpgsql security definer set search_path = '' as $$
declare d uuid; nt uuid;
begin
  perform private.require_permission('assets.manage');
  if p_day !~ ('^landmarks/' || p_id || '/[a-z0-9-]+\.png$') or p_night !~ ('^landmarks/' || p_id || '/[a-z0-9-]+\.png$') then
    raise exception 'draft pictures belong in landmarks/%/', p_id using errcode = '22023';
  end if;
  d := private.landmark_asset('generated-temp', p_day, p_day_bytes);
  nt := private.landmark_asset('generated-temp', p_night, p_night_bytes);
  update public.landmarks set brief = coalesce(p_brief, ''), draft_day = d, draft_night = nt,
    status = case when status = 'published' then status else 'review' end where id = p_id;
  if not found then raise exception 'no landmark %', p_id using errcode = 'P0002'; end if;
  insert into public.landmark_art_log (landmark_id, action, brief, provider, day, night, actor_id)
  values (p_id, 'drafted', coalesce(p_brief, ''), coalesce(p_provider, ''), d, nt, auth.uid());
end $$;

-- A person's decision on the waiting draft.
--   approve   the Studio has copied the draft to public-assets (p_day, p_night): that becomes the landmark's art
--   reject    the draft is set aside with the reason, kept in the log
--   redraw    ask for another try (the Studio then calls api/landmarks again)
--   brief     a new brief for the next drawing (p_reason holds the new brief)
create or replace function public.admin_landmark_decide(p_id text, p_action text, p_reason text,
                                                        p_day text default null, p_night text default null,
                                                        p_day_bytes integer default null, p_night_bytes integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.landmarks; d uuid; nt uuid;
begin
  perform private.require_permission('assets.manage');
  select * into l from public.landmarks where id = p_id for update;
  if not found then raise exception 'no landmark %', p_id using errcode = 'P0002'; end if;
  if p_action = 'approve' then
    if l.draft_day is null then raise exception 'no draft to approve' using errcode = '22023'; end if;
    if coalesce(p_day, '') !~ ('^landmarks/' || p_id || '/[a-z0-9-]+\.png$') or coalesce(p_night, '') !~ ('^landmarks/' || p_id || '/[a-z0-9-]+\.png$') then
      raise exception 'approved pictures belong in public-assets landmarks/%/', p_id using errcode = '22023';
    end if;
    d := private.landmark_asset('public-assets', p_day, coalesce(p_day_bytes, (select bytes from public.asset_library where id = l.draft_day)));
    nt := private.landmark_asset('public-assets', p_night, coalesce(p_night_bytes, (select bytes from public.asset_library where id = l.draft_night)));
    update public.landmarks set art_day = d, art_night = nt, draft_day = null, draft_night = null,
      status = case when status = 'published' then 'published' else 'approved' end where id = p_id;
    insert into public.landmark_art_log (landmark_id, action, brief, day, night, reason, actor_id)
    values (p_id, 'approved', l.brief, d, nt, coalesce(p_reason, ''), auth.uid());
  elsif p_action = 'reject' then
    if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'say why the draft is rejected' using errcode = '22023'; end if;
    insert into public.landmark_art_log (landmark_id, action, brief, day, night, reason, actor_id)
    values (p_id, 'rejected', l.brief, l.draft_day, l.draft_night, trim(p_reason), auth.uid());
    update public.landmarks set draft_day = null, draft_night = null,
      status = case when l.art_day is null then 'rejected' else l.status end where id = p_id;
  elsif p_action = 'redraw' then
    insert into public.landmark_art_log (landmark_id, action, brief, day, night, reason, actor_id)
    values (p_id, 'redraw', l.brief, l.draft_day, l.draft_night, coalesce(p_reason, ''), auth.uid());
  elsif p_action = 'brief' then
    if length(coalesce(p_reason, '')) > 1200 then raise exception 'a brief is at most 1200 letters' using errcode = '22023'; end if;
    update public.landmarks set brief = coalesce(p_reason, '') where id = p_id;
    insert into public.landmark_art_log (landmark_id, action, brief, actor_id) values (p_id, 'brief', coalesce(p_reason, ''), auth.uid());
  else
    raise exception 'unknown decision %', p_action using errcode = '22023';
  end if;
  perform private.audit('landmark.' || p_action, 'landmark', p_id, jsonb_build_object('reason', left(coalesce(p_reason, ''), 120)));
end $$;

-- Publishing puts approved art in the game's next build; unpublishing takes it out again.
create or replace function public.admin_landmark_publish(p_id text, p_publish boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission('content.publish');
  if p_publish then
    update public.landmarks set status = 'published' where id = p_id and status = 'approved';
  else
    update public.landmarks set status = 'approved' where id = p_id and status = 'published';
  end if;
  if not found then raise exception 'landmark % is not %', p_id, case when p_publish then 'approved' else 'published' end using errcode = 'P0002'; end if;
  insert into public.landmark_art_log (landmark_id, action, actor_id) values (p_id, case when p_publish then 'published' else 'unpublished' end, auth.uid());
  perform private.audit(case when p_publish then 'landmark.published' else 'landmark.unpublished' end, 'landmark', p_id, '{}'::jsonb);
end $$;

-- What the build ships: published landmarks and the public paths of their art. Anyone may read it (it is public art
-- of public places), like current_content_manifest().
create or replace function public.current_landmarks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'qid', l.qid, 'name', l.name, 'kind', l.kind, 'lat', l.lat, 'lon', l.lon, 'rot', l.rot,
    'notability', l.notability, 'anchor', to_jsonb(l.anchor),
    'day', (select path from public.asset_library where id = l.art_day),
    'night', (select path from public.asset_library where id = l.art_night)) order by l.notability desc, l.id), '[]'::jsonb)
  from public.landmarks l where l.status = 'published';
$$;

revoke all on function private.landmark_asset(text, text, integer) from public, anon, authenticated;
revoke all on function public.admin_landmarks_load(jsonb), public.admin_landmark_drafted(text, text, text, text, integer, text, integer),
  public.admin_landmark_decide(text, text, text, text, text, integer, integer), public.admin_landmark_publish(text, boolean) from public, anon, authenticated;
grant execute on function public.admin_landmarks_load(jsonb), public.admin_landmark_drafted(text, text, text, text, integer, text, integer),
  public.admin_landmark_decide(text, text, text, text, text, integer, integer), public.admin_landmark_publish(text, boolean) to authenticated;
grant execute on function public.current_landmarks() to anon, authenticated;

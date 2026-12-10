-- Recorded voice lines (owner's decision, December 2026): cheap to redo while content changes daily.
--
-- - Every recording is filed by the exact text + voice + model (its hash, sha256 of "text|voice|model"). The audio is in
--   the public-assets bucket at voice/<hash>.mp3; this table says which exist. A line whose text, voice and model are
--   unchanged is never recorded again, whatever deploys or rebuilds happen. Editing a line records only that line.
-- - A line is a draft (fast model) or final (best model). content/recording.json says which start final; the Studio's
--   Library can mark any line final or draft here, which overrides it.
-- - Staff record from the Studio with their own session (api/record): no secret key is involved anywhere. The ledger
--   keeps characters per recording so the Overview can show this month's characters: new lines, edited lines, final
--   upgrades (and landmarks recorded on first approach). Never what anyone said: only the characters' own lines.

create table public.voice_clips (
  hash        text primary key check (hash ~ '^[0-9a-f]{64}$'),
  line_key    text not null check (length(line_key) between 1 and 120),
  text_hash   text not null check (text_hash ~ '^[0-9a-f]{64}$'),
  voice_id    text not null check (voice_id ~ '^[A-Za-z0-9]{10,40}$'),
  model       text not null check (model ~ '^[a-z0-9_]{3,40}$'),
  chars       integer not null check (chars between 1 and 5000),
  bytes       integer not null check (bytes > 0),
  credits     numeric(10,1) not null default 0 check (credits >= 0),   -- ElevenLabs credits it cost (chars x the model's rate)
  reason      text not null check (reason in ('new', 'edited', 'final', 'revoice', 'landmark')),
  created_by  uuid,
  created_at  timestamptz not null default now()
);
alter table public.voice_clips enable row level security;
create index voice_clips_line on public.voice_clips (line_key);
create index voice_clips_month on public.voice_clips (created_at);

create table public.voice_line_status (
  line_key    text primary key check (length(line_key) between 1 and 120),
  status      text not null check (status in ('draft', 'final')),
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);
alter table public.voice_line_status enable row level security;
revoke all on public.voice_clips, public.voice_line_status from public, anon, authenticated;

-- The build and the Studio: which hashes are recorded (the audio itself is public in the bucket), and the Library's
-- draft/final marks. Neither holds anything personal.
create or replace function public.voice_recorded()
returns table (hash text, line_key text, text_hash text, voice_id text, model text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select hash, line_key, text_hash, voice_id, model, created_at from public.voice_clips order by created_at
$$;

create or replace function public.voice_line_statuses() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(line_key, status), '{}'::jsonb) from public.voice_line_status
$$;

-- Studio, Library: "Mark final" / "Mark draft", per line or in bulk. Marking final queues the best-model recording
-- (the Voice page records what is queued; nothing records on its own).
create or replace function public.admin_voice_mark(p_keys text[], p_status text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform private.require_permission('content.edit');
  if p_status not in ('draft', 'final') then raise exception 'status must be draft or final' using errcode = '22023'; end if;
  if coalesce(array_length(p_keys, 1), 0) = 0 or array_length(p_keys, 1) > 5000 then raise exception 'between 1 and 5000 lines' using errcode = '22023'; end if;
  insert into public.voice_line_status (line_key, status, updated_by)
  select distinct k, p_status, auth.uid() from unnest(p_keys) k where length(k) between 1 and 120
  on conflict (line_key) do update set status = excluded.status, updated_by = excluded.updated_by, updated_at = now();
  get diagnostics n = row_count;
  perform private.audit('voice.mark', 'voice', p_status, jsonb_build_object('lines', n));
  return n;
end $$;

-- api/record, with the staff member's own session, after the audio is in the bucket: files the recording and says why
-- it was made (a new line, an edited line, a final upgrade of the same words, or the same words in a new voice/model).
create or replace function public.admin_voice_clip_add(p_hash text, p_key text, p_text_hash text, p_voice text, p_model text,
  p_chars integer, p_bytes integer, p_final boolean, p_credits numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare why text;
begin
  perform private.require_permission('assets.manage');
  if exists (select 1 from public.voice_clips where hash = p_hash) then return 'cached'; end if;
  why := case
    when p_key like 'lm\_%' then 'landmark'
    when not exists (select 1 from public.voice_clips where line_key = p_key) then 'new'
    when not exists (select 1 from public.voice_clips where line_key = p_key and text_hash = p_text_hash) then 'edited'
    when p_final and not exists (select 1 from public.voice_clips where line_key = p_key and text_hash = p_text_hash and voice_id = p_voice and model = p_model) then
      case when exists (select 1 from public.voice_clips where line_key = p_key and text_hash = p_text_hash and voice_id = p_voice) then 'final' else 'revoice' end
    else 'revoice' end;
  insert into public.voice_clips (hash, line_key, text_hash, voice_id, model, chars, bytes, credits, reason, created_by)
  values (p_hash, p_key, p_text_hash, p_voice, p_model, p_chars, p_bytes, greatest(coalesce(p_credits, 0), 0), why, auth.uid());
  return why;
end $$;

-- Studio Overview and Voice: characters and credits recorded this month, by why.
create or replace function public.admin_voice_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('content.read');
  return (select jsonb_build_object('month', to_char(date_trunc('month', now()), 'YYYY-MM'),
    'chars', coalesce(sum(chars), 0), 'credits', coalesce(sum(credits), 0), 'clips', count(*),
    'by_reason', coalesce((select jsonb_object_agg(reason, c) from (select reason, sum(chars) c from public.voice_clips
      where created_at >= date_trunc('month', now()) group by reason) r), '{}'::jsonb),
    'credits_by_reason', coalesce((select jsonb_object_agg(reason, c) from (select reason, sum(credits) c from public.voice_clips
      where created_at >= date_trunc('month', now()) group by reason) r), '{}'::jsonb))
    from public.voice_clips where created_at >= date_trunc('month', now()));
end $$;

revoke all on function public.voice_recorded(), public.voice_line_statuses(), public.admin_voice_mark(text[], text),
  public.admin_voice_clip_add(text, text, text, text, text, integer, integer, boolean, numeric), public.admin_voice_usage() from public, anon, authenticated;
grant execute on function public.voice_recorded(), public.voice_line_statuses() to anon, authenticated;
grant execute on function public.admin_voice_mark(text[], text), public.admin_voice_clip_add(text, text, text, text, text, integer, integer, boolean, numeric),
  public.admin_voice_usage() to authenticated;

-- Credits are ElevenLabs' real limit (owner, December 2026): the Studio shows credits beside dollars, and recording stops
-- while this reserve is left for live answers. Rates per character come from ElevenLabs' model list (v4: 1, v4 Turbo: 0.5).
insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('narration.plan_credits',          'integer', '30000', 0, 10000000, 'Credits a month on the ElevenLabs plan (Starter: 30,000)', true, false),
  ('narration.credit_reserve',        'integer', '3000',  0, 1000000,  'Recording stops while this many credits remain, kept for live answers', true, false),
  ('narration.recorded_credits_per_char', 'number', '1',   0, 10, 'ElevenLabs credits per character with the best model', true, false),
  ('narration.live_credits_per_char',     'number', '0.5', 0, 10, 'ElevenLabs credits per character with the fast model', true, false)
on conflict (key) do update set default_value = excluded.default_value, description = excluded.description,
  min_value = excluded.min_value, max_value = excluded.max_value, is_public = excluded.is_public, is_locked = excluded.is_locked;

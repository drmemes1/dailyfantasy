-- Draft requests (Studio step B3): a gap in the question coverage, written down as "we need n questions for this
-- place, category, difficulty and kind". A writer works through them in the question editor. When an AI provider is
-- approved, its drafts will answer the same requests, arriving as origin 'ai' in review: the catalog's review rules
-- already stop those from being published without a human review. Nothing here publishes anything.
--
-- Difficulty maps onto the game's age bands: easy = 4-6, medium = 7-10, hard = grown-up.

create table public.draft_requests (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'trivia' check (kind in ('trivia', 'multiple_choice', 'open_answer', 'riddle', 'mystery_sound',
                                                               'fun_fact', 'discussion', 'observation', 'story', 'imagination', 'follow_up')),
  difficulty    text not null check (difficulty in ('easy', 'medium', 'hard')),
  place_kind    text check (place_kind is null or place_kind ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  category_id   text references public.question_categories(id),
  wanted        smallint not null default 3 check (wanted between 1 and 20),
  note          text not null default '' check (length(note) <= 300),
  status        text not null default 'open' check (status in ('open', 'closed')),
  requested_by  uuid,
  created_at    timestamptz not null default now(),
  closed_by     uuid,
  closed_at     timestamptz
);
alter table public.draft_requests enable row level security;
create index draft_requests_open on public.draft_requests (created_at desc) where status = 'open';
create index draft_requests_category on public.draft_requests (category_id);

-- Staff who can see content can see the requests. Nobody writes the table directly: only the two functions below.
create policy "staff read requests" on public.draft_requests for select to authenticated using (private.has_permission('content.read'));
revoke insert, update, delete, truncate on public.draft_requests from public, anon, authenticated;

create or replace function public.admin_request_drafts(p_kind text, p_difficulty text, p_place_kind text, p_category text,
                                                       p_wanted integer, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  perform private.require_permission('content.edit');
  insert into public.draft_requests (kind, difficulty, place_kind, category_id, wanted, note, requested_by)
  values (coalesce(nullif(p_kind, ''), 'trivia'), p_difficulty, nullif(p_place_kind, ''), nullif(p_category, ''),
          coalesce(p_wanted, 3), coalesce(trim(p_note), ''), auth.uid())
  returning id into rid;
  perform private.audit('drafts.requested', 'draft_request', rid::text, jsonb_build_object(
    'kind', coalesce(nullif(p_kind, ''), 'trivia'), 'difficulty', p_difficulty, 'place', nullif(p_place_kind, ''),
    'category', nullif(p_category, ''), 'wanted', coalesce(p_wanted, 3)));
  return rid;
end $$;

create or replace function public.admin_close_draft_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission('content.edit');
  update public.draft_requests set status = 'closed', closed_by = auth.uid(), closed_at = now() where id = p_id and status = 'open';
  if not found then raise exception 'no open draft request %', p_id using errcode = 'P0002'; end if;
  perform private.audit('drafts.closed', 'draft_request', p_id::text, '{}'::jsonb);
end $$;

revoke all on function public.admin_request_drafts(text, text, text, text, integer, text), public.admin_close_draft_request(uuid) from public, anon, authenticated;
grant execute on function public.admin_request_drafts(text, text, text, text, integer, text), public.admin_close_draft_request(uuid) to authenticated;

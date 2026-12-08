-- Voice lines (asked for by the voice chat, F8): per-item hints, "tell me more", closing lines and reactions that
-- Juniper speaks, kept as catalog content under D10: drafts, review, publishing, history, never deleted.
-- Lines written by AI need a human review before they can be published, on top of the catalog's own review rules,
-- because they are spoken to children.
create table public.voice_lines (
  id               text primary key check (id ~ '^[a-z0-9][a-z0-9_.-]{1,95}$'),
  item_type        text not null check (item_type in ('question', 'collectible', 'place', 'expedition', 'line')),
  item_id          text not null check (length(item_id) between 1 and 96),
  kind             text not null check (kind in ('hint', 'more', 'close', 'reaction')),
  ages             text not null default 'all' check (ages in ('4-6', '7-10', 'grown-up', 'all')),
  text             text not null check (length(trim(text)) between 1 and 300),
  voice_clip       text check (voice_clip is null or voice_clip ~ '^[A-Za-z0-9_.-]{1,120}$'),   -- the recording's key in audio/
  origin           text not null default 'team' check (origin in ('team', 'ai', 'community')),
  reviewed         text[] not null default '{}',
  status           public.content_status not null default 'draft',
  content_version  integer not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  published_at     timestamptz,
  archived_at      timestamptz
);
create index voice_lines_item on public.voice_lines (item_type, item_id);
-- One live line per item, kind and age band (drafts and archived lines can pile up).
create unique index voice_lines_one_live on public.voice_lines (item_type, item_id, kind, ages) where status = 'published';

alter table public.voice_lines enable row level security;
create trigger voice_lines_guard before insert or update on public.voice_lines for each row execute function private.catalog_guard();
create trigger voice_lines_revision after insert or update on public.voice_lines for each row execute function private.catalog_revision();
create trigger voice_lines_no_delete before delete on public.voice_lines for each row execute function private.catalog_no_delete();
create policy "published is public" on public.voice_lines for select to anon, authenticated using (status = 'published');
create policy "staff read everything" on public.voice_lines for select to authenticated using (private.has_permission('content.read'));
create policy "editors add" on public.voice_lines for insert to authenticated with check (private.has_permission('content.edit'));
create policy "editors change" on public.voice_lines for update to authenticated
  using (private.has_permission('content.edit')) with check (private.has_permission('content.edit'));

create or replace function private.voice_line_human_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' and new.origin <> 'team' and not exists (select 1 from unnest(new.reviewed) r where r like 'human %') then
    raise exception 'review rules: % voice lines need a human review before children hear them', new.origin
      using errcode = '23514', hint = 'human_review_required';
  end if;
  return new;
end $$;
create trigger voice_lines_human_review before insert or update on public.voice_lines for each row execute function private.voice_line_human_review();

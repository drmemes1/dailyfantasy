-- Identity and families. Accounts (auth.users) are adults only: parents and staff. Player profiles belong to a
-- family and are never accounts. Child profiles are refused while privacy.child_cloud_sync is off (decision D2),
-- and need an active parental consent record even when it is on.

create type public.family_role as enum ('owner', 'guardian', 'member');
create type public.profile_kind as enum ('child', 'adult');

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------

create table public.user_profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  display_name    text check (display_name is null or length(display_name) between 1 and 60),
  account_status  text not null default 'active' check (account_status in ('active', 'suspended')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.user_profiles enable row level security;
create trigger user_profiles_touch before update on public.user_profiles for each row execute function private.touch_updated_at();

create table public.families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 60),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.families enable row level security;
create trigger families_touch before update on public.families for each row execute function private.touch_updated_at();

create table public.family_memberships (
  family_id   uuid not null references public.families(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        public.family_role not null default 'member',
  created_at  timestamptz not null default now(),
  primary key (family_id, user_id)
);
alter table public.family_memberships enable row level security;
create index family_memberships_user on public.family_memberships (user_id);

create table public.player_profiles (
  id                     uuid primary key default gen_random_uuid(),   -- the device's local profile id may be reused
  family_id              uuid not null references public.families(id) on delete cascade,
  kind                   public.profile_kind not null,
  nickname               text check (nickname is null or (length(trim(nickname)) between 1 and 24
                                       and nickname !~* '(https?://|www\.|@|[0-9]{3,})')),
  age_bracket            text check (age_bracket in ('4-6', '7-10', '11-13', '14-17', 'adult')),
  avatar_id              text check (avatar_id is null or length(avatar_id) <= 64),
  selected_vehicle_id    text,
  selected_companion_id  text check (selected_companion_id is null or length(selected_companion_id) <= 64),
  version                integer not null default 1,                   -- bumped on every change, for sync conflicts
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check ((kind = 'adult') = (coalesce(age_bracket, 'adult') = 'adult'))
);
alter table public.player_profiles enable row level security;
create index player_profiles_family on public.player_profiles (family_id);

create table public.player_preferences (
  profile_id   uuid primary key references public.player_profiles(id) on delete cascade,
  preferences  jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) < 8192),
  updated_at   timestamptz not null default now()
);
alter table public.player_preferences enable row level security;
create trigger player_preferences_touch before update on public.player_preferences for each row execute function private.touch_updated_at();

-- Consent is separate from signing in. A record says which adult agreed to what, under which version of the notice
-- and how. Records are never deleted; revoking sets revoked_at. Whether a method counts as verifiable parental
-- consent is a legal question for the owner (docs/PRIVACY.md); the method is recorded so it can be judged later.
create table public.consent_records (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  granted_by      uuid references auth.users(id) on delete set null,
  purpose         text not null check (purpose in ('child_cloud_sync', 'location_features', 'voice_processing', 'image_upload', 'travel_journal')),
  notice_version  text not null check (length(notice_version) between 1 and 40),
  method          text not null default 'in_app_checkbox' check (method in ('in_app_checkbox', 'email_confirmation', 'card_check', 'signed_form', 'other')),
  granted_at      timestamptz not null default now(),
  revoked_at      timestamptz
);
alter table public.consent_records enable row level security;
create index consent_records_family on public.consent_records (family_id, purpose) where revoked_at is null;

create table public.account_deletion_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references auth.users(id) on delete set null,
  status        text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  requested_at  timestamptz not null default now(),
  processed_at  timestamptz,
  processed_by  uuid,
  note          text not null default ''
);
alter table public.account_deletion_requests enable row level security;
create unique index account_deletion_requests_one_pending on public.account_deletion_requests (user_id) where status = 'pending';

-- ---------------------------------------------------------------------------------------------------------------
-- Helpers. SECURITY DEFINER so policies on family tables can check membership without recursion.
-- ---------------------------------------------------------------------------------------------------------------

create or replace function private.is_family_member(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_memberships m where m.family_id = p_family and m.user_id = auth.uid());
$$;

create or replace function private.is_family_manager(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_memberships m
                 where m.family_id = p_family and m.user_id = auth.uid() and m.role in ('owner', 'guardian'));
$$;

create or replace function private.profile_family(p_profile uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.player_profiles where id = p_profile;
$$;

create or replace function private.has_consent(p_family uuid, p_purpose text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.consent_records c
                 where c.family_id = p_family and c.purpose = p_purpose and c.revoked_at is null);
$$;

-- Every new account gets a user profile.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- Account status is changed only by staff functions, not by the user.
create or replace function private.guard_user_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.account_status is distinct from old.account_status and not private.is_trusted_session() then
    raise exception 'account status is changed by support only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger user_profiles_guard before update on public.user_profiles for each row execute function private.guard_user_profile();

-- The D2 gate, the family that owns a profile, and the version counter.
create or replace function private.guard_player_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.family_id <> old.family_id then
      raise exception 'a profile cannot move to another family' using errcode = '42501';
    end if;
    if new.kind <> old.kind then
      raise exception 'a profile cannot change between child and adult' using errcode = '42501';
    end if;
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  if new.kind = 'child' then
    if not private.config_bool('privacy.child_cloud_sync', false) then
      raise exception 'child profiles stay on the device (decision D2)' using errcode = '42501', hint = 'child_cloud_sync_disabled';
    end if;
    if not private.has_consent(new.family_id, 'child_cloud_sync') then
      raise exception 'parental consent for cloud sync is required' using errcode = '42501', hint = 'consent_required';
    end if;
  end if;
  return new;
end $$;
create trigger player_profiles_guard before insert or update on public.player_profiles
  for each row execute function private.guard_player_profile();

-- ---------------------------------------------------------------------------------------------------------------
-- Policies. Staff have no blanket access to family tables: support reads go through audited functions.
-- ---------------------------------------------------------------------------------------------------------------

create policy "own profile" on public.user_profiles for select to authenticated using (id = (select auth.uid()));
create policy "edit own profile" on public.user_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members see their families" on public.families for select to authenticated using (private.is_family_member(id));
create policy "managers rename their families" on public.families for update to authenticated
  using (private.is_family_manager(id)) with check (private.is_family_manager(id));
-- Families are created with create_family(), which also makes the creator the owner.

create policy "members see memberships" on public.family_memberships for select to authenticated using (private.is_family_member(family_id));

create policy "members see profiles" on public.player_profiles for select to authenticated using (private.is_family_member(family_id));
create policy "managers add profiles" on public.player_profiles for insert to authenticated with check (private.is_family_manager(family_id));
create policy "managers edit profiles" on public.player_profiles for update to authenticated
  using (private.is_family_manager(family_id)) with check (private.is_family_manager(family_id));
create policy "managers remove profiles" on public.player_profiles for delete to authenticated using (private.is_family_manager(family_id));

create policy "members see preferences" on public.player_preferences for select to authenticated
  using (private.is_family_member(private.profile_family(profile_id)));
create policy "managers add preferences" on public.player_preferences for insert to authenticated
  with check (private.is_family_manager(private.profile_family(profile_id)));
create policy "managers edit preferences" on public.player_preferences for update to authenticated
  using (private.is_family_manager(private.profile_family(profile_id)))
  with check (private.is_family_manager(private.profile_family(profile_id)));

create policy "members see consent" on public.consent_records for select to authenticated using (private.is_family_member(family_id));

create policy "own deletion requests" on public.account_deletion_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.has_permission('privacy.manage'));

-- ---------------------------------------------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------------------------------------------

create or replace function public.create_family(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if (select count(*) from public.family_memberships where user_id = auth.uid()) >= 10 then
    raise exception 'an account can belong to at most 10 families' using errcode = '54000';
  end if;
  insert into public.families (name, created_by) values (p_name, auth.uid()) returning id into fid;
  insert into public.family_memberships (family_id, user_id, role) values (fid, auth.uid(), 'owner');
  return fid;
end $$;

create or replace function public.record_consent(p_family uuid, p_purpose text, p_notice_version text, p_method text default 'in_app_checkbox')
returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if not private.is_family_manager(p_family) then
    raise exception 'only a parent or guardian of this family can give consent' using errcode = '42501';
  end if;
  insert into public.consent_records (family_id, granted_by, purpose, notice_version, method)
  values (p_family, auth.uid(), p_purpose, p_notice_version, p_method) returning id into cid;
  return cid;
end $$;

-- Revoking cloud sync for children deletes the family's child profiles and their progress from the cloud. The
-- copy on the family's devices is untouched.
create or replace function public.revoke_consent(p_consent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.consent_records;
begin
  select * into c from public.consent_records where id = p_consent;
  if not found or not private.is_family_manager(c.family_id) then
    raise exception 'only a parent or guardian of this family can revoke consent' using errcode = '42501';
  end if;
  update public.consent_records set revoked_at = now() where id = p_consent and revoked_at is null;
  if c.purpose = 'child_cloud_sync' and not private.has_consent(c.family_id, 'child_cloud_sync') then
    delete from public.player_profiles where family_id = c.family_id and kind = 'child';
  end if;
end $$;

create or replace function public.request_account_deletion() returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select id into rid from public.account_deletion_requests where user_id = auth.uid() and status = 'pending';
  if rid is null then
    insert into public.account_deletion_requests (user_id) values (auth.uid()) returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.cancel_account_deletion() returns void
language sql security definer set search_path = '' as $$
  update public.account_deletion_requests set status = 'cancelled', processed_at = now()
  where user_id = auth.uid() and status = 'pending';
$$;

-- Deletes the account. Families where this was the only adult are deleted with everything in them; in shared
-- families only the membership goes, and ownership passes to the longest-standing other adult.
create or replace function public.admin_process_account_deletion(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.account_deletion_requests; f record;
begin
  perform private.require_permission('privacy.manage');
  select * into r from public.account_deletion_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'no pending request %', p_request using errcode = 'P0002'; end if;
  for f in select m.family_id, m.role from public.family_memberships m where m.user_id = r.user_id loop
    if (select count(*) from public.family_memberships where family_id = f.family_id) = 1 then
      delete from public.families where id = f.family_id;
    else
      delete from public.family_memberships where family_id = f.family_id and user_id = r.user_id;
      if f.role = 'owner' and not exists (select 1 from public.family_memberships where family_id = f.family_id and role = 'owner') then
        update public.family_memberships set role = 'owner'
        where (family_id, user_id) = (select family_id, user_id from public.family_memberships
                                      where family_id = f.family_id order by created_at limit 1);
      end if;
    end if;
  end loop;
  update public.account_deletion_requests set status = 'completed', processed_at = now(), processed_by = auth.uid() where id = p_request;
  perform private.audit('privacy.account_deleted', 'deletion_request', p_request::text, '{}'::jsonb);
  delete from auth.users where id = r.user_id;
end $$;

revoke all on function public.create_family(text), public.record_consent(uuid, text, text, text), public.revoke_consent(uuid),
  public.request_account_deletion(), public.cancel_account_deletion(), public.admin_process_account_deletion(uuid)
  from public, anon, authenticated;
grant execute on function public.create_family(text), public.record_consent(uuid, text, text, text), public.revoke_consent(uuid),
  public.request_account_deletion(), public.cancel_account_deletion(), public.admin_process_account_deletion(uuid) to authenticated;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

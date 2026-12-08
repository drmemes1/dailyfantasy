-- Groo backend foundation: helper schema, administrator roles and permissions, the append-only audit log,
-- versioned game configuration and feature flags.
--
-- Conventions for every migration (see docs/DATABASE.md):
--   * Every table in public has Row Level Security enabled. Supabase grants table rights to anon and authenticated,
--     so a table without policies is closed, and a policy is the only way in.
--   * Trusted operations are SECURITY DEFINER functions with an empty search_path and fully qualified names.
--   * Helpers live in the private schema, which the Supabase API does not expose.
--   * Functions in public are revoked from public and anon, then granted to the roles that need them.

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------------------------------------------

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Raises on UPDATE or DELETE: used on the audit log, the ledger and revision history.
create or replace function private.forbid_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end $$;

-- Statements run by the database owner, the service role or a SECURITY DEFINER function (which checks its own
-- authorisation first) are trusted by the write triggers. Everything from the browser runs as anon or authenticated.
create or replace function private.is_trusted_session() returns boolean
language sql stable set search_path = '' as $$
  select current_user in ('postgres', 'service_role', 'supabase_admin');
$$;

create or replace function private.try_uuid(t text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Game configuration: typed keys with a version history. The current value is the newest version, or the default.
-- Locked keys (for example the D2 gate) can only change in a migration, never from the dashboard.
-- Driver safety, authorisation and privacy rules are not configuration and are not stored here.
-- ---------------------------------------------------------------------------------------------------------------

create table public.game_config_keys (
  key            text primary key check (key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  value_type     text not null check (value_type in ('boolean', 'integer', 'number', 'string', 'json')),
  default_value  jsonb not null,
  min_value      numeric,
  max_value      numeric,
  description    text not null,
  is_public      boolean not null default false,   -- readable by the game without signing in
  is_locked      boolean not null default false    -- changed only by migration
);
alter table public.game_config_keys enable row level security;

create table public.game_config_versions (
  id          bigint generated always as identity primary key,
  key         text not null references public.game_config_keys(key) on delete cascade,
  version     integer not null check (version > 0),
  value       jsonb not null,
  note        text not null default '',
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (key, version)
);
alter table public.game_config_versions enable row level security;
create trigger game_config_versions_append_only before update or delete on public.game_config_versions
  for each row execute function private.forbid_mutation();

create or replace function private.config(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select v.value from public.game_config_versions v where v.key = p_key order by v.version desc limit 1),
    (select k.default_value from public.game_config_keys k where k.key = p_key));
$$;

create or replace function private.config_bool(p_key text, p_fallback boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((private.config(p_key))::text::boolean, p_fallback);
$$;

create or replace function private.config_int(p_key text, p_fallback integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((private.config(p_key))::text::integer, p_fallback);
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Administrator roles and permissions. Permissions are checked in the database, never only in the dashboard.
-- ---------------------------------------------------------------------------------------------------------------

create table public.admin_roles (
  id           text primary key check (id ~ '^[a-z_]+$'),
  name         text not null,
  description  text not null default ''
);
alter table public.admin_roles enable row level security;

create table public.admin_permissions (
  id           text primary key check (id = '*' or id ~ '^[a-z_]+(\.[a-z_]+)+$'),
  description  text not null default ''
);
alter table public.admin_permissions enable row level security;

create table public.admin_role_permissions (
  role_id        text not null references public.admin_roles(id) on delete cascade,
  permission_id  text not null references public.admin_permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);
alter table public.admin_role_permissions enable row level security;

create table public.admin_role_assignments (
  user_id     uuid not null references auth.users(id) on delete cascade,
  role_id     text not null references public.admin_roles(id),
  granted_by  uuid references auth.users(id) on delete set null,
  granted_at  timestamptz not null default now(),
  primary key (user_id, role_id)
);
alter table public.admin_role_assignments enable row level security;

-- True when the signed-in user holds the permission through a role and, unless the locked setting says otherwise,
-- signed in with a second factor (Supabase puts aal2 in the token after multi-factor authentication).
create or replace function private.has_permission(p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not private.config_bool('admin.require_mfa', true))
    and exists (
      select 1
      from public.admin_role_assignments a
      join public.admin_role_permissions rp on rp.role_id = a.role_id
      where a.user_id = auth.uid() and (rp.permission_id = p_permission or rp.permission_id = '*'));
$$;

create or replace function private.require_permission(p_permission text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission(p_permission) then
    raise exception 'permission % required', p_permission using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Audit log: append-only, written only by SECURITY DEFINER functions.
-- ---------------------------------------------------------------------------------------------------------------

create table public.admin_audit_logs (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  action       text not null,
  target_type  text not null default '',
  target_id    text not null default '',
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
alter table public.admin_audit_logs enable row level security;
create index admin_audit_logs_created_at on public.admin_audit_logs (created_at desc);
create index admin_audit_logs_target on public.admin_audit_logs (target_type, target_id);
create trigger admin_audit_logs_append_only before update or delete on public.admin_audit_logs
  for each row execute function private.forbid_mutation();

create or replace function private.audit(p_action text, p_target_type text, p_target_id text, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, coalesce(p_target_type, ''), coalesce(p_target_id, ''), coalesce(p_details, '{}'::jsonb));
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Feature flags: readable by everyone (they hold no private data), changed by config.manage, audited.
-- Flags in flags.json stay the built-in defaults; these override them once the game reads them (Phase 4).
-- ---------------------------------------------------------------------------------------------------------------

create table public.feature_flags (
  key              text primary key check (key ~ '^[a-zA-Z][a-zA-Z0-9]*$'),
  description      text not null default '',
  enabled          boolean not null default false,
  rollout_percent  integer not null default 100 check (rollout_percent between 0 and 100),
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);
alter table public.feature_flags enable row level security;
create trigger feature_flags_touch before update on public.feature_flags
  for each row execute function private.touch_updated_at();

create or replace function private.audit_feature_flag() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.audit('feature_flag.' || lower(tg_op), 'feature_flag', coalesce(new.key, old.key),
    jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new)));
  return coalesce(new, old);
end $$;
create trigger feature_flags_audit after insert or update or delete on public.feature_flags
  for each row execute function private.audit_feature_flag();

-- ---------------------------------------------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------------------------------------------

create policy "public keys are readable" on public.game_config_keys
  for select to anon, authenticated using (is_public or private.has_permission('config.read'));
create policy "public values are readable" on public.game_config_versions
  for select to anon, authenticated using (
    private.has_permission('config.read')
    or exists (select 1 from public.game_config_keys k where k.key = game_config_versions.key and k.is_public));

create policy "staff read roles" on public.admin_roles for select to authenticated using (private.has_permission('admin.roles.read'));
create policy "staff read permissions" on public.admin_permissions for select to authenticated using (private.has_permission('admin.roles.read'));
create policy "staff read role permissions" on public.admin_role_permissions for select to authenticated using (private.has_permission('admin.roles.read'));
create policy "see own roles, staff see all" on public.admin_role_assignments for select to authenticated
  using (user_id = (select auth.uid()) or private.has_permission('admin.roles.read'));
-- No insert, update or delete policies on roles: only the functions below change them.

create policy "auditors read the log" on public.admin_audit_logs for select to authenticated using (private.has_permission('audit.read'));

create policy "flags are public" on public.feature_flags for select to anon, authenticated using (true);
create policy "config managers add flags" on public.feature_flags for insert to authenticated with check (private.has_permission('config.manage'));
create policy "config managers change flags" on public.feature_flags for update to authenticated
  using (private.has_permission('config.manage')) with check (private.has_permission('config.manage'));

-- ---------------------------------------------------------------------------------------------------------------
-- Functions the dashboard calls
-- ---------------------------------------------------------------------------------------------------------------

-- The permissions of the signed-in user, so the dashboard knows what to show. The database still checks every action.
create or replace function public.my_admin_permissions() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct rp.permission_id order by rp.permission_id), '{}')
  from public.admin_role_assignments a
  join public.admin_role_permissions rp on rp.role_id = a.role_id
  where a.user_id = auth.uid()
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not private.config_bool('admin.require_mfa', true));
$$;

create or replace function public.admin_grant_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission('admin.roles.manage');
  if p_role = 'super_admin' and not private.has_permission('*') then
    raise exception 'only a super admin can grant super admin' using errcode = '42501';
  end if;
  insert into public.admin_role_assignments (user_id, role_id, granted_by) values (p_user, p_role, auth.uid())
  on conflict do nothing;
  perform private.audit('admin.role.grant', 'user', p_user::text, jsonb_build_object('role', p_role));
end $$;

create or replace function public.admin_revoke_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_permission('admin.roles.manage');
  if p_role = 'super_admin' then
    if not private.has_permission('*') then
      raise exception 'only a super admin can revoke super admin' using errcode = '42501';
    end if;
    if (select count(*) from public.admin_role_assignments where role_id = 'super_admin') <= 1 then
      raise exception 'cannot remove the last super admin' using errcode = 'P0001';
    end if;
  end if;
  delete from public.admin_role_assignments where user_id = p_user and role_id = p_role;
  perform private.audit('admin.role.revoke', 'user', p_user::text, jsonb_build_object('role', p_role));
end $$;

-- Sets a configuration value after checking its type and range. Every change is a new version; rollback is
-- setting an older value again, so history is never lost.
create or replace function public.admin_set_config(p_key text, p_value jsonb, p_note text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  k public.game_config_keys;
  n numeric;
  next_version integer;
begin
  perform private.require_permission('config.manage');
  select * into k from public.game_config_keys where key = p_key;
  if not found then raise exception 'unknown configuration key %', p_key using errcode = 'P0002'; end if;
  if k.is_locked then raise exception 'configuration key % is locked and changes only by migration', p_key using errcode = '42501'; end if;
  if coalesce(length(trim(p_note)), 0) < 5 then raise exception 'a note explaining the change is required' using errcode = '22023'; end if;
  case k.value_type
    when 'boolean' then if jsonb_typeof(p_value) <> 'boolean' then raise exception '% must be true or false', p_key using errcode = '22023'; end if;
    when 'string'  then if jsonb_typeof(p_value) <> 'string' then raise exception '% must be text', p_key using errcode = '22023'; end if;
    when 'json'    then null;
    else
      if jsonb_typeof(p_value) <> 'number' then raise exception '% must be a number', p_key using errcode = '22023'; end if;
      n := (p_value)::text::numeric;
      if k.value_type = 'integer' and n <> trunc(n) then raise exception '% must be a whole number', p_key using errcode = '22023'; end if;
      if (k.min_value is not null and n < k.min_value) or (k.max_value is not null and n > k.max_value) then
        raise exception '% must be between % and %', p_key, k.min_value, k.max_value using errcode = '22023';
      end if;
  end case;
  select coalesce(max(version), 0) + 1 into next_version from public.game_config_versions where key = p_key;
  insert into public.game_config_versions (key, version, value, note, created_by) values (p_key, next_version, p_value, p_note, auth.uid());
  perform private.audit('config.set', 'config', p_key, jsonb_build_object('version', next_version, 'value', p_value, 'note', p_note));
  return next_version;
end $$;

create or replace function public.admin_rollback_config(p_key text, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  select value into v from public.game_config_versions where key = p_key and version = p_version;
  if not found then raise exception 'no version % of %', p_version, p_key using errcode = 'P0002'; end if;
  return public.admin_set_config(p_key, v, 'rollback to version ' || p_version);
end $$;

-- Public settings the game may read without signing in.
create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k.key, private.config(k.key)), '{}'::jsonb) from public.game_config_keys k where k.is_public;
$$;

-- The first super admin. Not callable from the browser: run once from the SQL editor or with the service role
-- (docs/ADMIN.md). Works only while no super admin exists.
create or replace function public.bootstrap_super_admin(p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if exists (select 1 from public.admin_role_assignments where role_id = 'super_admin') then
    raise exception 'a super admin already exists; grant roles from the dashboard' using errcode = '42501';
  end if;
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'no account with that email; sign in once first' using errcode = 'P0002'; end if;
  insert into public.admin_role_assignments (user_id, role_id) values (uid, 'super_admin');
  insert into public.admin_audit_logs (actor_id, action, target_type, target_id) values (null, 'admin.bootstrap', 'user', uid::text);
  return uid;
end $$;

revoke all on function public.my_admin_permissions(), public.admin_grant_role(uuid, text), public.admin_revoke_role(uuid, text),
  public.admin_set_config(text, jsonb, text), public.admin_rollback_config(text, integer), public.get_public_config(),
  public.bootstrap_super_admin(text) from public, anon, authenticated;
grant execute on function public.my_admin_permissions(), public.admin_grant_role(uuid, text), public.admin_revoke_role(uuid, text),
  public.admin_set_config(text, jsonb, text), public.admin_rollback_config(text, integer) to authenticated;
grant execute on function public.get_public_config() to anon, authenticated;
grant execute on function public.bootstrap_super_admin(text) to service_role;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

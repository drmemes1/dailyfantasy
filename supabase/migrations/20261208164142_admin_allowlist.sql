-- Studio access, simplified by the owner (December 2026):
--   * Only emails on an allow-list may hold or use an admin role. The list lives in the private schema, which the API
--     never exposes. It starts empty here: the owner's email is added directly in each project's database, so no
--     personal email is kept in the repository. Adding another email is one insert, made only on the owner's word.
--   * Staff sign in with a password (or an emailed code). The authenticator-app requirement (admin.require_mfa) is
--     turned off. Turning it back on is one new version of that locked setting, in a migration.

create table private.admin_allowed_emails (
  email     text primary key check (email = lower(trim(email)) and email like '%_@_%._%'),
  added_at  timestamptz not null default now(),
  note      text not null default ''
);
alter table private.admin_allowed_emails enable row level security;
revoke all on private.admin_allowed_emails from public, anon, authenticated;

-- The account's email must be on the list and confirmed (a code or link sent to it was used).
create or replace function private.is_allowed_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (
    select 1 from auth.users u join private.admin_allowed_emails a on a.email = lower(u.email)
    where u.id = p_user and u.email_confirmed_at is not null);
$$;
revoke all on function private.is_allowed_admin(uuid) from public, anon, authenticated;

create or replace function private.has_permission(p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and private.is_allowed_admin(auth.uid())
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not private.config_bool('admin.require_mfa', true))
    and exists (
      select 1
      from public.admin_role_assignments a
      join public.admin_role_permissions rp on rp.role_id = a.role_id
      where a.user_id = auth.uid() and (rp.permission_id = p_permission or rp.permission_id = '*'));
$$;

create or replace function public.my_admin_permissions() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct rp.permission_id order by rp.permission_id), '{}')
  from public.admin_role_assignments a
  join public.admin_role_permissions rp on rp.role_id = a.role_id
  where a.user_id = auth.uid()
    and private.is_allowed_admin(auth.uid())
    and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not private.config_bool('admin.require_mfa', true));
$$;

-- What the Studio's sign-in needs to know about the signed-in account: whether it is on the list, whether an
-- authenticator code is required, and whether it has a role yet. Nothing about anyone else.
create or replace function public.admin_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'allowed', private.is_allowed_admin(auth.uid()),
    'mfa_required', private.config_bool('admin.require_mfa', true),
    'has_role', exists (select 1 from public.admin_role_assignments where user_id = auth.uid()));
$$;
revoke all on function public.admin_access() from public, anon, authenticated;
grant execute on function public.admin_access() to authenticated;

-- Roles go only to allowed accounts, whoever grants them.
create or replace function private.guard_role_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_allowed_admin(new.user_id) then
    raise exception 'that account is not on the admin allow-list' using errcode = '42501', hint = 'not_allowed';
  end if;
  return new;
end $$;
revoke all on function private.guard_role_assignment() from public, anon, authenticated;
create trigger admin_role_assignments_allowlist before insert or update on public.admin_role_assignments
  for each row execute function private.guard_role_assignment();

-- The owner's choice: a password instead of an authenticator app.
insert into public.game_config_versions (key, version, value, note)
select 'admin.require_mfa', coalesce(max(version), 0) + 1, 'false'::jsonb, 'Owner: Studio sign-in by password; admin limited to the allow-list'
from public.game_config_versions where key = 'admin.require_mfa';

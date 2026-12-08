-- Read functions for the GROO ADMIN dashboard (Phase 3). Each checks a permission (and so a second factor), returns
-- only what its page needs, and never a child's data or a player's nickname. Lookups by email are audited with a
-- reason, like the family summary.

-- Overview: totals only.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  by_status jsonb;
begin
  perform private.require_permission('analytics.read');
  select jsonb_object_agg(t, counts) into by_status from (
    select 'questions' t, coalesce(jsonb_object_agg(status, n), '{}'::jsonb) counts from (select status::text, count(*) n from public.questions group by 1) s
    union all select 'collectibles', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.collectibles group by 1) s
    union all select 'vehicles', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.vehicles group by 1) s
    union all select 'expeditions', coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status::text, count(*) n from public.expeditions group by 1) s
  ) x;
  return jsonb_build_object(
    'catalog', by_status,
    'families', (select count(*) from public.families),
    'accounts', (select count(*) from public.user_profiles),
    'player_profiles', (select count(*) from public.player_profiles),
    'gems_earned_7d', (select coalesce(sum(amount), 0) from public.wallet_transactions where amount > 0 and created_at > now() - interval '7 days'),
    'gems_spent_7d', (select coalesce(-sum(amount), 0) from public.wallet_transactions where amount < 0 and created_at > now() - interval '7 days'),
    'discoveries_7d', (select count(*) from public.player_collectibles where first_found_at > now() - interval '7 days'),
    'deletion_requests_pending', (select count(*) from public.account_deletion_requests where status = 'pending'),
    'latest_publication', (select jsonb_build_object('version', version, 'published_at', published_at, 'item_counts', item_counts)
                           from public.content_publications order by id desc limit 1)
  );
end $$;

-- Staff and their roles, with the email they sign in with (staff only, never players).
create or replace function public.admin_list_staff() returns table (user_id uuid, email text, roles text[], granted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('admin.roles.read');
  return query
    select a.user_id, u.email::text, array_agg(a.role_id order by a.role_id), min(a.granted_at)
    from public.admin_role_assignments a join auth.users u on u.id = a.user_id
    group by a.user_id, u.email order by min(a.granted_at);
end $$;

-- Grant a role to the account with this email. The person must have signed in once. admin_grant_role checks the
-- permission and writes the audit entry.
create or replace function public.admin_grant_role_by_email(p_email text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  perform private.require_permission('admin.roles.manage');
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'no account with that email; ask them to sign in once at /account' using errcode = 'P0002'; end if;
  perform public.admin_grant_role(uid, p_role);
  return uid;
end $$;

-- Support: the families of the account with this email, so a parent's message can be matched to a family.
-- Returns ids and roles only (no family names); audited with the reason.
create or replace function public.admin_find_families(p_email text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid; result jsonb;
begin
  perform private.require_permission('families.read');
  if coalesce(length(trim(p_reason)), 0) < 10 then raise exception 'a reason of at least 10 characters is required' using errcode = '22023'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  select coalesce(jsonb_agg(jsonb_build_object('family_id', m.family_id, 'role', m.role, 'joined_at', m.created_at) order by m.created_at), '[]'::jsonb)
    into result from public.family_memberships m where m.user_id = uid;
  perform private.audit('support.families_found', 'user', coalesce(uid::text, ''), jsonb_build_object('reason', p_reason, 'found', jsonb_array_length(result)));
  return result;
end $$;

-- Privacy queue: deletion requests, newest first.
create or replace function public.admin_list_deletion_requests() returns table (id uuid, user_id uuid, status text, requested_at timestamptz, processed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('privacy.manage');
  return query select r.id, r.user_id, r.status, r.requested_at, r.processed_at
    from public.account_deletion_requests r order by r.requested_at desc limit 200;
end $$;

revoke all on function public.admin_overview(), public.admin_list_staff(), public.admin_grant_role_by_email(text, text),
  public.admin_find_families(text, text), public.admin_list_deletion_requests() from public, anon, authenticated;
grant execute on function public.admin_overview(), public.admin_list_staff(), public.admin_grant_role_by_email(text, text),
  public.admin_find_families(text, text), public.admin_list_deletion_requests() to authenticated;

-- F7: accounts and sync for families (decision D2, option B; docs/ARCHITECTURE.md section 5).
--
--   * Player profiles become pseudonymous: a random id, a kind, an avatar and a ride. Nicknames and age bands stay on
--     the device, so their columns go.
--   * Every family gets a shared profile (the family book and wallet).
--   * profile_progress: the allow-listed saved values that sync, with a version per value.
--   * family_settings: the family's privacy settings.
--   * Device pairing: a car shows a code, a parent approves it, and the car acts for that family with a secret whose
--     hash is all the database keeps. The car never signs in.
--   * One access check, private.can_act_for_family, for parents and paired devices alike.
-- Children's profiles still need the locked setting privacy.child_cloud_sync (off), the family's setting and a consent.

-- ---------------------------------------------------------------------------------------------------------------
-- Profiles without names
-- ---------------------------------------------------------------------------------------------------------------

alter table public.player_profiles drop column nickname, drop column age_bracket;
create unique index player_profiles_one_shared on public.player_profiles (family_id) where kind = 'shared';

-- ---------------------------------------------------------------------------------------------------------------
-- Privacy settings, one row per family
-- ---------------------------------------------------------------------------------------------------------------

create table public.family_settings (
  family_id         uuid primary key references public.families(id) on delete cascade,
  sync_enabled      boolean not null default true,    -- progress syncs between this family's devices
  pairing_enabled   boolean not null default true,    -- new cars can be linked
  child_cloud_sync  boolean not null default false,   -- children's profiles in the cloud (also needs the locked setting and consent)
  updated_at        timestamptz not null default now(),
  updated_by        uuid
);
alter table public.family_settings enable row level security;
create policy "members see settings" on public.family_settings for select to authenticated using (private.is_family_member(family_id));

-- New families get their settings and their shared profile; existing ones get them here.
create or replace function private.setup_family() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.family_settings (family_id) values (new.id) on conflict do nothing;
  insert into public.player_profiles (family_id, kind) values (new.id, 'shared');
  return null;
end $$;
create trigger families_setup after insert on public.families for each row execute function private.setup_family();
insert into public.family_settings (family_id) select id from public.families on conflict do nothing;
insert into public.player_profiles (family_id, kind)
  select f.id, 'shared' from public.families f where not exists (select 1 from public.player_profiles p where p.family_id = f.id and p.kind = 'shared');

-- The D2 gate now also needs the family's own setting. A shared profile can't be removed while its family exists.
create or replace function private.guard_player_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.kind = 'shared' and exists (select 1 from public.families where id = old.family_id) then
      raise exception 'the family''s shared profile stays as long as the family' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.family_id <> old.family_id then
      raise exception 'a profile cannot move to another family' using errcode = '42501';
    end if;
    if new.kind <> old.kind then
      raise exception 'a profile cannot change its kind' using errcode = '42501';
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
    if not coalesce((select child_cloud_sync from public.family_settings where family_id = new.family_id), false) then
      raise exception 'this family has not turned on children''s cloud sync' using errcode = '42501', hint = 'family_setting_off';
    end if;
  end if;
  return new;
end $$;
drop trigger player_profiles_guard on public.player_profiles;
create trigger player_profiles_guard before insert or update or delete on public.player_profiles
  for each row execute function private.guard_player_profile();

-- ---------------------------------------------------------------------------------------------------------------
-- Paired devices. The secret's hash is in its own table that no policy exposes.
-- ---------------------------------------------------------------------------------------------------------------

create table public.paired_devices (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  label         text not null default 'Car' check (length(trim(label)) between 1 and 40),
  approved_by   uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz,
  revoked_at    timestamptz
);
alter table public.paired_devices enable row level security;
create index paired_devices_family on public.paired_devices (family_id);
create index paired_devices_approved_by on public.paired_devices (approved_by);
create policy "members see devices" on public.paired_devices for select to authenticated using (private.is_family_member(family_id));

create table public.paired_device_secrets (
  device_id   uuid primary key references public.paired_devices(id) on delete cascade,
  token_hash  bytea not null unique
);
alter table public.paired_device_secrets enable row level security;

-- A code waiting for a parent. Codes last 10 minutes and are removed a day later.
create table public.pairing_codes (
  code        text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  token_hash  bytea not null unique,
  label       text not null default 'Car' check (length(trim(label)) between 1 and 40),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '10 minutes',
  device_id   uuid references public.paired_devices(id) on delete cascade
);
alter table public.pairing_codes enable row level security;
create index pairing_codes_expires on public.pairing_codes (expires_at);
create index pairing_codes_device on public.pairing_codes (device_id);

-- Wrong codes per account, so nobody can guess their way into another family's car.
create table public.pairing_failures (
  user_id  uuid not null references auth.users(id) on delete cascade,
  at       timestamptz not null default now()
);
alter table public.pairing_failures enable row level security;
create index pairing_failures_user on public.pairing_failures (user_id, at);

revoke all on public.paired_device_secrets, public.pairing_codes, public.pairing_failures from anon, authenticated;
revoke insert, update, delete, truncate on public.paired_devices, public.family_settings from anon, authenticated;

create or replace function private.hash_token(p_token text) returns bytea
language sql immutable set search_path = '' as $$ select sha256(convert_to(coalesce(p_token, ''), 'UTF8')) $$;

-- The paired device for a secret, if it is still linked.
create or replace function private.device_for_token(p_token text) returns public.paired_devices
language sql stable security definer set search_path = '' as $$
  select d.* from public.paired_device_secrets s join public.paired_devices d on d.id = s.device_id
  where s.token_hash = private.hash_token(p_token) and d.revoked_at is null and length(coalesce(p_token, '')) >= 40;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- One access check for parents and paired devices
-- ---------------------------------------------------------------------------------------------------------------

-- Inside device_call() the device's secret is in the transaction-local setting groo.device_token. It is checked
-- again here, so the setting alone grants nothing.
create or replace function private.can_act_for_family(p_family uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare d public.paired_devices;
begin
  if p_family is null then return false; end if;
  if not coalesce((select sync_enabled from public.family_settings where family_id = p_family), false) then return false; end if;
  if auth.uid() is not null and exists (select 1 from public.family_memberships m join public.user_profiles u on u.id = m.user_id
                                         where m.family_id = p_family and m.user_id = auth.uid() and u.account_status = 'active') then
    return true;
  end if;
  d := private.device_for_token(nullif(current_setting('groo.device_token', true), ''));
  return d.id is not null and d.family_id = p_family;
end $$;

create or replace function private.begin_profile_operation(p_profile uuid, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or length(p_key) not between 8 and 200 then
    raise exception 'an idempotency key of 8 to 200 characters is required' using errcode = '22023';
  end if;
  if not private.can_act_for_family(private.profile_family(p_profile)) then
    raise exception 'not allowed to act for this profile''s family' using errcode = '42501';
  end if;
  insert into public.player_wallets (profile_id, currency_id) values (p_profile, 'gems') on conflict do nothing;
  perform 1 from public.player_wallets where profile_id = p_profile and currency_id = 'gems' for update;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Progress that syncs
-- ---------------------------------------------------------------------------------------------------------------

create table public.profile_progress (
  profile_id  uuid not null references public.player_profiles(id) on delete cascade,
  name        text not null check (name in ('collection', 'found', 'asked', 'disc', 'score', 'ride', 'used', 'avatar', 'missions', 'achievements')),
  value       jsonb not null check (pg_column_size(value) < 65536),
  version     integer not null default 1,
  updated_at  timestamptz not null default now(),
  primary key (profile_id, name)
);
alter table public.profile_progress enable row level security;
create policy "members see progress" on public.profile_progress for select to authenticated
  using (private.is_family_member(private.profile_family(profile_id)));
revoke insert, update, delete, truncate on public.profile_progress from anon, authenticated;

-- Writes one value if the caller started from the server's current version (0 when there is none yet). Otherwise
-- nothing changes and the server's value comes back, for the device to merge and send again.
create or replace function public.sync_push(p_profile uuid, p_name text, p_value jsonb, p_base_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur public.profile_progress;
begin
  if not private.can_act_for_family(private.profile_family(p_profile)) then
    raise exception 'not allowed to act for this profile''s family' using errcode = '42501';
  end if;
  select * into cur from public.profile_progress where profile_id = p_profile and name = p_name for update;
  if coalesce(cur.version, 0) <> coalesce(p_base_version, 0) then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'version', cur.version, 'value', cur.value);
  end if;
  insert into public.profile_progress (profile_id, name, value) values (p_profile, p_name, p_value)
  on conflict (profile_id, name) do update set value = excluded.value, version = public.profile_progress.version + 1, updated_at = now()
  returning * into cur;
  return jsonb_build_object('ok', true, 'version', cur.version);
end $$;

-- Everything a device needs to catch up with its family: profiles (no names: there are none), balances, cards,
-- rides and progress with versions.
create or replace function public.sync_pull(p_family uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_act_for_family(p_family) then
    raise exception 'not allowed to act for this family' using errcode = '42501';
  end if;
  return jsonb_build_object('family_id', p_family, 'at', now(), 'profiles', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'kind', p.kind, 'avatar_id', p.avatar_id, 'selected_vehicle_id', p.selected_vehicle_id, 'version', p.version,
      'balance', private.balance(p.id),
      'collectibles', coalesce((select jsonb_agg(jsonb_build_object('id', c.collectible_id, 'times_found', c.times_found)) from public.player_collectibles c where c.profile_id = p.id), '[]'::jsonb),
      'vehicles', coalesce((select jsonb_agg(v.vehicle_id) from public.player_vehicles v where v.profile_id = p.id), '[]'::jsonb),
      'progress', coalesce((select jsonb_object_agg(g.name, jsonb_build_object('value', g.value, 'version', g.version)) from public.profile_progress g where g.profile_id = p.id), '{}'::jsonb))
      order by p.created_at)
    from public.player_profiles p where p.family_id = p_family), '[]'::jsonb));
end $$;

-- A new profile for a rider on a device. The device keeps the rider's name and the mapping to this id.
create or replace function public.create_player_profile(p_family uuid, p_kind text, p_avatar text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not private.can_act_for_family(p_family) then
    raise exception 'not allowed to act for this family' using errcode = '42501';
  end if;
  if p_kind not in ('adult', 'child') then raise exception 'a profile is adult or child' using errcode = '22023'; end if;
  if (select count(*) from public.player_profiles where family_id = p_family) >= 13 then
    raise exception 'a family can have at most 12 players' using errcode = '54000';
  end if;
  insert into public.player_profiles (family_id, kind, avatar_id) values (p_family, p_kind::public.profile_kind, nullif(p_avatar, ''))
  returning id into pid;
  return pid;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Privacy settings
-- ---------------------------------------------------------------------------------------------------------------

-- Turning children's sync on needs the locked setting and a consent record; turning it off deletes the family's
-- child profiles from the cloud (the devices keep their copy).
create or replace function public.set_family_settings(p_family uuid, p_sync boolean, p_pairing boolean, p_children boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_family_manager(p_family) then
    raise exception 'only a parent or guardian of this family can change its settings' using errcode = '42501';
  end if;
  if p_children and not private.config_bool('privacy.child_cloud_sync', false) then
    raise exception 'children''s cloud sync is not available yet' using errcode = '42501', hint = 'child_cloud_sync_disabled';
  end if;
  if p_children and not private.has_consent(p_family, 'child_cloud_sync') then
    raise exception 'parental consent for cloud sync is required' using errcode = '42501', hint = 'consent_required';
  end if;
  update public.family_settings set sync_enabled = coalesce(p_sync, sync_enabled), pairing_enabled = coalesce(p_pairing, pairing_enabled),
    child_cloud_sync = coalesce(p_children, child_cloud_sync), updated_at = now(), updated_by = auth.uid()
  where family_id = p_family;
  if p_children is false then
    delete from public.player_profiles where family_id = p_family and kind = 'child';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Pairing
-- ---------------------------------------------------------------------------------------------------------------

-- The car asks for a code. It gets the code to show and a secret to keep; only the secret's hash is stored.
create or replace function public.pair_start(p_label text default 'Car') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea; c text; tok text; tries integer := 0;
begin
  delete from public.pairing_codes where expires_at < now() - interval '1 day';
  if (select count(*) from public.pairing_codes where expires_at > now()) >= 5000 then
    raise exception 'too many cars are pairing right now; try again in a few minutes' using errcode = '54000';
  end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := '';
    for i in 0..5 loop c := c || substr(alphabet, get_byte(b, i) % 32 + 1, 1); end loop;
    begin
      insert into public.pairing_codes (code, token_hash, label) values (c, private.hash_token(tok), coalesce(nullif(trim(p_label), ''), 'Car'));
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('code', c, 'token', tok, 'expires_at', now() + interval '10 minutes');
end $$;

-- A parent approves the code shown in the car, for one of their families.
create or replace function public.pair_approve(p_code text, p_family uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pc public.pairing_codes; did uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not private.is_family_manager(p_family) then
    raise exception 'only a parent or guardian of this family can link a car' using errcode = '42501';
  end if;
  if not coalesce((select pairing_enabled from public.family_settings where family_id = p_family), false) then
    raise exception 'linking cars is turned off for this family' using errcode = '42501', hint = 'pairing_off';
  end if;
  if (select count(*) from public.pairing_failures where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes; try again in an hour' using errcode = '54000', hint = 'too_many_attempts';
  end if;
  select * into pc from public.pairing_codes where code = upper(trim(p_code)) and expires_at > now() and device_id is null for update;
  if not found then
    insert into public.pairing_failures (user_id) values (auth.uid());
    return null;   -- not an error, so the failure above is kept
  end if;
  insert into public.paired_devices (family_id, label, approved_by) values (p_family, pc.label, auth.uid()) returning id into did;
  insert into public.paired_device_secrets (device_id, token_hash) values (did, pc.token_hash);
  update public.pairing_codes set device_id = did where code = pc.code;
  return did;
end $$;

-- The car asks whether its code was approved.
create or replace function public.pair_status(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pc public.pairing_codes; d public.paired_devices;
begin
  d := private.device_for_token(p_token);
  if d.id is not null then
    update public.paired_devices set last_seen_at = now() where id = d.id;
    return jsonb_build_object('status', 'linked', 'device_id', d.id, 'family_id', d.family_id,
      'family_name', (select name from public.families where id = d.family_id));
  end if;
  select * into pc from public.pairing_codes where token_hash = private.hash_token(p_token);
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  if pc.device_id is not null then return jsonb_build_object('status', 'unlinked'); end if;
  if pc.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  return jsonb_build_object('status', 'waiting', 'expires_at', pc.expires_at);
end $$;

-- A parent unlinks a car; or the car unlinks itself with its secret.
create or replace function public.pair_unlink(p_device uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare fam uuid;
begin
  select family_id into fam from public.paired_devices where id = p_device;
  if fam is null or not private.is_family_manager(fam) then
    raise exception 'only a parent or guardian of this family can unlink a car' using errcode = '42501';
  end if;
  update public.paired_devices set revoked_at = now() where id = p_device and revoked_at is null;
  delete from public.paired_device_secrets where device_id = p_device;
end $$;

create or replace function public.device_unlink(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.paired_devices;
begin
  d := private.device_for_token(p_token);
  if d.id is null then raise exception 'not a linked device' using errcode = '42501'; end if;
  update public.paired_devices set revoked_at = now() where id = d.id;
  delete from public.paired_device_secrets where device_id = d.id;
end $$;

-- Everything a paired car does goes through here, with its secret, to the same functions a parent uses.
create or replace function public.device_call(p_token text, p_op text, p_args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.paired_devices; a jsonb := coalesce(p_args, '{}'::jsonb);
begin
  d := private.device_for_token(p_token);
  if d.id is null then raise exception 'not a linked device' using errcode = '42501', hint = 'not_linked'; end if;
  perform set_config('groo.device_token', p_token, true);
  update public.paired_devices set last_seen_at = now() where id = d.id;
  if p_op = 'sync_pull' then return public.sync_pull(d.family_id);
  elsif p_op = 'sync_push' then return public.sync_push((a ->> 'p_profile')::uuid, a ->> 'p_name', a -> 'p_value', (a ->> 'p_base_version')::integer);
  elsif p_op = 'create_player_profile' then return jsonb_build_object('id', public.create_player_profile(d.family_id, a ->> 'p_kind', a ->> 'p_avatar'));
  elsif p_op = 'discover_collectible' then return public.discover_collectible((a ->> 'p_profile')::uuid, a ->> 'p_collectible', a ->> 'p_key');
  elsif p_op = 'claim_reward' then return public.claim_reward((a ->> 'p_profile')::uuid, a ->> 'p_reward', a ->> 'p_ref', a ->> 'p_key');
  elsif p_op = 'purchase_item' then return public.purchase_item((a ->> 'p_profile')::uuid, a ->> 'p_item_type', a ->> 'p_item_id', a ->> 'p_key');
  elsif p_op = 'import_guest_progress' then return public.import_guest_progress((a ->> 'p_profile')::uuid, a -> 'p_payload', a ->> 'p_key');
  end if;
  raise exception 'unknown operation %', p_op using errcode = '22023';
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Export and support views without names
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
        'settings', (select to_jsonb(s) from public.family_settings s where s.family_id = f.id),
        'consents', coalesce((select jsonb_agg(to_jsonb(c)) from public.consent_records c where c.family_id = f.id), '[]'::jsonb),
        'devices', coalesce((select jsonb_agg(to_jsonb(d)) from public.paired_devices d where d.family_id = f.id), '[]'::jsonb),
        'players', coalesce((
          select jsonb_agg(jsonb_build_object(
            'profile', to_jsonb(pp),
            'preferences', (select preferences from public.player_preferences x where x.profile_id = pp.id),
            'wallet', (select balance from public.player_wallets w where w.profile_id = pp.id and w.currency_id = 'gems'),
            'transactions', coalesce((select jsonb_agg(to_jsonb(t) - 'actor_id' order by t.seq) from public.wallet_transactions t where t.profile_id = pp.id), '[]'::jsonb),
            'collectibles', coalesce((select jsonb_agg(to_jsonb(pc)) from public.player_collectibles pc where pc.profile_id = pp.id), '[]'::jsonb),
            'vehicles', coalesce((select jsonb_agg(to_jsonb(pv)) from public.player_vehicles pv where pv.profile_id = pp.id), '[]'::jsonb),
            'accessories', coalesce((select jsonb_agg(to_jsonb(pa)) from public.player_accessories pa where pa.profile_id = pp.id), '[]'::jsonb),
            'progress', coalesce((select jsonb_agg(to_jsonb(g)) from public.profile_progress g where g.profile_id = pp.id), '[]'::jsonb)))
          from public.player_profiles pp where pp.family_id = f.id), '[]'::jsonb)))
      from public.family_memberships m join public.families f on f.id = m.family_id where m.user_id = auth.uid()), '[]'::jsonb));
$$;

create or replace function public.admin_family_summary(p_family uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.require_permission('families.read');
  if coalesce(length(trim(p_reason)), 0) < 10 then raise exception 'a reason of at least 10 characters is required' using errcode = '22023'; end if;
  select jsonb_build_object(
    'family_id', f.id, 'created_at', f.created_at,
    'adults', (select count(*) from public.family_memberships m where m.family_id = f.id),
    'devices', (select count(*) from public.paired_devices d where d.family_id = f.id and d.revoked_at is null),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('purpose', c.purpose, 'granted_at', c.granted_at, 'revoked_at', c.revoked_at, 'method', c.method))
                          from public.consent_records c where c.family_id = f.id), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'kind', p.kind,
        'balance', private.balance(p.id),
        'collectibles', (select count(*) from public.player_collectibles pc where pc.profile_id = p.id),
        'vehicles', (select count(*) from public.player_vehicles pv where pv.profile_id = p.id)))
      from public.player_profiles p where p.family_id = f.id), '[]'::jsonb))
  into result from public.families f where f.id = p_family;
  if result is null then raise exception 'no such family' using errcode = 'P0002'; end if;
  perform private.audit('support.family_viewed', 'family', p_family::text, jsonb_build_object('reason', p_reason));
  return result;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------------------------------------------

revoke all on function public.sync_push(uuid, text, jsonb, integer), public.sync_pull(uuid), public.create_player_profile(uuid, text, text),
  public.set_family_settings(uuid, boolean, boolean, boolean), public.pair_start(text), public.pair_approve(text, uuid),
  public.pair_status(text), public.pair_unlink(uuid), public.device_unlink(text), public.device_call(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.sync_push(uuid, text, jsonb, integer), public.sync_pull(uuid), public.create_player_profile(uuid, text, text),
  public.set_family_settings(uuid, boolean, boolean, boolean), public.pair_approve(text, uuid), public.pair_unlink(uuid) to authenticated;
-- The car is not signed in: it uses the publishable key, and its secret is what proves it was linked.
grant execute on function public.pair_start(text), public.pair_status(text), public.device_unlink(text), public.device_call(text, text, jsonb)
  to anon, authenticated;
-- The new private helpers run only inside the functions above (which run as their owner), never directly.
revoke all on function private.hash_token(text), private.device_for_token(text), private.can_act_for_family(uuid), private.setup_family()
  from public, anon, authenticated;

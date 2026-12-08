-- A family's Tesla, linked by a parent (docs/TESLA.md). Behind the teslaLink flag; the server needs GROO_TESLA=on.
--
-- What is kept: one sealed blob per family. The server (api/tesla/*) seals Tesla's tokens and the vehicle's id with
-- AES-GCM, under a key derived from TESLA_CLIENT_SECRET that only the server has, bound to the family's id. The
-- database never sees a token in the clear, and a blob is useless anywhere else. Also kept: who linked it and when.
-- What is never kept: the car's location, speed, gear, route or destination. The server reads them live for the
-- game and forgets them (RULES.md: no precise location history).
--
-- Who may use it: a parent or guardian of the family (link, unlink, status) and a car the family linked to Groo
-- (device_call 'tesla_get' / 'tesla_save' / 'tesla_spend', so the server can read the car and save rotated tokens).
-- The tables are in the private schema: no role can reach them through the API, only through these functions.
-- Requests to Tesla are paid: tesla_spend counts them per day against the config key tesla.daily_requests.

create table private.tesla_links (
  family_id   uuid primary key references public.families(id) on delete cascade,
  sealed      text not null check (length(sealed) between 40 and 8000),
  linked_by   uuid references auth.users(id) on delete set null,
  linked_at   timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table private.tesla_usage (
  day       date primary key default current_date,
  requests  integer not null default 0 check (requests >= 0)
);

insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('tesla.daily_requests', 'integer', '300', 0, 5000, 'Most paid requests to Tesla per UTC day, all families together (docs/TESLA.md). 300 a day is at most about $18 a month.', false, false)
on conflict (key) do nothing;

-- The caller may act for this family's Tesla: a parent or guardian, or a car the family linked (inside device_call).
create or replace function private.can_use_tesla(p_family uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare d public.paired_devices;
begin
  if p_family is null then return false; end if;
  if auth.uid() is not null and private.is_family_manager(p_family) then return true; end if;
  d := private.device_for_token(nullif(current_setting('groo.device_token', true), ''));
  return d.id is not null and d.family_id = p_family;
end $$;
revoke all on function private.can_use_tesla(uuid) from public, anon, authenticated;

create or replace function public.tesla_link_save(p_family uuid, p_sealed text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_use_tesla(p_family) then
    raise exception 'only a parent or guardian of this family can link a Tesla' using errcode = '42501';
  end if;
  insert into private.tesla_links (family_id, sealed, linked_by) values (p_family, p_sealed, auth.uid())
  on conflict (family_id) do update set sealed = excluded.sealed, updated_at = now(),
    linked_by = coalesce(excluded.linked_by, private.tesla_links.linked_by);
end $$;

-- The sealed blob, for the server only: it alone can open it.
create or replace function public.tesla_link_get(p_family uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_use_tesla(p_family) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select sealed from private.tesla_links where family_id = p_family);
end $$;

-- For the account page: is a Tesla linked, and since when. Never the blob.
create or replace function public.tesla_link_status(p_family uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_family_manager(p_family) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_build_object('linked', true, 'linked_at', linked_at, 'updated_at', updated_at)
                   from private.tesla_links where family_id = p_family), jsonb_build_object('linked', false));
end $$;

-- A parent unlinks the Tesla: the tokens are gone at once. (Revoking Groo in the Tesla app also stops them.)
create or replace function public.tesla_unlink(p_family uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_family_manager(p_family) then
    raise exception 'only a parent or guardian of this family can unlink the Tesla' using errcode = '42501';
  end if;
  delete from private.tesla_links where family_id = p_family;
end $$;

-- Count p_n paid requests against today's budget. False, and nothing counted, when it would go over.
create or replace function public.tesla_spend(p_family uuid, p_n integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare cap integer := private.config_int('tesla.daily_requests', 0);
        ok boolean;
begin
  if not private.can_use_tesla(p_family) or not exists (select 1 from private.tesla_links where family_id = p_family) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_n is null or p_n < 1 or p_n > 5 then raise exception 'bad count' using errcode = '22023'; end if;
  insert into private.tesla_usage (day, requests) values (current_date, 0) on conflict (day) do nothing;
  update private.tesla_usage set requests = requests + p_n where day = current_date and requests + p_n <= cap
  returning true into ok;
  return coalesce(ok, false);
end $$;

-- What the Studio shows: today's count and the cap. Nothing about any family.
create or replace function public.tesla_usage_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('system.read') then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('requests', coalesce((select requests from private.tesla_usage where day = current_date), 0),
    'cap', private.config_int('tesla.daily_requests', 0),
    'families_linked', (select count(*) from private.tesla_links));
end $$;

revoke all on function public.tesla_link_save(uuid, text), public.tesla_link_get(uuid), public.tesla_link_status(uuid),
  public.tesla_unlink(uuid), public.tesla_spend(uuid, integer), public.tesla_usage_today() from public, anon;
grant execute on function public.tesla_link_save(uuid, text), public.tesla_link_get(uuid), public.tesla_link_status(uuid),
  public.tesla_unlink(uuid), public.tesla_spend(uuid, integer), public.tesla_usage_today() to authenticated;

-- A linked car reaches the same functions with its secret.
create or replace function public.device_call(p_token text, p_op text, p_args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.paired_devices; a jsonb := coalesce(p_args, '{}'::jsonb);
begin
  d := private.device_for_token(p_token);
  if d.id is null then raise exception 'not a linked device' using errcode = '42501', hint = 'not_linked'; end if;
  perform set_config('groo.device_token', p_token, true);
  update public.paired_devices set last_seen_at = now() where id = d.id;
  if p_op = 'whoami' then return jsonb_build_object('family', d.family_id, 'device', d.id);
  elsif p_op = 'sync_pull' then return public.sync_pull(d.family_id);
  elsif p_op = 'sync_push' then return public.sync_push((a ->> 'p_profile')::uuid, a ->> 'p_name', a -> 'p_value', (a ->> 'p_base_version')::integer);
  elsif p_op = 'create_player_profile' then return jsonb_build_object('id', public.create_player_profile(d.family_id, a ->> 'p_kind', a ->> 'p_avatar'));
  elsif p_op = 'discover_collectible' then return public.discover_collectible((a ->> 'p_profile')::uuid, a ->> 'p_collectible', a ->> 'p_key');
  elsif p_op = 'claim_reward' then return public.claim_reward((a ->> 'p_profile')::uuid, a ->> 'p_reward', a ->> 'p_ref', a ->> 'p_key');
  elsif p_op = 'purchase_item' then return public.purchase_item((a ->> 'p_profile')::uuid, a ->> 'p_item_type', a ->> 'p_item_id', a ->> 'p_key');
  elsif p_op = 'import_guest_progress' then return public.import_guest_progress((a ->> 'p_profile')::uuid, a -> 'p_payload', a ->> 'p_key');
  elsif p_op = 'tesla_get' then return to_jsonb(public.tesla_link_get(d.family_id));
  elsif p_op = 'tesla_save' then perform public.tesla_link_save(d.family_id, a ->> 'p_sealed'); return 'null'::jsonb;
  elsif p_op = 'tesla_spend' then return to_jsonb(public.tesla_spend(d.family_id, coalesce((a ->> 'p_n')::integer, 1)));
  end if;
  raise exception 'unknown operation %', p_op using errcode = '22023';
end $$;

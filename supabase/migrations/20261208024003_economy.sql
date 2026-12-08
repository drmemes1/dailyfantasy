-- Player progression and the gem economy.
--
-- * The ledger (wallet_transactions) is append-only. A wallet's balance is a cache of the ledger, kept in the same
--   transaction, and the reconciliation function checks the two agree.
-- * The browser cannot write any table here. Every change goes through a function below that checks the caller
--   belongs to the profile's family, looks up the amount itself, and runs in one transaction.
-- * Every operation carries an idempotency key (the game's rewardKey, or a fresh id for a purchase). Replaying a key
--   returns the first result and changes nothing.
-- * Collectibles (permanent) and gems (spendable) are separate. A purchase never takes a collectible.
-- * Amounts never depend on speed or distance. A daily cap limits what a client can earn, whatever it claims.

create table public.currency_types (
  id         text primary key check (id ~ '^[a-z][a-z0-9_]{1,31}$'),
  name       text not null,
  spendable  boolean not null default true
);
alter table public.currency_types enable row level security;

-- What the client may claim, and how much it is worth. Collectible discoveries use the collectible's own
-- duplicate_reward; this table covers first discoveries and other reward kinds.
create table public.reward_definitions (
  id                text primary key check (id ~ '^[a-z][a-z0-9_]{1,63}$'),
  description       text not null default '',
  amount            integer not null check (amount between 0 and 1000),
  currency_id       text not null default 'gems' references public.currency_types(id),
  client_claimable  boolean not null default false,   -- may a signed-in family claim it directly
  status            public.content_status not null default 'draft',
  content_version   integer not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        uuid,
  published_at      timestamptz,
  archived_at       timestamptz
);
alter table public.reward_definitions enable row level security;
create trigger reward_definitions_guard before insert or update on public.reward_definitions for each row execute function private.catalog_guard();
create trigger reward_definitions_revision after insert or update on public.reward_definitions for each row execute function private.catalog_revision();
create trigger reward_definitions_no_delete before delete on public.reward_definitions for each row execute function private.catalog_no_delete();

create table public.player_wallets (
  profile_id   uuid not null references public.player_profiles(id) on delete cascade,
  currency_id  text not null references public.currency_types(id),
  balance      integer not null default 0 check (balance >= 0),
  updated_at   timestamptz not null default now(),
  primary key (profile_id, currency_id)
);
alter table public.player_wallets enable row level security;

create table public.wallet_transactions (
  id               uuid primary key default gen_random_uuid(),
  seq              bigint generated always as identity unique,   -- ledger order
  profile_id       uuid not null references public.player_profiles(id) on delete cascade,
  currency_id      text not null references public.currency_types(id),
  amount           integer not null check (amount <> 0),
  balance_after    integer not null check (balance_after >= 0),
  kind             text not null check (kind in ('discovery', 'duplicate', 'reward', 'mission', 'expedition', 'purchase', 'admin_adjustment', 'guest_import')),
  ref_type         text not null default '',
  ref_id           text not null default '',
  idempotency_key  text not null check (length(idempotency_key) between 8 and 200),
  reason           text not null default '',
  actor_id         uuid,
  created_at       timestamptz not null default now(),
  unique (profile_id, idempotency_key)
);
alter table public.wallet_transactions enable row level security;
create index wallet_transactions_profile_time on public.wallet_transactions (profile_id, created_at desc);
create trigger wallet_transactions_append_only before update or delete on public.wallet_transactions
  for each row execute function private.forbid_mutation();

-- One row per processed operation: replaying the key returns the stored result.
create table public.processed_operations (
  profile_id       uuid not null references public.player_profiles(id) on delete cascade,
  idempotency_key  text not null check (length(idempotency_key) between 8 and 200),
  operation        text not null,
  result           jsonb not null,
  created_at       timestamptz not null default now(),
  primary key (profile_id, idempotency_key)
);
alter table public.processed_operations enable row level security;

create table public.player_collectibles (
  profile_id       uuid not null references public.player_profiles(id) on delete cascade,
  collectible_id   text not null references public.collectibles(id) on delete restrict,
  first_found_at   timestamptz not null default now(),
  times_found      integer not null default 1 check (times_found >= 1),
  content_version  integer not null,          -- the catalog version when first found
  primary key (profile_id, collectible_id)
);
alter table public.player_collectibles enable row level security;

create table public.player_vehicles (
  profile_id   uuid not null references public.player_profiles(id) on delete cascade,
  vehicle_id   text not null references public.vehicles(id) on delete restrict,
  source       text not null check (source in ('default', 'purchase', 'reward', 'admin', 'guest_import')),
  acquired_at  timestamptz not null default now(),
  primary key (profile_id, vehicle_id)
);
alter table public.player_vehicles enable row level security;

create table public.player_accessories (
  profile_id    uuid not null references public.player_profiles(id) on delete cascade,
  accessory_id  text not null references public.vehicle_accessories(id) on delete restrict,
  source        text not null check (source in ('purchase', 'reward', 'admin', 'guest_import')),
  acquired_at   timestamptz not null default now(),
  primary key (profile_id, accessory_id)
);
alter table public.player_accessories enable row level security;

-- ---------------------------------------------------------------------------------------------------------------
-- Policies: family members read; nobody writes directly.
-- ---------------------------------------------------------------------------------------------------------------

create policy "currencies are public" on public.currency_types for select to anon, authenticated using (true);
create policy "published rewards are public" on public.reward_definitions for select to anon, authenticated
  using (status = 'published' or private.has_permission('economy.read'));
create policy "economy managers add rewards" on public.reward_definitions for insert to authenticated with check (private.has_permission('economy.manage'));
create policy "economy managers change rewards" on public.reward_definitions for update to authenticated
  using (private.has_permission('economy.manage')) with check (private.has_permission('economy.manage'));

do $$
declare t text;
begin
  foreach t in array array['player_wallets', 'wallet_transactions', 'processed_operations', 'player_collectibles', 'player_vehicles', 'player_accessories'] loop
    execute format('create policy "family members read" on public.%I for select to authenticated using (private.is_family_member(private.profile_family(profile_id)))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------------------------------------------

-- Checks the caller may act for the profile and locks its wallet, so operations on one profile run one at a time.
create or replace function private.begin_profile_operation(p_profile uuid, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare fam uuid;
begin
  if p_key is null or length(p_key) not between 8 and 200 then
    raise exception 'an idempotency key of 8 to 200 characters is required' using errcode = '22023';
  end if;
  fam := private.profile_family(p_profile);
  if fam is null or not private.is_family_member(fam) then
    raise exception 'not a member of this profile''s family' using errcode = '42501';
  end if;
  if exists (select 1 from public.family_memberships m join public.user_profiles u on u.id = m.user_id
             where m.family_id = fam and m.user_id = auth.uid() and u.account_status <> 'active') then
    raise exception 'account suspended' using errcode = '42501';
  end if;
  insert into public.player_wallets (profile_id, currency_id) values (p_profile, 'gems') on conflict do nothing;
  perform 1 from public.player_wallets where profile_id = p_profile and currency_id = 'gems' for update;
end $$;

create or replace function private.replayed(p_profile uuid, p_key text, p_operation text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare op public.processed_operations;
begin
  select * into op from public.processed_operations where profile_id = p_profile and idempotency_key = p_key;
  if not found then return null; end if;
  if op.operation <> p_operation then
    raise exception 'idempotency key already used for %', op.operation using errcode = '23505', hint = 'idempotency_key_reused';
  end if;
  return op.result || '{"replayed": true}'::jsonb;
end $$;

create or replace function private.finish_operation(p_profile uuid, p_key text, p_operation text, p_result jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into public.processed_operations (profile_id, idempotency_key, operation, result) values (p_profile, p_key, p_operation, p_result);
  select p_result || '{"replayed": false}'::jsonb;
$$;

create or replace function private.balance(p_profile uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select balance from public.player_wallets where profile_id = p_profile and currency_id = 'gems'), 0);
$$;

-- Appends to the ledger and updates the cached balance. The wallet row must already be locked.
create or replace function private.apply_tx(p_profile uuid, p_amount integer, p_kind text, p_ref_type text, p_ref_id text,
                                            p_key text, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare new_balance integer;
begin
  if p_amount = 0 then return private.balance(p_profile); end if;
  new_balance := private.balance(p_profile) + p_amount;
  if new_balance < 0 then
    raise exception 'insufficient gems' using errcode = 'P0001', hint = 'insufficient_funds';
  end if;
  insert into public.wallet_transactions (profile_id, currency_id, amount, balance_after, kind, ref_type, ref_id, idempotency_key, reason, actor_id)
  values (p_profile, 'gems', p_amount, new_balance, p_kind, coalesce(p_ref_type, ''), coalesce(p_ref_id, ''), p_key, coalesce(p_reason, ''), auth.uid());
  update public.player_wallets set balance = new_balance, updated_at = now() where profile_id = p_profile and currency_id = 'gems';
  return new_balance;
end $$;

-- Gems earned today (UTC) from gameplay, for the daily cap.
create or replace function private.earned_today(p_profile uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0)::integer from public.wallet_transactions
  where profile_id = p_profile and amount > 0 and kind in ('discovery', 'duplicate', 'reward', 'mission', 'expedition')
    and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
$$;

create or replace function private.capped(p_profile uuid, p_amount integer) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(p_amount, private.config_int('economy.daily_earn_cap', 300) - private.earned_today(p_profile)));
$$;

-- New profiles own the vehicles marked default_owned.
create or replace function private.grant_default_vehicles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.player_vehicles (profile_id, vehicle_id, source)
  select new.id, v.id, 'default' from public.vehicles v where v.default_owned and v.status = 'published'
  on conflict do nothing;
  return null;
end $$;
create trigger player_profiles_default_vehicles after insert on public.player_profiles
  for each row execute function private.grant_default_vehicles();

-- A profile can only select a vehicle it owns.
create or replace function private.guard_selected_vehicle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.selected_vehicle_id is not null and new.selected_vehicle_id is distinct from (case when tg_op = 'UPDATE' then old.selected_vehicle_id end)
     and not exists (select 1 from public.player_vehicles where profile_id = new.id and vehicle_id = new.selected_vehicle_id) then
    raise exception 'vehicle % is not owned by this profile', new.selected_vehicle_id using errcode = '42501', hint = 'not_owned';
  end if;
  return new;
end $$;
create trigger player_profiles_selected_vehicle before update on public.player_profiles
  for each row execute function private.guard_selected_vehicle();
-- On insert the default vehicles don't exist yet, so a new profile starts with no selection; the client sets it next.
create or replace function private.clear_selection_on_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.selected_vehicle_id := null;
  return new;
end $$;
create trigger player_profiles_clear_selection before insert on public.player_profiles
  for each row execute function private.clear_selection_on_insert();

-- ---------------------------------------------------------------------------------------------------------------
-- Player functions
-- ---------------------------------------------------------------------------------------------------------------

-- A collectible was discovered. First time: it joins the collection, plus the 'first_discovery' reward. Again:
-- the collectible's duplicate reward. Both within the daily cap. Unpublished collectibles are refused.
create or replace function public.discover_collectible(p_profile uuid, p_collectible text, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  prior jsonb; c public.collectibles; is_new boolean; want integer; got integer; bal integer;
begin
  perform private.begin_profile_operation(p_profile, p_key);
  prior := private.replayed(p_profile, p_key, 'discover_collectible');
  if prior is not null then return prior; end if;
  select * into c from public.collectibles where id = p_collectible and status = 'published';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  insert into public.player_collectibles (profile_id, collectible_id, content_version)
  values (p_profile, c.id, c.content_version) on conflict do nothing;
  is_new := found;
  if not is_new then
    update public.player_collectibles set times_found = times_found + 1 where profile_id = p_profile and collectible_id = c.id;
    want := c.duplicate_reward;
  else
    want := coalesce((select amount from public.reward_definitions where id = 'first_discovery' and status = 'published'), 0);
  end if;
  got := private.capped(p_profile, want);
  bal := private.apply_tx(p_profile, got, case when is_new then 'discovery' else 'duplicate' end, 'collectible', c.id, p_key, '');
  return private.finish_operation(p_profile, p_key, 'discover_collectible', jsonb_build_object(
    'ok', true, 'new', is_new, 'collectible_id', c.id, 'gems_awarded', got, 'capped', got < want, 'balance', bal));
end $$;

-- A reward the client may claim (for example a kindness mission). Amount from reward_definitions, within the cap.
create or replace function public.claim_reward(p_profile uuid, p_reward text, p_ref text, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior jsonb; r public.reward_definitions; got integer; bal integer;
begin
  perform private.begin_profile_operation(p_profile, p_key);
  prior := private.replayed(p_profile, p_key, 'claim_reward');
  if prior is not null then return prior; end if;
  select * into r from public.reward_definitions where id = p_reward and status = 'published' and client_claimable;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_claimable'); end if;
  got := private.capped(p_profile, r.amount);
  bal := private.apply_tx(p_profile, got, 'reward', 'reward', r.id, p_key, coalesce(left(p_ref, 120), ''));
  return private.finish_operation(p_profile, p_key, 'claim_reward', jsonb_build_object(
    'ok', true, 'reward_id', r.id, 'gems_awarded', got, 'capped', got < r.amount, 'balance', bal));
end $$;

-- Buys a published vehicle or accessory at the catalog price. Owned already: nothing is charged.
-- Not enough gems: refused, and not stored, so the same key can be tried again later.
create or replace function public.purchase_item(p_profile uuid, p_item_type text, p_item_id text, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior jsonb; price integer; bal integer;
begin
  perform private.begin_profile_operation(p_profile, p_key);
  prior := private.replayed(p_profile, p_key, 'purchase_item');
  if prior is not null then return prior; end if;
  if p_item_type = 'vehicle' then
    select price_gems into price from public.vehicles where id = p_item_id and status = 'published';
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    if exists (select 1 from public.player_vehicles where profile_id = p_profile and vehicle_id = p_item_id) then
      return jsonb_build_object('ok', false, 'error', 'already_owned', 'balance', private.balance(p_profile));
    end if;
  elsif p_item_type = 'accessory' then
    select price_gems into price from public.vehicle_accessories where id = p_item_id and status = 'published';
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    if exists (select 1 from public.player_accessories where profile_id = p_profile and accessory_id = p_item_id) then
      return jsonb_build_object('ok', false, 'error', 'already_owned', 'balance', private.balance(p_profile));
    end if;
  else
    return jsonb_build_object('ok', false, 'error', 'unknown_item_type');
  end if;
  if private.balance(p_profile) < price then
    return jsonb_build_object('ok', false, 'error', 'insufficient_funds', 'price', price, 'balance', private.balance(p_profile));
  end if;
  bal := private.apply_tx(p_profile, -price, 'purchase', p_item_type, p_item_id, p_key, '');
  if p_item_type = 'vehicle' then
    insert into public.player_vehicles (profile_id, vehicle_id, source) values (p_profile, p_item_id, 'purchase');
  else
    insert into public.player_accessories (profile_id, accessory_id, source) values (p_profile, p_item_id, 'purchase');
  end if;
  return private.finish_operation(p_profile, p_key, 'purchase_item', jsonb_build_object(
    'ok', true, 'item_type', p_item_type, 'item_id', p_item_id, 'price', price, 'balance', bal));
end $$;

-- Moves a guest's progress into a signed-in profile once. Collectibles that are published join the collection
-- without gems; gems are trusted only up to economy.guest_import_cap; only free vehicles are imported (paid ones
-- arrive through their own purchase operations in the outbox).
create or replace function public.import_guest_progress(p_profile uuid, p_payload jsonb, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior jsonb; n_col integer; n_veh integer; gems integer; bal integer;
begin
  perform private.begin_profile_operation(p_profile, p_key);
  prior := private.replayed(p_profile, p_key, 'import_guest_progress');
  if prior is not null then return prior; end if;
  if exists (select 1 from public.processed_operations where profile_id = p_profile and operation = 'import_guest_progress') then
    return jsonb_build_object('ok', false, 'error', 'already_imported');
  end if;
  if jsonb_typeof(coalesce(p_payload -> 'collectibles', '[]')) <> 'array' or jsonb_array_length(coalesce(p_payload -> 'collectibles', '[]')) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;
  with ins as (
    insert into public.player_collectibles (profile_id, collectible_id, content_version)
    select p_profile, c.id, c.content_version from public.collectibles c
    where c.status = 'published' and c.id in (select jsonb_array_elements_text(coalesce(p_payload -> 'collectibles', '[]')))
    on conflict do nothing returning 1)
  select count(*) into n_col from ins;
  with ins as (
    insert into public.player_vehicles (profile_id, vehicle_id, source)
    select p_profile, v.id, 'guest_import' from public.vehicles v
    where v.status = 'published' and v.price_gems = 0 and v.id in (select jsonb_array_elements_text(coalesce(p_payload -> 'vehicles', '[]')))
    on conflict do nothing returning 1)
  select count(*) into n_veh from ins;
  gems := greatest(0, least(coalesce((p_payload ->> 'gems')::integer, 0), private.config_int('economy.guest_import_cap', 100)));
  bal := private.apply_tx(p_profile, gems, 'guest_import', 'guest', '', p_key, 'guest progress');
  return private.finish_operation(p_profile, p_key, 'import_guest_progress', jsonb_build_object(
    'ok', true, 'collectibles_imported', n_col, 'vehicles_imported', n_veh, 'gems_imported', gems, 'balance', bal));
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('ok', false, 'error', 'invalid_payload');
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Staff functions
-- ---------------------------------------------------------------------------------------------------------------

create or replace function public.admin_adjust_wallet(p_profile uuid, p_amount integer, p_reason text, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prior jsonb; bal integer;
begin
  perform private.require_permission('economy.adjust');
  if p_amount = 0 or abs(p_amount) > 10000 then raise exception 'amount must be between -10000 and 10000 and not 0' using errcode = '22023'; end if;
  if coalesce(length(trim(p_reason)), 0) < 10 then raise exception 'a reason of at least 10 characters is required' using errcode = '22023'; end if;
  if p_key is null or length(p_key) not between 8 and 200 then raise exception 'an idempotency key is required' using errcode = '22023'; end if;
  if not exists (select 1 from public.player_profiles where id = p_profile) then raise exception 'no such profile' using errcode = 'P0002'; end if;
  insert into public.player_wallets (profile_id, currency_id) values (p_profile, 'gems') on conflict do nothing;
  perform 1 from public.player_wallets where profile_id = p_profile and currency_id = 'gems' for update;
  prior := private.replayed(p_profile, p_key, 'admin_adjust_wallet');
  if prior is not null then return prior; end if;
  if private.balance(p_profile) + p_amount < 0 then
    return jsonb_build_object('ok', false, 'error', 'insufficient_funds', 'balance', private.balance(p_profile));
  end if;
  bal := private.apply_tx(p_profile, p_amount, 'admin_adjustment', 'admin', '', p_key, p_reason);
  perform private.audit('economy.wallet_adjusted', 'player_profile', p_profile::text,
    jsonb_build_object('amount', p_amount, 'reason', p_reason, 'balance', bal));
  return private.finish_operation(p_profile, p_key, 'admin_adjust_wallet', jsonb_build_object('ok', true, 'amount', p_amount, 'balance', bal));
end $$;

-- Wallets whose cached balance differs from the ledger, or whose last balance_after differs from the sum.
create or replace function public.admin_reconcile_wallets()
returns table (profile_id uuid, cached_balance integer, ledger_sum integer, last_balance_after integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('economy.read');
  return query
  select w.profile_id, w.balance, coalesce(s.total, 0)::integer, coalesce(l.balance_after, 0)
  from public.player_wallets w
  left join lateral (select sum(t.amount) as total from public.wallet_transactions t where t.profile_id = w.profile_id and t.currency_id = w.currency_id) s on true
  left join lateral (select t.balance_after from public.wallet_transactions t where t.profile_id = w.profile_id and t.currency_id = w.currency_id
                     order by t.seq desc limit 1) l on true
  where w.balance <> coalesce(s.total, 0) or w.balance <> coalesce(l.balance_after, 0);
end $$;

revoke all on function public.discover_collectible(uuid, text, text), public.claim_reward(uuid, text, text, text),
  public.purchase_item(uuid, text, text, text), public.import_guest_progress(uuid, jsonb, text),
  public.admin_adjust_wallet(uuid, integer, text, text), public.admin_reconcile_wallets() from public, anon, authenticated;
grant execute on function public.discover_collectible(uuid, text, text), public.claim_reward(uuid, text, text, text),
  public.purchase_item(uuid, text, text, text), public.import_guest_progress(uuid, jsonb, text),
  public.admin_adjust_wallet(uuid, integer, text, text), public.admin_reconcile_wallets() to authenticated;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

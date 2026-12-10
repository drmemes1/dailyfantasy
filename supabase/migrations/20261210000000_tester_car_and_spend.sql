-- "Hey Groo" for the owner's car (owner's decision, December 2026): a tester-only pass that lets one car call
-- Juniper's AI and cloud voice without anyone signing in, and a monthly spending ledger so paid calls stop at a cap.
--
-- - The owner (an admin with every permission) issues the pass from tester.html while signed in. Only a hash of it is
--   kept here; the car keeps the pass itself, on that device only. Issuing a new one revokes the old one.
-- - The server (api/ai, api/tts) checks the pass and the month's spending before every paid call, and adds what the
--   call cost afterwards. The ledger holds amounts and counts per month and service: never what was asked or said.

create table public.tester_cars (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  revoked_at timestamptz
);
alter table public.tester_cars enable row level security;
create index tester_cars_owner on public.tester_cars (owner_id);

create table public.paid_spend (
  month date not null,
  service text not null check (service in ('ai', 'tts', 'stt', 'art')),
  micro_usd bigint not null default 0 check (micro_usd >= 0),
  calls integer not null default 0 check (calls >= 0),
  primary key (month, service)
);
alter table public.paid_spend enable row level security;
revoke all on public.tester_cars, public.paid_spend from public, anon, authenticated;
grant select on public.paid_spend to authenticated;
create policy paid_spend_read on public.paid_spend for select to authenticated using (private.has_permission('config.manage'));

create or replace function private.tester_car(p_token text) returns public.tester_cars
language sql stable security definer set search_path = '' as $$
  select c.* from public.tester_cars c
  where c.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and c.revoked_at is null and c.expires_at > now()
$$;

-- The owner, signed in on tester.html: a new pass for this car. Returned once; only its hash is kept.
create or replace function public.tester_car_issue() returns text
language plpgsql security definer set search_path = '' as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.has_permission('*') then raise exception 'only the owner can issue a tester pass' using errcode = '42501'; end if;
  update public.tester_cars set revoked_at = now() where owner_id = auth.uid() and revoked_at is null;
  insert into public.tester_cars (token_hash, owner_id) values (sha256(convert_to(t, 'UTF8')), auth.uid());
  perform private.audit('tester_car.issue', 'user', auth.uid()::text, '{}'::jsonb);
  return t;
end $$;

create or replace function public.tester_car_revoke() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('*') then raise exception 'only the owner can revoke a tester pass' using errcode = '42501'; end if;
  update public.tester_cars set revoked_at = now() where owner_id = auth.uid() and revoked_at is null;
  perform private.audit('tester_car.revoke', 'user', auth.uid()::text, '{}'::jsonb);
end $$;

-- The server, before a paid call: is this pass good, and is this month's spending (all services) under the cap?
create or replace function public.tester_car_budget(p_token text, p_cap_micro bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.tester_cars; s bigint;
begin
  c := private.tester_car(p_token);
  if c.id is null then return jsonb_build_object('ok', false, 'why', 'not a tester car'); end if;
  select coalesce(sum(micro_usd), 0) into s from public.paid_spend where month = date_trunc('month', now())::date;
  return jsonb_build_object('ok', s < p_cap_micro, 'car', c.id, 'spent_micro', s, 'why', case when s < p_cap_micro then null else 'monthly cap reached' end);
end $$;

-- The server, after a paid call: what it cost, in millionths of a dollar. Only a tester car's pass can add to it.
create or replace function public.tester_car_spend(p_token text, p_service text, p_micro bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.tester_cars; m date := date_trunc('month', now())::date;
begin
  c := private.tester_car(p_token);
  if c.id is null then raise exception 'not a tester car' using errcode = '42501'; end if;
  if p_micro is null or p_micro < 0 or p_micro > 1000000 then raise exception 'cost out of range' using errcode = '22023'; end if;
  insert into public.paid_spend (month, service, micro_usd, calls) values (m, p_service, p_micro, 1)
  on conflict (month, service) do update set micro_usd = public.paid_spend.micro_usd + excluded.micro_usd, calls = public.paid_spend.calls + 1;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function private.tester_car(text) from public, anon, authenticated;
revoke all on function public.tester_car_issue(), public.tester_car_revoke(), public.tester_car_budget(text, bigint),
  public.tester_car_spend(text, text, bigint) from public, anon, authenticated;
grant execute on function public.tester_car_issue(), public.tester_car_revoke() to authenticated;
grant execute on function public.tester_car_budget(text, bigint), public.tester_car_spend(text, text, bigint) to anon, authenticated;

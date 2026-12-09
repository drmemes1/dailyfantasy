-- One-tap Tesla link from the car itself (docs/TESLA.md, "Connecting from the car"). No family and no parent account:
-- the link belongs to one car, which holds a random secret (kept on that device only). Only its hash is stored here,
-- next to the sealed Tesla tokens that nothing but our server can open. Behind the teslaLink flag and GROO_TESLA.
--
-- Anyone may call these (the car is signed out), so every call needs the car's secret, and new links are capped per
-- hour for everyone together, so nobody can fill the table. A link nobody has used for 90 days is forgotten.

create table private.tesla_car_links (
  token_hash  bytea primary key,
  sealed      text not null check (length(sealed) between 40 and 8000),
  linked_at   timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  used_at     timestamptz not null default now()
);
create index tesla_car_links_linked_at on private.tesla_car_links (linked_at);

insert into public.game_config_keys (key, value_type, default_value, min_value, max_value, description, is_public, is_locked) values
  ('tesla.car_links_per_hour', 'integer', '20', 0, 1000, 'Most new one-tap Tesla links from cars per hour, everyone together (docs/TESLA.md).', false, false)
on conflict (key) do nothing;

create or replace function private.tesla_car_row(p_token text) returns private.tesla_car_links
language sql stable security definer set search_path = '' as $$
  select l.* from private.tesla_car_links l
  where length(coalesce(p_token, '')) between 40 and 200 and l.token_hash = private.hash_token(p_token)
    and l.used_at > now() - interval '90 days';
$$;
revoke all on function private.tesla_car_row(text) from public, anon, authenticated;

-- Our server calls this once, right after Tesla sends the grown-up back.
create or replace function public.tesla_car_create(p_token text, p_sealed text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_token, '')) not between 40 and 200 then raise exception 'bad token' using errcode = '22023'; end if;
  if (select count(*) from private.tesla_car_links where linked_at > now() - interval '1 hour')
     >= private.config_int('tesla.car_links_per_hour', 0) then
    raise exception 'too many new links, try again later' using errcode = '42501', hint = 'too_many';
  end if;
  delete from private.tesla_car_links where used_at < now() - interval '90 days';
  insert into private.tesla_car_links (token_hash, sealed) values (private.hash_token(p_token), p_sealed);
end $$;

create or replace function public.tesla_car_get(p_token text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  return (private.tesla_car_row(p_token)).sealed;
end $$;

-- Saves refreshed tokens (Tesla's refresh tokens rotate). Never creates a link.
create or replace function public.tesla_car_save(p_token text, p_sealed text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.tesla_car_links set sealed = p_sealed, updated_at = now()
  where token_hash = (private.tesla_car_row(p_token)).token_hash;
  if not found then raise exception 'not linked' using errcode = '42501'; end if;
end $$;

create or replace function public.tesla_car_forget(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.tesla_car_links where length(coalesce(p_token, '')) between 40 and 200 and token_hash = private.hash_token(p_token);
end $$;

-- The same daily cap as the family links: one count for everyone.
create or replace function public.tesla_car_spend(p_token text, p_n integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare cap integer := private.config_int('tesla.daily_requests', 0);
        h bytea := (private.tesla_car_row(p_token)).token_hash;
        ok boolean;
begin
  if h is null then raise exception 'not linked' using errcode = '42501'; end if;
  if p_n is null or p_n < 1 or p_n > 5 then raise exception 'bad count' using errcode = '22023'; end if;
  update private.tesla_car_links set used_at = now() where token_hash = h;
  insert into private.tesla_usage (day, requests) values (current_date, 0) on conflict (day) do nothing;
  update private.tesla_usage set requests = requests + p_n where day = current_date and requests + p_n <= cap
  returning true into ok;
  return coalesce(ok, false);
end $$;

create or replace function public.tesla_usage_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_permission('system.read') then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('requests', coalesce((select requests from private.tesla_usage where day = current_date), 0),
    'cap', private.config_int('tesla.daily_requests', 0),
    'families_linked', (select count(*) from private.tesla_links),
    'cars_linked', (select count(*) from private.tesla_car_links where used_at > now() - interval '90 days'));
end $$;

revoke all on function public.tesla_car_create(text, text), public.tesla_car_get(text), public.tesla_car_save(text, text),
  public.tesla_car_forget(text), public.tesla_car_spend(text, integer) from public;
grant execute on function public.tesla_car_create(text, text), public.tesla_car_get(text), public.tesla_car_save(text, text),
  public.tesla_car_forget(text), public.tesla_car_spend(text, integer) to anon, authenticated;

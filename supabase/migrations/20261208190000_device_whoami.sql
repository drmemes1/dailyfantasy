-- device_call 'whoami': a linked car proves who it is, so Juniper's AI server (src/server/guard.ts) can accept the car's
-- own secret ("Device <secret>") instead of a parent's sign-in. Returns only the two ids, never names. The car's
-- secret is checked by device_for_token as for every other operation; an unlinked or revoked car is refused.
-- Unchanged otherwise: create or replace keeps the existing grants (anon may call it, with a valid secret only).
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
  end if;
  raise exception 'unknown operation %', p_op using errcode = '22023';
end $$;

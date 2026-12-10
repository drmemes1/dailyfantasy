-- ElevenLabs credits this month, for when ElevenLabs can't be asked directly (owner, December 2026). The server's
-- voice routes read ElevenLabs' own count first (api/credits); this is the estimate behind it: credits recorded this
-- month (voice_clips) and the month's voice spending (paid_spend, service tts) for live answers. Totals only: nothing
-- about any family.
create or replace function public.voice_month_usage() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'month', to_char(date_trunc('month', now()), 'YYYY-MM'),
    'recorded_credits', coalesce((select sum(credits) from public.voice_clips where created_at >= date_trunc('month', now())), 0),
    'live_micro_usd', coalesce((select sum(micro_usd) from public.paid_spend where service = 'tts' and month = date_trunc('month', now())::date), 0))
$$;
revoke all on function public.voice_month_usage() from public, anon, authenticated;
grant execute on function public.voice_month_usage() to anon, authenticated;

-- Only our server may create a car's own Tesla link (docs/TESLA.md, "Connecting from the car").
-- 20261209020755 let anyone signed out call tesla_car_create, so a stranger could use up the shared hourly cap with
-- junk links and stop real families connecting. The server now calls it with the secret key (service_role,
-- SUPABASE_SERVICE_ROLE_KEY, server only: docs/SECURITY.md). Reading, saving, spending and forgetting still need only
-- the car's own secret.

revoke all on function public.tesla_car_create(text, text) from public, anon, authenticated;
grant execute on function public.tesla_car_create(text, text) to service_role;

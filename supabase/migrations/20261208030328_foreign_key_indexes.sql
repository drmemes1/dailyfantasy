-- Indexes for foreign keys that had none (Supabase performance advisor, lint 0001). Without them, deleting a parent
-- row (an account deletion cascading through families, a retired asset or vehicle) scans the whole child table.
-- tests/db/schema.test.ts fails if a new foreign key arrives without an index.

create index if not exists admin_role_assignments_granted_by_idx on public.admin_role_assignments (granted_by);
create index if not exists admin_role_assignments_role_id_idx on public.admin_role_assignments (role_id);
create index if not exists admin_role_permissions_permission_id_idx on public.admin_role_permissions (permission_id);
create index if not exists asset_library_variant_of_idx on public.asset_library (variant_of);
create index if not exists collectibles_art_asset_id_idx on public.collectibles (art_asset_id);
create index if not exists collectibles_audio_asset_id_idx on public.collectibles (audio_asset_id);
create index if not exists collectibles_expedition_id_idx on public.collectibles (expedition_id);
create index if not exists consent_records_granted_by_idx on public.consent_records (granted_by);
create index if not exists expeditions_art_asset_id_idx on public.expeditions (art_asset_id);
create index if not exists families_created_by_idx on public.families (created_by);
create index if not exists player_accessories_accessory_id_idx on public.player_accessories (accessory_id);
create index if not exists player_collectibles_collectible_id_idx on public.player_collectibles (collectible_id);
create index if not exists player_vehicles_vehicle_id_idx on public.player_vehicles (vehicle_id);
create index if not exists player_wallets_currency_id_idx on public.player_wallets (currency_id);
create index if not exists questions_audio_asset_id_idx on public.questions (audio_asset_id);
create index if not exists questions_collectible_id_idx on public.questions (collectible_id);
create index if not exists questions_expedition_id_idx on public.questions (expedition_id);
create index if not exists reward_definitions_currency_id_idx on public.reward_definitions (currency_id);
create index if not exists vehicle_accessories_asset_id_idx on public.vehicle_accessories (asset_id);
create index if not exists vehicles_expedition_id_idx on public.vehicles (expedition_id);
create index if not exists vehicles_side_asset_id_idx on public.vehicles (side_asset_id);
create index if not exists vehicles_side_mask_asset_id_idx on public.vehicles (side_mask_asset_id);
create index if not exists vehicles_top_asset_id_idx on public.vehicles (top_asset_id);
create index if not exists vehicles_top_mask_asset_id_idx on public.vehicles (top_mask_asset_id);
create index if not exists wallet_transactions_currency_id_idx on public.wallet_transactions (currency_id);

-- F7 (decision D2, option B): a family's shared profile holds the family book and the family wallet, the profile the
-- game calls "family" on the device. Its own migration, because a new enum value can't be used in the transaction
-- that adds it.
alter type public.profile_kind add value if not exists 'shared';

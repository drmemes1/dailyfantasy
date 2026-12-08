# Privacy

What Groo keeps, where, and for how long. This is the engineering record, not the public privacy notice: that notice needs a legal review before any public launch (an owner action).

## Without an account (the default)

Everything stays on the device: progress, settings and the names pack. Nothing is sent anywhere. This doesn't change when accounts exist; an account is optional and only for grown-ups.

## With a parent account

| Data | Why | Where | Kept until |
|---|---|---|---|
| Email address | Sign-in codes | Supabase Auth | The account is deleted |
| Display name (optional) | Shown on the account page | `user_profiles` | The account is deleted |
| Family name, memberships, roles | Sharing a family between adults | `families`, `family_memberships` | The family or account is deleted |
| Player profiles: a random id, adult / child / shared, avatar and ride; no names or age bands (those stay on the device) | Syncing progress between a family's devices | `player_profiles`, `player_preferences` | Deleted by the family, or with the account |
| Progress: cards, question progress, gems counters, chosen ride and avatar, missions, achievements (an allow-list) | The same | `profile_progress` | With the profile |
| Privacy settings: sync on or off, linking cars allowed, children's sync | The family's own choices | `family_settings` | With the family |
| Linked cars: a label, who approved it, when, last seen, unlinked; a hash of the car's secret | Letting a car sync without anyone signing in on it | `paired_devices`, `paired_device_secrets` | With the family; unlinking removes the secret |
| Pairing codes and wrong-code attempts | Linking a car; stopping guessing | `pairing_codes`, `pairing_failures` | A day; attempts with the account |
| Gems ledger, discoveries, owned rides | The same progress, kept honest on the server | Economy tables | With the profile |
| Consent records: purpose, notice version, who, when, revoked | Proof of consent | `consent_records` | With the family |
| Deletion requests | Doing what was asked | `account_deletion_requests` | After processing |

## Not collected

- **Children's names, emails, birth dates.** Never asked for. D2 is decided (option B): children's profiles may sync later, without names, but the database still refuses them until the locked setting `privacy.child_cloud_sync` is changed by a migration after the privacy review and verifiable parental consent, the family turns it on, and a consent record exists.
- **Audio** of any kind (D4).
- **Locations or routes.** There is no table for them.
- Advertising identifiers, contacts, photos (image upload exists only behind its own consent and flag).

## Consent purposes

`child_cloud_sync`, `location_features`, `voice_processing`, `image_upload`, `travel_journal`. Each record names the notice version that was shown. Revoking `child_cloud_sync` deletes that family's child profiles at once.

## Rights

- **Access and portability:** "Download my data" on `/account` calls `export_my_data()` and returns everything held about the caller as JSON.
- **Deletion:** "Delete my account" records a request. A support admin processes it with `admin_process_account_deletion` (audited). That deletes families where the person is the only adult, hands the others to another adult, then deletes the sign-in itself.
- **Correction:** adults edit their own profiles.

## Staff access

- Support sees a family summary only through `admin_family_summary(family, reason)`: counts, roles and dates, never nicknames. Each look is written to the audit log with its reason.
- Analytics are aggregate counts only.

## Processors

Supabase (database, sign-in, storage) and Vercel (hosting). Both need data processing agreements, and the region choice is part of creating the production project. No AI provider receives any player data.

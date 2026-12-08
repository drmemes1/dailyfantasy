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
| Grown-up player profiles: nickname, age bracket, preferences | Syncing an adult's progress between devices | `player_profiles`, `player_preferences` | Deleted by the family, or with the account |
| Gems ledger, discoveries, owned rides | The same progress, kept honest on the server | Economy tables | With the profile |
| Consent records: purpose, notice version, who, when, revoked | Proof of consent | `consent_records` | With the family |
| Deletion requests | Doing what was asked | `account_deletion_requests` | After processing |

## Not collected

- **Children's data.** No child profile can exist in the cloud until the owner decides D2. The database refuses one. When D2 is decided, the decision, the consent wording and a legal review come first, then a migration.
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

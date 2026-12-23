# Staging progress — 2026-12-23 (continued)

Branch: `e2ee-rebuild-audit`

## Changes made

1. Added atomic one-time-prekey claim RPC, then tightened it:
   - Requires an authenticated caller.
   - Requires the caller to be a member of the supplied conversation.
   - Requires the target device to be active and owned by a different member of that same conversation.
   - Uses row locking with `FOR UPDATE SKIP LOCKED` and atomically stamps `claimed_at`.
   - Returns public prekey material only.
   - Revokes execution from `PUBLIC` and `anon`; grants it to `authenticated`.
2. Tightened `bc_messages` updates:
   - Revoked table-wide UPDATE from authenticated users.
   - Granted only `edited_at` and `deleted_at` column updates.
   - Verified with PostgreSQL privilege checks that authenticated users cannot update `ciphertext`, but can update the two timestamp columns.
3. Added a final fail-closed frontend override to staging `index.html`:
   - Forces `window.BC_E2EE_READY = false`.
   - Blocks message send, attachment upload, voice-message upload, message edit and delete through legacy handlers.
   - This is deliberately a safety lock, not a completed messaging implementation.

## Validation performed

- Both database migrations applied successfully.
- An unauthenticated call to the earlier RPC version was rejected with SQLSTATE `28000` (authentication required).
- PostgreSQL privilege checks returned:
  - anon cannot execute the prekey RPC.
  - authenticated can execute the prekey RPC.
  - authenticated cannot update message ciphertext.
  - authenticated can update only edit/delete timestamps among the tested columns.
- Supabase linter still reports three SECURITY DEFINER warnings for authenticated-callable RPCs (`bc_claim_one_time_prekey`, `bc_create_conversation`, `bc_is_member`). These need authenticated abuse tests and security review.
- The APK workflow is manual-only; no build was started from this change.
- Browser/Android end-to-end tests have not yet been run.

## Release status

Not ready for live deployment or APK release. There is still no verified browser/Capacitor-compatible E2EE protocol adapter, no authenticated two-user messaging test, no attachment encryption, and no completed calls/status integration. The fail-closed guard intentionally blocks all legacy plaintext send paths on this staging branch.

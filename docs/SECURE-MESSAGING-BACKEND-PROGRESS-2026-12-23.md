# Secure Messaging Backend Progress — 2026-12-23

Branch: `e2ee-rebuild-audit`  
Supabase project: `prsephsbnjfyruyotvxx`

## Completed in this step

- Added `public.bc_claim_one_time_prekey(uuid)`.
- The RPC requires an authenticated caller, selects one unused prekey for an active target device, locks the candidate row with `FOR UPDATE SKIP LOCKED`, atomically marks it claimed, and returns only the public prekey ID and public key.
- Explicitly revoked execution from `PUBLIC` and `anon`; granted execution to `authenticated`.
- Migration applied successfully: `add_atomic_bilal_connect_prekey_claim`.

## Validation

- An unauthenticated SQL invocation failed with SQLSTATE `28000` and `Authentication required`, as intended.
- Supabase security/performance/health checks completed.
- Three SECURITY DEFINER warnings remain: `bc_claim_one_time_prekey`, `bc_create_conversation`, and `bc_is_member`. These are callable by authenticated users by design for now and require further review and authenticated abuse/authorization tests.
- No authenticated-user integration test, concurrent claim test, or end-to-end crypto test has been performed.

## Still incomplete

- This RPC is only a public one-time-prekey distribution primitive; it does not implement Signal/X3DH, a Double Ratchet, device identity verification, session establishment, or message encryption.
- Frontend does not yet use the new `bc_*` schema for production messaging.
- Text and attachment sending remain fail-closed on staging while no verified E2EE adapter exists.
- Do not deploy this branch as a complete WhatsApp replacement and do not claim E2EE is ready.

# Staging implementation progress — 2026-12-23

## Database work completed
- Applied migration `optimize_bilal_connect_rls_auth_initplans`: rewrote authenticated identity checks in all `bc_*` RLS policies to use scalar subqueries, avoiding per-row auth function evaluation.
- Applied migration `split_overlapping_bilal_connect_rls_policies`: split overlapping `ALL` policies on `bc_profiles`, `bc_statuses`, and `bc_message_receipts` into explicit INSERT/UPDATE/DELETE policies while retaining their previous row ownership checks.
- Re-ran Supabase database linter. The 16 auth RLS init-plan warnings and 3 multiple-permissive-policy warnings are no longer reported.
- Remaining warnings: two authenticated-callable SECURITY DEFINER functions: `bc_create_conversation` (intended authenticated RPC) and `bc_is_member` (used by RLS policies). Both deny anon execution and set a fixed search_path. Keep under review; do not blindly revoke authenticated execution because RLS policies call `bc_is_member`.

## Not yet complete / not claimed
- E2EE client protocol adapter is not implemented. Existing legacy `chat_messages` path remains plaintext-capable in its schema; UI send path is fail-closed.
- No end-to-end authenticated RLS penetration tests, RPC runtime tests, device-key/prekey concurrency tests, encryption interoperability tests, or attachment/push privacy tests have been completed.
- No production deployment or APK build is authorized by this progress note.

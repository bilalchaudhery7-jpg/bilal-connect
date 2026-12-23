# Bilal Connect — E2EE rebuild audit (staging only)

## Safety status
This branch is an audit/staging branch. No production branch, live deployment, database, Firebase project, OneSignal app, or user data has been changed.

## Repository findings (main branch)
- The current application is a single large `index.html` (538,808 bytes) with substantial inline CSS/JavaScript and multiple appended patches.
- `package.json` contains Capacitor 7 dependencies and no build/test scripts or dedicated application framework.
- `capacitor.config.json` sets appId `com.bilalconnect.app`, appName `Bilal Connect`, and webDir `www`.
- The checked-in `index.html` loads Supabase JS v2 from a CDN. The visible application architecture therefore uses Supabase for its web data/auth path.
- OneSignal web SDK is loaded by the HTML; separate `onesignal-client.js`, `onesignal-native.js`, and `ONESIGNAL_SETUP.md` files exist.
- `google-services.json` is present for the Android project integration.
- Several old `index.html*` snapshots are present at repository root, indicating accumulated historical copies.
- The Firestore Rules supplied in the conversation are not present in this repository tree. The current app's visible data path is Supabase, so those Firestore rules do not secure the existing chat implementation.

## E2EE requirements before implementation
1. Use a reviewed, established protocol/library (Signal Protocol or equivalent), not a home-grown static-key cipher.
2. Support identity keys, signed pre-keys, one-time pre-keys, authenticated key bundles, session establishment, ratcheting, replay protection, and device changes.
3. Encrypt message bodies and attachments on-device before upload. Never put plaintext or private keys in database rows, logs, push payloads, or admin tools.
4. Design group encryption separately (e.g. MLS or a reviewed group protocol); do not treat a shared AES key as a complete group protocol.
5. Provide key verification/safety numbers, recovery/device migration design, and clear handling for lost keys.
6. Additive database migrations and RLS policies must be reviewed against the actual existing Supabase schema before application. Preserve existing account IDs and sessions.
7. Notifications should contain generic metadata only; OneSignal should not receive message plaintext.

## Important architecture decision
The current repository uses Supabase in the web app, while the user's stated preservation requirement also names Firebase and OneSignal. Before replacing the application, confirm which Firebase services are actively used (for example, Google sign-in, FCM, or Firestore) and which Supabase services remain the source of truth. Do not migrate or delete either backend based only on the presence of SDK/config files.

## Next implementation sequence
- Inventory current auth, direct/group chat queries, media storage, realtime subscriptions, calls, and existing RLS policies.
- Define backward-compatible identity/device/key tables and policies for the actual backend.
- Integrate a reviewed E2EE protocol into the chat client.
- Add encrypted attachment handling and metadata-only push notifications.
- Add automated tests (crypto vectors, authorization, cross-device sessions, replay/tamper rejection), then build and test web/APK.
- Merge/deploy only after explicit staging acceptance and successful tests.

## Scope of this commit
Documentation only. No app behavior is changed by this commit.

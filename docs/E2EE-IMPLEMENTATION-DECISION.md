# Bilal Connect E2EE implementation decision

Date: 2026-12-23
Status: Architecture gate — do not enable production messaging until all gates below pass.

## User requirement

End-to-end encryption is mandatory. Message plaintext and attachment plaintext must exist only on participating user devices. Supabase, storage, push providers, administrators, and support staff must never receive message plaintext or private encryption keys.

## Findings from the current staging source

- The current UI sends chat text directly to the legacy `chat_messages` table. The field is named `encrypted_content`, but the current `sendMessage()` assigns the user's plaintext string to it. The name does not mean the value is encrypted.
- Legacy attachments are uploaded to the public `bilal-connect-media` bucket and a public URL is sent in the chat message. This is not E2EE.
- The newly created `bc_*` schema is only a storage/RLS foundation. It does not implement a cryptographic protocol, device verification, key rotation, or message encryption.
- The existing web and APK client is a single-page HTML app and Capacitor remote-web wrapper. The existing package does not include a production-ready E2EE client library.

## Protocol/library decision

Do not implement cryptographic primitives or a ratchet protocol from scratch.

The official Signal `@signalapp/libsignal-client` package implements Signal Protocol and Double Ratchet, but the upstream project documents its supported language bindings as Java, Swift, and TypeScript/Node and explicitly says use outside official Signal clients is unsupported. Its published NPM package is not a browser/WebView-ready distribution. It therefore cannot simply be added to this current browser-based web app and assumed to work in the APK.

The Matrix Rust crypto WASM package (`@matrix-org/matrix-sdk-crypto-wasm`) is a maintained WASM E2EE state-machine implementation. It is designed to work with Matrix client-server protocol flows, so using it properly would require a Matrix-compatible key/device/sync transport layer or a carefully specified adapter; dropping it into the current custom Supabase schema is not sufficient.

The old `libsignal-protocol-javascript` browser library is archived and unmaintained; it must not be used for a new security-critical deployment.

References:
- Signal libsignal upstream README: https://github.com/signalapp/libsignal
- Signal NPM package: https://www.npmjs.com/package/@signalapp/libsignal-client
- Matrix crypto WASM package: https://www.npmjs.com/package/@matrix-org/matrix-sdk-crypto-wasm
- Matrix E2EE implementation guide: https://www.matrix.org/docs/matrix-concepts/end-to-end-encryption/
- Archived legacy JS Signal library: https://github.com/signalapp/libsignal-protocol-javascript

## Required implementation gates

1. Select a maintained, browser + Android WebView-compatible E2EE implementation and verify its license, API, platform support, and reproducible build.
2. Define device identity, signed prekeys, one-time prekeys, session state, device verification, key changes, device revocation, and multi-device history transfer/recovery.
3. Store private identity/session keys only in device-protected storage (IndexedDB/WebCrypto-backed browser storage and a secure native Android storage bridge where feasible). Never upload private keys.
4. Implement a complete authenticated key publication/claim protocol with atomic one-time-prekey consumption and replay protection.
5. Encrypt text, edits, reactions, replies, and metadata that could reveal sensitive content before database writes. Push notifications contain only opaque event IDs and generic text, never message previews.
6. Encrypt attachments locally before upload. Use private storage and opaque object names; no public media URLs.
7. For groups, use a reviewed group protocol (e.g. a supported Sender Keys/MLS implementation) with membership-change key rotation. Do not reuse a single static group key.
8. Fail closed: if crypto is unavailable, a recipient device is unverified where policy requires verification, or encryption fails, do not send plaintext.
9. Add automated interoperability tests with two independent users and multiple devices, tamper/replay tests, membership-change tests, key rotation tests, offline/reconnect tests, attachment tests, and push metadata inspection.
10. Perform a security review before merging or deploying.

## Legacy data and migration

Existing `chat_messages` rows are not automatically E2EE merely because the column is named `encrypted_content`. Existing plaintext history cannot be retroactively made confidential from the server. Keep the old live application and data intact until a safe migration and user-facing transition are approved. New E2EE conversations must use a separate versioned encrypted-message path; do not silently mix plaintext and ciphertext.

## Release rule

No production deployment or APK release may claim E2EE until the protocol implementation is integrated end-to-end, automated tests pass, and the client refuses plaintext fallback. The existing Firebase and OneSignal project identities/configuration must remain unchanged; push payloads must not contain message bodies.

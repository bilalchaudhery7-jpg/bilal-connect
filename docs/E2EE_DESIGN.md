# Bilal Connect — End-to-End Encryption (E2EE) requirement

## Release gate
Personal and group message bodies must be end-to-end encrypted before the app is described or released as E2EE. Firestore rules and authenticated access alone are not encryption.

## Security model
- Encrypt message content on the sender's device before any Firestore write.
- Decrypt only on authorized recipient devices after successful key establishment.
- Firestore stores ciphertext, protocol/version metadata, routing metadata, and delivery state only; it must not receive plaintext message bodies or plaintext attachment keys.
- The server, Firebase project owner, OneSignal, and Bilal Connect administrators must not have message decryption keys.
- Push notifications must contain generic text only (for example, "New message"), never plaintext message previews.
- Attachments must be encrypted locally with a fresh random content key; upload ciphertext only and send the content key inside the E2EE message.
- Do not log plaintext, private keys, session keys, or decrypted attachments.

## Protocol and key lifecycle
- Integrate a maintained, independently reviewed implementation of the Signal Protocol (including authenticated key agreement and a Double Ratchet session); do not invent cryptographic primitives or a home-grown ratchet.
- Verify library support, maintenance status, browser/WebCrypto and Capacitor Android compatibility, and licensing before selecting a concrete package.
- Each device gets its own identity key pair and signed pre-key plus one-time pre-keys. Private key material is generated and retained on-device using platform-appropriate secure storage.
- Publish only public identity/pre-key material to a narrowly scoped Firebase collection.
- Implement device verification / safety-number or QR verification, identity-key-change warnings, pre-key replenishment, device revocation, and session reset.
- Define secure multi-device linking and encrypted history transfer. Do not silently copy private keys through Firestore.
- Key backup/recovery must be explicit, opt-in, client-side encrypted, and protected by a user-held recovery secret. No server-side plaintext escrow.

## Firestore data model and authorization
- Message documents contain ciphertext, nonce/IV if required by the chosen protocol, protocol version, sender device ID, recipient/session routing metadata, and timestamps.
- Rules validate membership, sender identity, field allow-lists, size limits, and immutable membership. Rules are authorization controls, not cryptographic protection.
- Never allow clients to write arbitrary public identity keys for another user or overwrite another device's keys.
- Group E2EE requires a group key-management design (for example, a vetted Sender Keys or MLS implementation) and membership-change rekeying. Do not reuse the two-person design for groups.

## Validation before release
- Add unit tests for encryption/decryption, tamper detection, replay handling, identity-key changes, pre-key exhaustion, and session recovery.
- Add integration tests proving a sender and recipient can decrypt while a third account, Firebase admin console, and server-side logs cannot read plaintext.
- Verify ciphertext-only Firestore records and generic push payloads.
- Test web browsers and real Android devices, including reinstall, logout, multiple devices, offline queueing, and account/device revocation.
- Until all gates pass, label E2EE as not implemented and do not claim chats are end-to-end encrypted.

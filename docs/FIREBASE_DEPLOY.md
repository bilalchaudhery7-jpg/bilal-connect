# Firebase deployment — Bilal Connect

This repository is connected to the existing Firebase project `bilal-connect`.
Do not create a new Firebase project or replace the existing Firebase Web config / OneSignal App ID.

## One-time setup from a trusted developer machine

1. Install Node.js 20 and Firebase CLI.
2. In the repository root, authenticate with an account that has deployment rights:
   `npm install -g firebase-tools`
   `firebase login`
   `firebase use bilal-connect`
3. Install function dependencies:
   `cd functions && npm install && cd ..`
4. Deploy the callable lookup function:
   `firebase deploy --only functions:lookupRegisteredGmail`
5. Review Firestore rules, then publish:
   `firebase deploy --only firestore:rules`

The callable is in `asia-south1`. Its rate limit is 10 lookups per user per minute.
The function uses the Admin SDK; client rules intentionally deny all access to
`contactDirectory`.

## Important release gate

Message writes remain denied. Do not enable plaintext writes or describe this build
as end-to-end encrypted. The Signal Protocol client, device key lifecycle, encrypted
message schema, push-preview suppression, and cryptographic/integration tests must
be implemented and independently reviewed before message writes are enabled.

Deployment is not complete until the Firebase CLI reports success and a verified
Gmail account can look up an existing account while an unregistered address returns
no recipient. Run the rules emulator tests before production publication.

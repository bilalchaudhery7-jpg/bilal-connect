# Bilal Connect — clean rebuild
This branch contains a new responsive interface, Gmail sign-in and an initial Firestore one-to-one text-chat foundation. It does not reuse the previous website's UI or Supabase database.
## Preserved integrations
- Existing Firebase Android project: `bilal-connect`, package `com.bilalconnect.app`, with existing `google-services.json`.
- Existing OneSignal App ID and OneSignal service-worker assets are retained. Keep OneSignal REST API keys and Firebase service-account credentials server-side only.
## Required setup before any live release
1. Enable Google provider in Firebase Authentication and authorize the final website domain.
2. Create a Firestore database in the existing Firebase project. This is a clean new database setup; existing Firebase data is not deleted.
3. Publish `firestore.rules` in Firebase Console.
4. Verify the existing OneSignal app's web origin and worker scope match the final GitHub Pages origin.
5. Confirm Firebase web app settings in Firebase Console.
6. Configure a trusted server-side push sender. Do not expose REST keys in browser code.
7. Implement and test uploads, groups, status, WebRTC calls, admin actions and native call handling before release.
## Current working scope
Gmail Google sign-in, profile creation, Firestore 1:1 text chats, responsive UI, theme toggle and basic conversation search.
## Not implemented in this foundation
Group chats, voice/video calls, media uploads, stories/status, channels, message editing/forwarding, multi-device backup, disappearing messages, end-to-end encryption, and native full-screen incoming calls. Do not advertise this as a complete WhatsApp replacement until those are implemented and tested. Firebase transport security is not end-to-end encryption.
## Build
`npm install && npm test && npm run build`; Android builds require Gradle and real-device tests.
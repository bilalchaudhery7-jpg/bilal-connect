# Firebase clean setup — fresh-start

This branch is a clean application rebuild. It uses the existing Firebase project `bilal-connect` and the newly registered Web app. It does not import or reuse the old Supabase database.

## Console steps required (project owner)

1. Open https://console.firebase.google.com/project/bilal-connect/authentication
2. Select **Get started** if needed, then **Sign-in method** → **Google** → Enable → choose the support email → Save.
3. Open https://console.firebase.google.com/project/bilal-connect/firestore
4. Select **Create database**. Choose **Production mode** and a region close to your users (choose carefully; Firestore location cannot be changed after creation).
5. After creation, publish the rules from `firestore.rules` in this repository. Do not use test mode.
6. Open https://console.firebase.google.com/project/bilal-connect/storage and enable Storage only when the app's upload rules and upload flows are ready.
7. In Authentication → Settings → Authorized domains, ensure the GitHub Pages host `bilalchaudhery7-jpg.github.io` is authorized.

## Important

- Keep the existing Android app registration and the newly registered Web app.
- Keep the existing OneSignal app and App ID; do not create a second OneSignal app.
- Do not delete the old Supabase project or production branch during the rebuild.
- Do not put OneSignal REST API keys, Firebase service-account JSON, or private keys in frontend files.
- Firestore creation and Google provider enablement must be performed by an authorized project owner in Firebase Console.
- This is a setup guide, not proof that authentication, messaging, push, storage, calls, or admin features have passed live-device tests.

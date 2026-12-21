# Bilal Connect — OneSignal setup

The web client bootstrap and dedicated OneSignal service worker are committed. Push delivery is **not active** until the app credentials and dashboard setup below are completed.

## 1. Create/configure the OneSignal app
1. Create a OneSignal app and enable **Web Push → Custom Code**.
2. Set the Site URL to the exact GitHub Pages origin: `https://bilalchaudhery7-jpg.github.io`.
3. Copy the Web App ID from **Settings → Keys & IDs**.
4. Put that App ID in `onesignal-client.js`, replacing `PASTE_ONESIGNAL_APP_ID_HERE`.
5. Keep the OneSignal REST API key private. Never add it to GitHub or browser JavaScript.

## 2. Service worker path
This repository already has a PWA service worker at `sw.js`, so OneSignal uses a separate worker to avoid taking over the PWA's scope.
- Worker URL: `https://bilalchaudhery7-jpg.github.io/bilal-connect/push/onesignal/OneSignalSDKWorker.js`
- Worker scope: `/bilal-connect/push/onesignal/`
The path and scope are configured in `onesignal-client.js`.

## 3. User permission
After deploying the App ID, sign in on the website, open **Alerts**, and press **Enable message & call alerts**. The browser must be HTTPS and the user must allow notifications. Android browser battery/background restrictions can still affect delivery.

## 4. Android APK
The current repository is a remote-web Capacitor wrapper (`server.url` points to GitHub Pages); it does not contain a checked-in native Android project. Website Web Push alone does not add native push support to an installed APK/WebView.
For APK push, configure Android in OneSignal with the Firebase project's FCM credentials, add `@onesignal/capacitor-plugin` and the matching `google-services.json` to the actual Android source project, then rebuild and install a new APK. The Firebase service account/FCM credentials and OneSignal REST API key must remain private.

## 5. Message/call delivery
The browser SDK registers subscriptions and associates them with the Supabase Auth UUID as OneSignal External ID. A trusted server-side sender (Supabase Edge Function using OneSignal REST API key stored as a secret) must still send push events after new messages and incoming call offers. This repo commit does not claim server-side message/call push delivery is live.
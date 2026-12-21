# Bilal Connect — OneSignal setup

The web client bootstrap and dedicated OneSignal service worker are committed. The Supabase Edge Function `send-push` is deployed and the direct-message / incoming-call offer flows now invoke it. Push delivery is **not live until the OneSignal app and server secrets are configured**.

## 1. OneSignal app
1. Create a OneSignal app and enable Web Push → Custom Code.
2. Set the Site URL to the exact GitHub Pages origin: `https://bilalchaudhery7-jpg.github.io`.
3. Copy the Web App ID from Settings → Keys & IDs.
4. In `onesignal-client.js`, replace `PASTE_ONESIGNAL_APP_ID_HERE` with the Web App ID.
5. Keep the OneSignal REST API key private. Never add it to GitHub or browser JavaScript.

## 2. Supabase Edge Function secrets
In the Supabase project `bilal connect` → Edge Functions → Secrets, add:
- `ONESIGNAL_APP_ID` = the OneSignal App ID.
- `ONESIGNAL_REST_API_KEY` = the OneSignal REST API key.

The `send-push` function is already deployed with JWT verification. It authenticates the caller, checks the message/call signal row, and targets the recipient's OneSignal External ID (Supabase Auth UUID). Do not make the function public or disable JWT verification.

## 3. Web service worker
This repository already has a PWA service worker at `sw.js`, so OneSignal uses a separate worker:
- Worker URL: `https://bilalchaudhery7-jpg.github.io/bilal-connect/push/onesignal/OneSignalSDKWorker.js`
- Worker scope: `/bilal-connect/push/onesignal/`

After deploying the App ID, sign in on the website, open Alerts, and press Enable message & call alerts. Each user must grant browser notification permission. Browser battery/background restrictions and force-stop behavior can still affect delivery.

## 4. Android APK — remaining native setup
The current Capacitor config is a remote-web wrapper (`server.url` points to GitHub Pages). The APK workflow creates a fresh Android project on each run and does not currently package OneSignal's native Capacitor SDK or Firebase configuration. The existing Web Push integration alone does not enable native push delivery to the installed APK.

To activate native APK push:
1. Configure Android in the same OneSignal app using Firebase Cloud Messaging credentials.
2. Add the matching Firebase `google-services.json` to the native Android build at `android/app/google-services.json`.
3. Integrate `@onesignal/capacitor-plugin`, initialize it with the OneSignal App ID, and associate the signed-in Supabase UUID using OneSignal External ID.
4. Rebuild and install a new APK; grant Android notification permission.

OneSignal requires valid FCM credentials, the native SDK, and user permission for mobile push. The Firebase service-account JSON and OneSignal REST API key must remain private.

## 5. Calls versus ringing
The current web app uses WebRTC plus Supabase Realtime for signaling. The new push invocation is sent when an incoming call offer is created. A push notification is not by itself a WhatsApp-style native full-screen call UI: that requires Android native incoming-call handling (foreground service / full-screen notification or Telecom integration), proper notification channel and ringtone, and testing on a physical device. Do not claim screen-off native call ringing is complete until that native implementation and tests are done.

import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync("app.js", "utf8");
const html = readFileSync("index.html", "utf8");
const rules = readFileSync("firestore.rules", "utf8");
const worker = readFileSync("push/onesignal/OneSignalSDKWorker.js", "utf8");

assert.match(app, /projectId:"bilal-connect"/, "Firebase project config must target Bilal Connect");
assert.match(app, /1616c016-50f8-4d54-92d0-0fdfaac0ddf0/, "Existing OneSignal app ID must be retained");
assert.match(app, /Secure messaging is not ready yet/, "Plaintext sending must remain disabled until E2EE exists");
assert.doesNotMatch(app, /supabase\.co|createClient\(|db\.auth\./i, "Fresh app must not depend on legacy Supabase auth");
assert.match(html, /OneSignalSDK\.page\.js/, "Web OneSignal SDK must be loaded");
assert.match(worker, /OneSignalSDK\.sw\.js/, "OneSignal service worker must use v16 SDK");
assert.match(rules, /allow create, update, delete: if false;/, "Firestore must reject all message writes until E2EE");
assert.match(rules, /allow update(?:, delete)?: if false;|allow update: if false;/, "Chat metadata updates must remain disabled until secure protocol exists");
assert.match(rules, /match \/contactDirectory\/\{emailHash\}[\s\S]*?allow read, write: if false;/, "Client access to contact directory must be denied");
assert.match(app, /lookupRegisteredGmail/, "Recipient lookup must use the trusted callable function");

for (const id of ["welcomeView","chatView","signinGate","chatList","messages","messageForm","newChatModal","toast"]) {
  assert.match(html, new RegExp('id="' + id + '"'), "Missing required UI element: " + id);
}

console.log("Bilal Connect static security and shell checks passed.");

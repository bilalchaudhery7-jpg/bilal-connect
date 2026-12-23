const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();
const REGION = "asia-south1";
const WINDOW_MS = 60_000;
const MAX_LOOKUPS_PER_WINDOW = 10;

exports.lookupRegisteredGmail = onCall({ region: REGION, maxInstances: 20 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in required.");
  const email = String(request.data?.email || "").trim().toLowerCase();
  const callerEmail = String(request.auth.token.email || "").toLowerCase();
  if (!request.auth.token.email_verified || !/^[^\s@]+@gmail\.com$/.test(callerEmail)) {
    throw new HttpsError("permission-denied", "A verified Gmail account is required.");
  }
  if (!/^[^\s@]+@gmail\.com$/.test(email) || email === callerEmail) {
    throw new HttpsError("invalid-argument", "Enter another valid Gmail address.");
  }

  const now = Date.now();
  const rateRef = db.collection("_lookupRateLimits").doc(request.auth.uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(rateRef);
    const data = snap.exists ? snap.data() : {};
    const startedAt = data.windowStartedAt?.toMillis?.() || 0;
    const count = startedAt > now - WINDOW_MS ? Number(data.count || 0) : 0;
    if (count >= MAX_LOOKUPS_PER_WINDOW) {
      throw new HttpsError("resource-exhausted", "Too many lookups. Please wait one minute.");
    }
    tx.set(rateRef, {
      windowStartedAt: startedAt > now - WINDOW_MS ? data.windowStartedAt : Timestamp.fromMillis(now),
      count: count + 1
    });
  });

  const matches = await db.collection("users").where("email", "==", email).limit(1).get();
  if (matches.empty) return { uid: null };
  const user = matches.docs[0];
  if (user.id === request.auth.uid) return { uid: null };
  const profile = user.data();
  return {
    uid: user.id,
    displayName: String(profile.displayName || "Member").slice(0, 80),
    photoURL: typeof profile.photoURL === "string" ? profile.photoURL.slice(0, 2048) : ""
  };
});

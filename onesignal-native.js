// Native OneSignal bridge for Bilal Connect Capacitor APK.
// Web browsers keep using the existing Web Push integration.
(async () => {
  const APP_ID = "1616c016-50f8-4d54-92d0-0fdfaac0ddf0";
  const MARKER = "bc_native_push_permission_prompted_v1";
  try {
    const Capacitor = window.Capacitor;
    if (!Capacitor?.isNativePlatform?.() || Capacitor.getPlatform?.() !== "android") return;
    const mod = await import("https://esm.sh/@onesignal/capacitor-plugin@1.3.0?bundle");
    const OneSignal = mod.default || mod.OneSignal;
    if (!OneSignal) throw new Error("OneSignal Capacitor plugin export not found");
    await OneSignal.initialize(APP_ID);
    window.BilalConnectOneSignal = OneSignal;

    const identify = async (user) => {
      if (!user?.id) return;
      try { await OneSignal.login(String(user.id)); }
      catch (e) { console.error("[OneSignal] External ID login failed", e); }
      // Android controls the actual permission prompt. Do not repeatedly prompt
      // users who have already made a choice on this installation.
      try {
        if (!localStorage.getItem(MARKER)) {
          localStorage.setItem(MARKER, "1");
          await OneSignal.Notifications.requestPermission(false);
        }
      } catch (e) { console.error("[OneSignal] Permission request failed", e); }
    };

    if (window.db?.auth) {
      const { data } = await window.db.auth.getSession();
      if (data?.session?.user) await identify(data.session.user);
      window.db.auth.onAuthStateChange((event, session) => {
        if (session?.user) void identify(session.user);
        else if (event === "SIGNED_OUT") {
          try { void OneSignal.logout(); } catch (e) { console.warn(e); }
        }
      });
    } else {
      console.warn("[OneSignal] Supabase auth not ready; native push initialized only.");
    }
    console.info("[OneSignal] Native Android SDK initialized.");
  } catch (error) {
    console.error("[OneSignal] Native initialization failed:", error);
  }
})();

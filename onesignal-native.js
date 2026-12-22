// Native OneSignal bridge for Bilal Connect Capacitor APK.
// Login syncs identity only. Android permission is requested only from Create Account.
(async () => {
  const APP_ID = "1616c016-50f8-4d54-92d0-0fdfaac0ddf0";
  const MARKER = "bc_native_push_signup_prompt_v3";
  try {
    const Capacitor = window.Capacitor;
    if (!Capacitor?.isNativePlatform?.() || Capacitor.getPlatform?.() !== "android") return;
    const mod = await import("https://esm.sh/@onesignal/capacitor-plugin@1.3.0?bundle");
    const OneSignal = mod.default || mod.OneSignal;
    if (!OneSignal) throw new Error("OneSignal Capacitor plugin export not found");
    await OneSignal.initialize(APP_ID);
    window.BilalConnectOneSignal = OneSignal;
    window.bcRequestNativePushOnSignup = async () => {
      try {
        if (await OneSignal.Notifications.hasPermission()) {
          localStorage.setItem(MARKER, "granted");
          return true;
        }
        if (localStorage.getItem(MARKER)) return false;
        if (!(await OneSignal.Notifications.canRequestPermission())) {
          localStorage.setItem(MARKER, "system_blocked");
          return false;
        }
        const allowed = await OneSignal.Notifications.requestPermission(false);
        localStorage.setItem(MARKER, allowed ? "granted" : "declined");
        return !!allowed;
      } catch (error) {
        console.error("[OneSignal] Signup permission request failed", error);
        return false;
      }
    };
    const syncUser = async user => {
      if (user?.id) {
        try { await OneSignal.login(String(user.id)); }
        catch (error) { console.error("[OneSignal] External ID login failed", error); }
      }
    };
    if (window.db?.auth) {
      const { data, error } = await window.db.auth.getSession();
      if (error) console.warn("[OneSignal] Session check failed", error);
      if (data?.session?.user) await syncUser(data.session.user);
      window.db.auth.onAuthStateChange((event, session) => {
        if (session?.user) void syncUser(session.user);
        else if (event === "SIGNED_OUT") void OneSignal.logout();
      });
    }
    console.info("[OneSignal] Native initialized; no permission prompts on login.");
  } catch (error) {
    console.error("[OneSignal] Native initialization failed:", error);
  }
})();

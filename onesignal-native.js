// Native OneSignal bridge for Bilal Connect Capacitor APK.
// Existing Android users are identified on every login; permission is checked
// before any prompt so users who already allowed notifications are never asked again.
(async () => {
  const APP_ID = "1616c016-50f8-4d54-92d0-0fdfaac0ddf0";
  const MARKER = "bc_native_push_permission_prompted_v2";
  let permissionFlow = null;

  try {
    const Capacitor = window.Capacitor;
    if (!Capacitor?.isNativePlatform?.() || Capacitor.getPlatform?.() !== "android") return;

    const mod = await import("https://esm.sh/@onesignal/capacitor-plugin@1.3.0?bundle");
    const OneSignal = mod.default || mod.OneSignal;
    if (!OneSignal) throw new Error("OneSignal Capacitor plugin export not found");

    await OneSignal.initialize(APP_ID);
    window.BilalConnectOneSignal = OneSignal;

    const syncUser = async user => {
      if (!user?.id) return;
      try {
        await OneSignal.login(String(user.id));
      } catch (error) {
        console.error("[OneSignal] External ID login failed", error);
      }

      // Check the real Android permission first. Previously approved users
      // are retained without showing another prompt.
      if (!permissionFlow) {
        permissionFlow = (async () => {
          try {
            const hasPermission = await OneSignal.Notifications.hasPermission();
            if (hasPermission) {
              localStorage.setItem(MARKER, "granted");
              return;
            }

            // Do not repeatedly prompt users who already answered, or whose
            // Android settings currently prevent another system prompt.
            if (localStorage.getItem(MARKER)) return;

            const canAsk = await OneSignal.Notifications.canRequestPermission();
            if (!canAsk) {
              localStorage.setItem(MARKER, "system_blocked");
              return;
            }

            const allowed = await OneSignal.Notifications.requestPermission(false);
            localStorage.setItem(MARKER, allowed ? "granted" : "declined");
          } catch (error) {
            // Do not set the marker on SDK/network errors; a later app start
            // may safely retry after the underlying error is fixed.
            console.error("[OneSignal] Permission check/request failed", error);
          } finally {
            permissionFlow = null;
          }
        })();
      }
      await permissionFlow;
    };

    if (window.db?.auth) {
      const { data, error } = await window.db.auth.getSession();
      if (error) console.warn("[OneSignal] Session check failed", error);
      if (data?.session?.user) await syncUser(data.session.user);

      window.db.auth.onAuthStateChange((event, session) => {
        if (session?.user) void syncUser(session.user);
        else if (event === "SIGNED_OUT") {
          try { void OneSignal.logout(); }
          catch (error) { console.warn("[OneSignal] Logout failed", error); }
        }
      });
    } else {
      console.warn("[OneSignal] Supabase auth not ready; native push initialized only.");
    }

    console.info("[OneSignal] Native Android SDK initialized; existing permission preserved.");
  } catch (error) {
    console.error("[OneSignal] Native initialization failed:", error);
  }
})();

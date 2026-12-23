/* Bilal Connect — OneSignal Web Push bootstrap.
 * Public OneSignal App ID only. Never place REST API or Firebase service-account keys here.
 */
(() => {
  'use strict';
  // The native APK uses onesignal-native.js and the Capacitor plugin.
  // Do not start the browser Web Push SDK inside Android WebView.
  if (window.Capacitor?.isNativePlatform?.()) {
    window.BCOneSignalReady = Promise.resolve(null);
    console.info('[Bilal Connect Push] Native platform detected; browser push bootstrap skipped.');
    return;
  }
  const APP_ID = '1616c016-50f8-4d54-92d0-0fdfaac0ddf0';
  const WORKER_PATH = '/bilal-connect/push/onesignal/OneSignalSDKWorker.js';
  const WORKER_SCOPE = '/bilal-connect/push/onesignal/';
  const client = (typeof db !== 'undefined' ? db : null);

  let resolveReady;
  window.BCOneSignalReady = new Promise(resolve => { resolveReady = resolve; });

  function notify(message) {
    if (typeof window.toast === 'function') window.toast(message);
    else console.info('[Bilal Connect Push]', message);
  }

  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async OneSignal => {
    try {
      await OneSignal.init({
        appId: APP_ID,
        serviceWorkerPath: WORKER_PATH,
        serviceWorkerParam: { scope: WORKER_SCOPE }
      });
      window.BCOneSignal = OneSignal;
      resolveReady(OneSignal);

      const syncIdentity = async user => {
        if (user?.id) {
          try { await OneSignal.login(String(user.id)); }
          catch (error) { console.warn('[Bilal Connect Push] User identity sync failed:', error); }
        }
      };

      try {
        const result = await client?.auth?.getUser?.();
        if (result?.data?.user) await syncIdentity(result.data.user);
      } catch (error) {
        console.warn('[Bilal Connect Push] Initial session check failed:', error);
      }

      if (client?.auth?.onAuthStateChange) {
        client.auth.onAuthStateChange(async (_event, session) => {
          if (session?.user) await syncIdentity(session.user);
          else {
            try { await OneSignal.logout(); }
            catch (error) { console.warn('[Bilal Connect Push] Logout sync failed:', error); }
          }
        });
      }

      window.bcEnablePushNotifications = async () => {
        const marker='bc_web_push_permission_prompt_v1';
        try {
          if(localStorage.getItem(marker))return ('Notification' in window)&&Notification.permission==='granted';
          if('Notification' in window&&Notification.permission!=='default'){
            localStorage.setItem(marker,Notification.permission);
            const grantedAlready=Notification.permission==='granted';
            if(grantedAlready){const result=await client?.auth?.getUser?.();if(result?.data?.user)await syncIdentity(result.data.user);}
            return grantedAlready;
          }
          localStorage.setItem(marker,'requested');
          const granted=await OneSignal.Notifications.requestPermission();
          localStorage.setItem(marker,granted?'granted':'declined');
          if(granted){const result=await client?.auth?.getUser?.();if(result?.data?.user)await syncIdentity(result.data.user);notify('Notifications enabled on this device.');}
          else notify('Notifications were not allowed. You can change this later in Android/site settings.');
          return !!granted;
        }catch(error){
          console.error('[Bilal Connect Push] Permission request failed:',error);
          notify('Notification setup error: '+(error?.message||error));
          return false;
        }
      };

      const addButton = () => {
        const section = document.getElementById('page-profile') || document.getElementById('page-notifications');
        const card = section?.querySelector('.card');
        if (!card || document.getElementById('bcPushPermissionStatus')) return;
        const status = document.createElement('p');
        status.id = 'bcPushPermissionStatus';
        status.className = 'small muted';
        const permission = ('Notification' in window) ? Notification.permission : 'unsupported';
        status.textContent = permission === 'granted'
          ? '🔔 Notifications are enabled on this device.'
          : permission === 'denied'
            ? '🔕 Notifications are blocked in Android/site settings.'
            : '🔔 Notification permission is requested only once during sign-up.';
        card.insertBefore(status, card.firstChild);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton, { once: true });
      else addButton();
      document.addEventListener('click', event => {
        if (event.target.closest?.('[data-page="notifications"]')) setTimeout(addButton, 0);
      });
    } catch (error) {
      console.error('[Bilal Connect Push] OneSignal initialization failed:', error);
      resolveReady(null);
      notify('Push initialization failed. Check site worker path and OneSignal settings.');
    }
  });
})();
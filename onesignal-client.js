/* Bilal Connect — OneSignal Web Push bootstrap.
 * Replace BC_ONESIGNAL_APP_ID with the Web App ID from OneSignal > Settings > Keys & IDs.
 * Never put the OneSignal REST API key in this public file.
 */
(() => {
  'use strict';
  const APP_ID = 'PASTE_ONESIGNAL_APP_ID_HERE';
  const WORKER_PATH = 'push/onesignal/OneSignalSDKWorker.js';
  const WORKER_SCOPE = '/bilal-connect/push/onesignal/';

  let resolveReady;
  window.BCOneSignalReady = new Promise(resolve => { resolveReady = resolve; });

  function notify(message) {
    if (typeof window.toast === 'function') window.toast(message);
    else console.info('[Bilal Connect Push]', message);
  }

  if (!APP_ID || APP_ID.includes('PASTE_')) {
    console.warn('[Bilal Connect Push] Add your OneSignal App ID in onesignal-client.js to activate web push.');
    resolveReady(null);
    window.bcEnablePushNotifications = async () => {
      notify('OneSignal App ID abhi configure nahi hua. Setup guide follow karein.');
      return false;
    };
    return;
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
        const result = await (typeof db !== 'undefined' ? db : null)?.auth?.getUser?.();
        if (result?.data?.user) await syncIdentity(result.data.user);
      } catch (error) {
        console.warn('[Bilal Connect Push] Initial session check failed:', error);
      }

      if ((typeof db !== 'undefined' ? db : null)?.auth?.onAuthStateChange) {
        window.db.auth.onAuthStateChange(async (_event, session) => {
          if (session?.user) await syncIdentity(session.user);
          else {
            try { await OneSignal.logout(); }
            catch (error) { console.warn('[Bilal Connect Push] Logout sync failed:', error); }
          }
        });
      }

      window.bcEnablePushNotifications = async () => {
        try {
          const granted = await OneSignal.Notifications.requestPermission();
          if (granted) {
            const result = await (typeof db !== 'undefined' ? db : null)?.auth?.getUser?.();
            if (result?.data?.user) await syncIdentity(result.data.user);
            notify('Notifications enabled. Test alert OneSignal dashboard se bhejein.');
            return true;
          }
          notify('Notifications allow nahi huin. Browser settings mein permission enable karein.');
          return false;
        } catch (error) {
          console.error('[Bilal Connect Push] Permission request failed:', error);
          notify('Notification setup error: ' + (error?.message || error));
          return false;
        }
      };

      const addButton = () => {
        const section = document.getElementById('page-notifications');
        const card = section?.querySelector('.card');
        if (!card || document.getElementById('bcEnablePushButton')) return;
        const button = document.createElement('button');
        button.id = 'bcEnablePushButton';
        button.type = 'button';
        button.className = 'secondary';
        button.textContent = '🔔 Enable message & call alerts';
        button.style.margin = '0 0 14px';
        button.addEventListener('click', () => window.bcEnablePushNotifications());
        card.insertBefore(button, card.firstChild);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton, { once: true });
      else addButton();
      document.addEventListener('click', event => {
        if (event.target.closest?.('[data-page="notifications"]')) setTimeout(addButton, 0);
      });
    } catch (error) {
      console.error('[Bilal Connect Push] OneSignal initialization failed:', error);
      resolveReady(null);
      notify('Push notification initialization failed. Check OneSignal App ID and service worker URL.');
    }
  });
})();

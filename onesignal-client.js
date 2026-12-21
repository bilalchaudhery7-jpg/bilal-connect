/* Bilal Connect — OneSignal Web Push bootstrap.
 * Public OneSignal App ID only. Never place REST API or Firebase service-account keys here.
 */
(() => {
  'use strict';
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
        try {
          // Browser permission is persistent per app/site on this device.
          // Do not prompt again after the user has already granted it.
          if ('Notification' in window && Notification.permission !== 'default') {
            const grantedAlready = Notification.permission === 'granted';
            if (grantedAlready) {
              const result = await client?.auth?.getUser?.();
              if (result?.data?.user) await syncIdentity(result.data.user);
            }
            return grantedAlready;
          }
          const granted = await OneSignal.Notifications.requestPermission();
          if (granted) {
            const result = await client?.auth?.getUser?.();
            if (result?.data?.user) await syncIdentity(result.data.user);
            notify('Push notifications enabled on this device. You do not need to enable them every time.');
            return true;
          }
          notify('Notifications allow nahi huin. Browser/site settings mein permission enable karein.');
          return false;
        } catch (error) {
          console.error('[Bilal Connect Push] Permission request failed:', error);
          notify('Notification setup error: ' + (error?.message || error));
          return false;
        }
      };

      const addButton = () => {
        const section = document.getElementById('page-profile') || document.getElementById('page-notifications');
        const card = section?.querySelector('.card');
        if (!card || document.getElementById('bcEnablePushButton')) return;
        const button = document.createElement('button');
        button.id = 'bcEnablePushButton';
        button.type = 'button';
        button.className = 'secondary';
        const granted = 'Notification' in window && Notification.permission === 'granted';
        button.textContent = granted ? '🔔 Notifications ON (this device)' : '🔔 Enable notifications once';
        button.setAttribute('aria-pressed', granted ? 'true' : 'false');
        button.style.margin = '0 0 14px';
        button.addEventListener('click', async () => {
          const ok = await window.bcEnablePushNotifications();
          button.textContent = ok ? '🔔 Notifications ON (this device)' : '🔔 Enable notifications once';
          button.setAttribute('aria-pressed', ok ? 'true' : 'false');
        });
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
      notify('Push initialization failed. Check site worker path and OneSignal settings.');
    }
  });
})();
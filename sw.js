/* Bilal Connect — safe app-shell cache.
 * Never cache Firestore, Firebase Auth, Storage, Supabase, or private user data.
 */
const SHELL_CACHE = "bilal-connect-shell-v10";
const APP_SHELL = ["./", "./index.html", "./styles.css", "./manifest.webmanifest"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key =>
        (key.startsWith("bilal-connect-shell-") && key !== SHELL_CACHE) ||
        key.startsWith("bilal-connect-data-")
      ).map(key => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  const isShellAsset =
    path.endsWith("/bilal-connect/") ||
    path.endsWith("/bilal-connect/index.html") ||
    path.endsWith("/bilal-connect/styles.css") ||
    path.endsWith("/bilal-connect/manifest.webmanifest");
  if (!isShellAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type !== "opaque") {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      const cached = await cache.match(request) || await cache.match("./index.html");
      return cached || Response.error();
    }
  })());
});

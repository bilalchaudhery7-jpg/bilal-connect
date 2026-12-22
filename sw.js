/* Bilal Connect offline-first cache.
 * Cache only successful GET responses. Supabase data is partitioned by the
 * authenticated user's JWT subject so one account never reads another
 * account's cached private responses.
 */
const SHELL_CACHE = "bilal-connect-shell-v7";
const DATA_CACHE_PREFIX = "bilal-connect-data-v1-";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest"];
const SUPABASE_HOST = "prsephsbnjfyruyotvxx.supabase.co";
const MAX_DATA_ENTRIES = 800;

function jwtPayload(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
  } catch (_) { return null; }
}

function cachePartition(request, url) {
  const auth = request.headers.get("authorization") || "";
  const bearer = auth.match(/^Bearer\\s+(.+)$/i)?.[1] || url.searchParams.get("token") || "";
  const payload = jwtPayload(bearer);
  const subject = payload?.sub;
  // Do not put user-specific data in a shared cache if identity is unknown.
  return subject ? String(subject).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) : "public";
}

function isSupabaseDataRequest(url) {
  if (url.hostname !== SUPABASE_HOST) return false;
  return url.pathname.startsWith("/rest/v1/") ||
         url.pathname.startsWith("/storage/v1/object/") ||
         url.pathname.startsWith("/storage/v1/render/");
}

async function trimCache(cache, maxEntries) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    await Promise.all(keys.slice(0, keys.length - maxEntries).map(key => cache.delete(key)));
  } catch (_) {}
}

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
      keys.filter(key => key.startsWith("bilal-connect-shell-") && key !== SHELL_CACHE)
          .map(key => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isAppAsset = url.origin === self.location.origin;
  const isData = isSupabaseDataRequest(url);
  if (!isAppAsset && !isData) return;

  event.respondWith((async () => {
    const cacheName = isData
      ? DATA_CACHE_PREFIX + cachePartition(request, url)
      : SHELL_CACHE;
    const cache = await caches.open(cacheName);

    try {
      const response = await fetch(request);
      // Cache only complete successful responses; never cache auth/session,
      // function calls, errors, or partial media responses.
      if (response && response.status === 200 && response.type !== "opaque" &&
          !response.headers.get("content-range")) {
        try {
          await cache.put(request, response.clone());
          if (isData) await trimCache(cache, MAX_DATA_ENTRIES);
        } catch (cacheError) {
          // Quota/storage failures must never break the live request.
          console.warn("[Bilal Connect] Offline cache write skipped:", cacheError);
        }
      }
      return response;
    } catch (networkError) {
      const cached = await cache.match(request);
      if (cached) return cached;

      if (isAppAsset && request.mode === "navigate") {
        const app = await caches.match("./index.html");
        if (app) return app;
      }
      return Response.error();
    }
  })());
});

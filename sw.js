/* Bilal Connect offline-first cache.
 * Cache only successful GET responses. Supabase data is partitioned by the
 * authenticated user's JWT subject so one account never reads another
 * account's cached private responses.
 */
const SHELL_CACHE = "bilal-connect-shell-v46";
const DATA_CACHE_PREFIX = "bilal-connect-data-v1-";
const APP_SHELL = [
  "./", "./index.html",
  "./app.css?v=whatsapp-chat-composer-callmenu-20261224f",
  "./app.js?v=chat-rebuild-controls-20261224a",
  "./header-menu.js?v=bilal-connect-whatsapp-menu-20261223",
  "./feature-pack.js?v=chat-rebuild-controls-20261224a",
  "./groups-communities.js?v=verified-gmail-community-groups-20261224",
  "./message-controls.js?v=reply-preview-20261224",
  "./admin.js?v=bulk-call-select-20261224",
  "./manifest.webmanifest"
];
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
  const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1] || url.searchParams.get("token") || "";
  const payload = jwtPayload(bearer);
  const subject = payload?.sub;
  // Do not put user-specific data in a shared cache if identity is unknown.
  return subject ? String(subject).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) : "public";
}

function isSupabaseDataRequest(url) {
  if (url.hostname !== SUPABASE_HOST) return false;
  // Never intercept PostgREST/API requests. Let Supabase fetch them directly so
  // authentication, RLS errors, CORS and network failures remain observable.
  // Only cache Storage media GETs for offline playback.
  return url.pathname.startsWith("/storage/v1/object/") ||
         url.pathname.startsWith("/storage/v1/render/");
}

async function respondToRange(response, rangeHeader) {
  if (!rangeHeader || !response || response.status !== 200) return response;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return response;
  const blob = await response.blob();
  const buffer = await blob.arrayBuffer();
  const total = buffer.byteLength;
  let start, end;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return response;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? total - 1 : Math.min(Number(match[2]), total - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
    return new Response(null, {status: 416, headers: {"Content-Range": "bytes */" + total}});
  }
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", "bytes " + start + "-" + end + "/" + total);
  headers.set("Content-Length", String(end - start + 1));
  headers.delete("Content-Encoding");
  return new Response(buffer.slice(start, end + 1), {status: 206, statusText: "Partial Content", headers});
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
    const isStorageMedia = isData &&
      (url.pathname.startsWith("/storage/v1/object/") || url.pathname.startsWith("/storage/v1/render/"));
    const rangeHeader = isStorageMedia ? request.headers.get("range") : null;
    let networkRequest = request;
    if (rangeHeader) {
      const headers = new Headers(request.headers);
      headers.delete("range");
      networkRequest = new Request(request.url, {
        method: "GET", headers, credentials: request.credentials,
        mode: request.mode, redirect: request.redirect, referrer: request.referrer,
        referrerPolicy: request.referrerPolicy, cache: "no-store"
      });
    }

    try {
      const response = await fetch(networkRequest);
      // Cache complete storage media so audio/video can be replayed offline.
      // PostgREST range headers are left untouched; this applies only to Storage.
      if (response && response.status === 200 && response.type !== "opaque" &&
          !response.headers.get("content-range")) {
        try {
          await cache.put(rangeHeader ? new Request(request.url) : request, response.clone());
          if (isData) await trimCache(cache, MAX_DATA_ENTRIES);
        } catch (cacheError) {
          console.warn("[Bilal Connect] Offline cache write skipped:", cacheError);
        }
      }
      return rangeHeader ? await respondToRange(response, rangeHeader) : response;
    } catch (networkError) {
      const cached = await cache.match(rangeHeader ? new Request(request.url) : request);
      if (cached) return rangeHeader ? await respondToRange(cached, rangeHeader) : cached;

      if (isAppAsset && request.mode === "navigate") {
        const app = await caches.match("./index.html");
        if (app) return app;
      }
      return Response.error();
    }
  })());
});

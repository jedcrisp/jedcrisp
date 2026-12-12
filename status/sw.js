"use strict";

const CACHE_PREFIX = "jed-stats-shell-";
const CACHE = CACHE_PREFIX + "1";
const HOME = "/status/";
const ASSETS = [
  HOME,
  "/status/dashboard.css",
  "/status/dashboard.js",
  "/status/install.js",
  "/status/app.webmanifest",
  "/status/baseline.json",
  "/status/icon-192.png",
  "/status/icon-512.png",
  "/status/phone-qr.png",
  "/music/media/aint-no-saint.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          ASSETS.map((path) => new Request(path, { cache: "reload" })),
        ),
      ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(request, key) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    // A cold offline launch can still read the installed dashboard shell.
  }
  if (response && response.ok && !response.redirected) {
    try {
      const cache = await caches.open(CACHE);
      await cache.put(key, response.clone());
    } catch {
      /* Cache eviction or quota limits need not interrupt an online visit. */
    }
    return response;
  }
  if (response && response.status < 500) return response;
  const cached = await caches.match(key, { cacheName: CACHE });
  return cached || response || Response.error();
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const key = url.pathname === "/status/index.html" ? HOME : url.pathname;
  if (ASSETS.includes(key)) event.respondWith(networkFirst(request, key));
});

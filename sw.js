const CACHE_VERSION = "signalswitch-b2b-pwa-v2.0.0";
const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./data/signals_bundle.json",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/favicon-32.png",
  "./icons/icon.svg",
  "./icons/install-qr.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Explicit online sync parameter: network-first, updating cached bundle on 200
  if (url.pathname.endsWith("signals_bundle.json") && url.searchParams.has("live")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put("./data/signals_bundle.json", copy));
          }
          return res;
        })
        .catch(() => caches.match("./data/signals_bundle.json"))
    );
    return;
  }

  // Fallback /favicon.ico cleanly to cached favicon-32.png
  if (url.pathname.endsWith("/favicon.ico")) {
    event.respondWith(
      caches.match("./icons/favicon-32.png").then((cached) => cached || fetch(req))
    );
    return;
  }

  // Navigation requests: Cache-first for zero-error offline airplane-mode reloads, network fallback
  if (req.mode === "navigate") {
    event.respondWith(
      caches.match("./index.html", { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put("./index.html", copy));
            }
            return res;
          })
          .catch(() => caches.match("./"));
      })
    );
    return;
  }

  // Cache-first with network fallback for all static shell assets, icons, and signals bundle
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});

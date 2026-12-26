const APP_SHELL_CACHE = "aveniq-shell-v20";
const RUNTIME_CACHE = "aveniq-runtime-v22";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest?v=20260911-1",
  "/styles.css?v=20261020-kitchen-mainline",
  "/mobile-shell.js?v=20260911-1",
  "/supabase-config.js?v=20260911-1",
  "/supabase-client.js?v=20260911-1",
  "/vendor/qrcode.js?v=20260911-1",
  "/vendor/recovery-auth.js?v=20261013-pkce",
  "/app.js?v=20261020-kitchen-mainline",
  "/src/kitchen-printing/native-agent.js",
  "/src/kitchen-printing/printer-settings.js",
  "/src/kitchen-printing/printer-status.js",
  "/src/kitchen-printing/ticket-model.js",
  "/src/kitchen-printing/contracts.js",
  "/assets/brand/sake-street-logo-mark.png",
  "/assets/brand/sake-street-logo-round.webp",
  "/assets/brand/sake-street-logo-full.webp"
];

function isMutableShellAsset(url) {
  return [
    "/",
    "/index.html",
    "/styles.css",
    "/mobile-shell.js",
    "/supabase-config.js",
    "/supabase-client.js",
    "/vendor/qrcode.js",
    "/vendor/recovery-auth.js",
    "/app.js",
    "/manifest.webmanifest"
  ].includes(url.pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(APP_SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

async function retireCache(name) {
  // Deleting a name alone leaves its records readable through existing Cache handles.
  if (name.startsWith("aveniq-runtime-")) {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      await cache.delete(request, { ignoreVary: true });
    }
  }
  return caches.delete(name);
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => /^aveniq-(shell|runtime)-/.test(key) && key !== APP_SHELL_CACHE && key !== RUNTIME_CACHE)
            .map(retireCache)
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.headers?.has("authorization")) return;

  // Only public shell navigations can be persisted. Other URLs may carry capabilities.
  if (request.mode === "navigate" && (url.search || !["/", "/index.html"].includes(url.pathname))) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(() => caches.match("/index.html")));
    return;
  }

  // An asset-like suffix or a query on a shell path can also carry a token.
  if (url.search && !APP_SHELL.includes(url.pathname + url.search)) return;

  if (request.mode === "navigate" || isMutableShellAsset(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (/^\/assets\/.*\.(?:png|webp|jpg|jpeg|svg)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    if (request.mode === "navigate") return (await cache.match(request)) || (await caches.match("/index.html"));
    return cache.match(request);
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then(async (response) => {
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);

  return cached || update;
}

// Kinga Binti Offline PWA Service Worker
const CACHE_NAME = "kinga-binti-v3";

// Other pages need a login, so they are cached once someone is logged in (see KEEP_PAGES below). They
// are empty frames: narratives come from /api/, which is never cached.
const STATIC_ROUTES = ["/", "/login", "/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ROUTES).catch((err) => {
        console.warn("Pre-cache non-blocking notice:", err);
      });
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        }),
      ),
    ),
  );
  self.clients.claim();
});

/** Keeps a page with the scripts and styles it names, so that it opens offline without a visit. */
async function keepPage(cache, path) {
  const page = await fetch(path);
  if (!page.ok || page.redirected) return;
  const html = await page.clone().text();
  const files = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g));
  await Promise.all(
    // Their names change with their content, so what is there is still right.
    [...files].map(async (file) => (await cache.match(file)) || cache.add(file)),
  );
  await cache.put(path, page);
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "KEEP_PAGES") return;
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // One after the other, to leave a slow connection to the user.
      for (const path of event.data.pages) await keepPage(cache, path).catch(() => {});
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept non-GET requests or backend API queries
  if (request.method !== "GET" || request.url.includes("/api/")) {
    return;
  }

  // Network-first with Cache fallback for all static and route navigation
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === "basic" &&
          !networkResponse.redirected
        ) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        // When disconnected / offline, retrieve from cache
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }

        // If navigating to an HTML route while offline, fallback to root or capture
        if (request.mode === "navigate") {
          const samePage = await caches.match(request, { ignoreSearch: true });
          if (samePage) return samePage;
          const fallback = (await caches.match("/capture")) || (await caches.match("/login"));
          if (fallback) return fallback;
        }

        return new Response("Offline mode: content not cached yet.", {
          status: 503,
          statusText: "Service Unavailable",
          headers: new Headers({ "Content-Type": "text/plain" }),
        });
      }),
  );
});

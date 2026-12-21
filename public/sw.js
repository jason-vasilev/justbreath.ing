// Cache policy. GitHub Pages sends every file with a 10-minute cache and
// allows no custom headers, so this worker decides instead:
// - The page: from the network, past the browser's own cache, so a deploy
//   shows at once; the cached copy when offline, or when the network takes
//   longer than NAV_TIMEOUT (it still updates the cache in the background).
// - /assets/: cache first. Vite puts a content hash in each name, so a
//   file never changes; a new build has new names.
// - Sounds and icons: from the cache at once, refreshed in the background.
// The build replaces VERSION with a hash of the page (vite.config.ts), so
// each deploy starts a new cache and the old one, with its old assets, is
// deleted.
const VERSION = "dev";
const CACHE = `jb-${VERSION}`;
const NAV_TIMEOUT = 3000;

// Cache the page and the files it loads now, so the app works offline from
// the first visit, not only from the second
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then(async (c) => {
        const res = await fetch("/", { cache: "no-cache" });
        if (!res.ok) throw new Error(`Precache: / answered ${res.status}`);
        const html = await res.clone().text();
        // Quoted or not; addAll rejects a list with the same URL twice
        const found = html.matchAll(/(?:src|href)=["']?(\/assets\/[^"'\s>]+)/g);
        const assets = [...new Set([...found].map((m) => m[1]))];
        // The assets first: a page without its script would be a blank app.
        // A failure fails the install, so the old worker and cache stay and
        // the browser tries again on a later visit.
        await c.addAll(assets);
        await c.put("/", res);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Store a good response, as part of the event so the worker is not stopped
// before the write ends. A full storage quota is not an error worth showing.
const put = (e, key, res) => {
  if (res.ok) {
    const copy = res.clone();
    e.waitUntil(
      caches
        .open(CACHE)
        .then((c) => c.put(key, copy))
        .catch(() => {}),
    );
  }
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Only this site's own GET requests; the page view counter goes straight out
  if (req.method !== "GET" || url.origin !== location.origin) return;

  if (req.mode === "navigate") {
    // One copy per page, whatever its query string (?utm_source=...)
    const key = url.origin + url.pathname;
    const network = fetch(req, { cache: "no-cache" }).then((res) => put(e, key, res));
    e.waitUntil(network.catch(() => {}));
    // Offline, a page never cached gets the app's page ("/") instead
    const offline = () => caches.match(key).then((r) => r || caches.match("/"));
    e.respondWith(
      caches.match(key).then((cached) => {
        // Not cached at this URL: wait for the network, however slow
        if (!cached) return network.catch(offline);
        const late = new Promise((r) => setTimeout(() => r(cached), NAV_TIMEOUT));
        return Promise.race([network, late]).catch(offline);
      }),
    );
  } else if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => put(e, req, res))),
    );
  } else if (/\.(m4a|svg)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const fresh = fetch(req).then((res) => put(e, req, res));
        if (hit) {
          e.waitUntil(fresh.catch(() => {}));
          return hit;
        }
        return fresh;
      }),
    );
  }
});

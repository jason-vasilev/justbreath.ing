// Cache policy. GitHub Pages sends every file with a 10-minute cache and
// allows no custom headers, so this worker decides instead:
// - The page: network first, so a deploy shows at once; the cached copy
//   when offline.
// - /assets/: cache first. Vite puts a content hash in each name, so a
//   file never changes; a new build has new names.
// - Sounds and icons: from the cache at once, refreshed in the background.
// Raise VERSION to drop every cached file.
const VERSION = 1;
const CACHE = `jb-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());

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

const put = (req, res) => {
  if (res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Only this site's own GET requests; the page view counter goes straight out
  if (req.method !== "GET" || url.origin !== location.origin) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => put(req, res))
        .catch(() => caches.match(req).then((r) => r || caches.match("/"))),
    );
  } else if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => put(req, res))),
    );
  } else if (/\.(wav|svg)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const fresh = fetch(req).then((res) => put(req, res));
        if (hit) {
          e.waitUntil(fresh.catch(() => {}));
          return hit;
        }
        return fresh;
      }),
    );
  }
});

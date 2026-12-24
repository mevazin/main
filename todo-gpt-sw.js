// Service worker for todo-gpt.html only (registered with scope "./todo-gpt.html").
// It keeps its own cache and never touches other caches; the page's tasks live in localStorage, not here.
// Note: mevazin's sw.js deletes every cache but its own when it updates, so the page asks this worker to
// re-cache on each online visit ("recache" message) and fetches refresh the copy as well.
const CACHE = "todo-gpt-v1";
const FILES = ["todo-gpt.html", "todo-gpt.webmanifest", "todo-gpt-icon.png"];

const fill = () => caches.open(CACHE).then(c => c.addAll(FILES));

self.addEventListener("install", e => { e.waitUntil(fill()); self.skipWaiting(); });

self.addEventListener("activate", e => {
  // Only older versions of this worker's own cache are removed.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("todo-gpt-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("message", e => { if (e.data === "recache") e.waitUntil(fill().catch(() => {})); });

// Network first so a new version shows at once; the cached copy when offline.
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const name = url.pathname.split("/").pop();
  const isPage = req.mode === "navigate";
  if (!isPage && !FILES.includes(name)) return;
  const key = isPage ? "todo-gpt.html" : name;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(key)).then(hit => hit || Response.error()))
  );
});

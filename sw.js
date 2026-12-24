// Service worker: makes the app installable, keeps a fallback copy for
// offline use, and shows athan notifications (and future web push).
const CACHE = "todo-app-v4";
const SHELL = ["./", "index.html", "yol.html", "supabase.min.js", "manifest.webmanifest", "privacy.html", "icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) =>
    // One by one: a single missing file must not leave the app without an offline copy.
    Promise.all(SHELL.map((u) => c.add(u).catch((e) => console.warn("Not cached:", u, e))))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("todo-app-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, so a new version is always picked up; cache only when offline.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      // The Yol tab asks for yol.html?embed=1: match without the query. The app itself is the
      // fallback only for whole pages, never inside a frame or in place of another file.
      .catch(() => caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true })).then((hit) =>
        hit || (req.mode === "navigate" && req.destination === "document" ? caches.match("index.html") : Response.error())))
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { title: event.data && event.data.text() }; }
  event.waitUntil(
    self.registration.showNotification(data.title || "Athan", {
      body: data.body || "",
      tag: data.tag || data.title || "athan",
      icon: "icons/icon-192.png",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) return c.focus();
      return self.clients.openWindow("./");
    })
  );
});

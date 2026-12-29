// Sift service worker: notifications, and the app shell when the connection is weak.
// Network first, so a new version arrives right away.
const CACHE = "shortlist-v52";
const SHELL = ["/", "/app.css", "/app.js", "/logic.js", "/offline.js", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon.svg", "/fonts/bricolage-latin.woff2", "/fonts/plex-mono-500.woff2", "/vendor/leaflet.js", "/vendor/leaflet.css"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== "sift-copy").map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // A sleeping laptop may not answer at all, and Tailscale answers 502 when Sift is not running: use the kept app then.
  const fresh = fetch(e.request).then(r => {
    if (r.status >= 502) throw new Error("gateway");
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  });
  const slow = new Promise((_, no) => setTimeout(() => no(new Error("slow")), 4000));
  e.respondWith(Promise.race([fresh, slow]).catch(async () =>
    await caches.match(e.request, { ignoreSearch: true }) || (e.request.mode === "navigate" && await caches.match("/")) || fresh));
});

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Sift", body: e.data?.text() || "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Sift", {
    body: d.body || "", tag: d.tag, data: { url: d.url || "/" }, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png",
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", self.location.origin).href;
  if (new URL(url).origin !== self.location.origin) return e.waitUntil(self.clients.openWindow(url));  // the posting itself
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).origin === self.location.origin);
    if (open) { open.navigate(url).catch(() => {}); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});

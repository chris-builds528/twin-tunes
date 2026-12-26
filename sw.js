// Keeps the app and song list on the phone so it opens with a weak signal or none.
// Change the number whenever index.html, style.css, app.js, message.js or an icon changes.
const VERSION = 3;
const SHELL = "family-music-app-" + VERSION, DATA = "family-music-data";
const FILES = ["./", "style.css", "message.js", "app.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
const LISTS = ["data/people.json", "data/songs-chris.json", "data/suggestions-chris.json"];

self.addEventListener("install", e => e.waitUntil((async () => {
  await (await caches.open(SHELL)).addAll(FILES.map(f => new Request(f, { cache: "reload" })));
  await (await caches.open(DATA)).addAll(LISTS.map(f => new Request(f, { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("family-music-app-") && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (!url.pathname.includes("/data/")) {
    e.respondWith(caches.open(SHELL).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
    return;
  }
  // Song lists: use the saved copy at once, and fetch a newer one for next time.
  e.respondWith((async () => {
    const cache = await caches.open(DATA), hit = await cache.match(e.request);
    const fresh = fetch(e.request.url, { cache: "no-cache" }).then(async r => { if (r.ok) await cache.put(e.request, r.clone()); return r; });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  })());
});
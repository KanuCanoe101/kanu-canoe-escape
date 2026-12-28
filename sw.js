// Service worker: keeps the game files on the device so the game opens without the internet
// after the first visit. Network first: when online, every file comes fresh from the site
// and the cache is updated. When offline, the cached copy is used.
const CACHE = "kanu-canoe-v1";
const FILES = [
  "./", "index.html", "game.js", "manifest.webmanifest", "favicon.png", "card.png",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "kanu_idle.png", "kanu_walk.png", "kanu_jump.png", "kanu_fall.png", "kanu_land.png", "kanu_hurt.png",
  "kanu_idle_side.png", "kanu_walk_side.png", "kanu_jump_side.png", "kanu_fall_side.png",
  "kanu_land_side.png", "kanu_hurt_side.png", "kanu_big_pixel.png",
  "boss_slime_king.png", "boss_boulder_golem.png", "boss_storm_owl.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true })
          .then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : null))
          .then((hit) => hit || Response.error())
      )
  );
});

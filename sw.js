/* 에이전트 협업 빌딩 — 정적 웹 배포판 서비스 워커
   목적: ① 홈 화면 아이콘으로 전체화면 실행 ② 전파가 약할 때 마지막 화면이라도 뜨게
   원칙: 화면·스크립트는 네트워크 먼저 → 실패하면 저장본. 이미지·아이콘은 저장본 먼저. */
const CACHE = "collab-building-web-v1";
const ASSETS = [
  "./", "index.html", "locked.js", "static.js", "manifest.json",
  "building-v3.jpg",
  "avatar-pepper.png", "avatar-muse.png", "avatar-gemini.png", "avatar-duet.png",
  "avatar-grok.png", "avatar-dots.png", "avatar-lounge.png",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map((url) =>
      cache.add(new Request(url, { cache: "reload" })).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put(req, fresh.clone()).catch(() => null);
        return fresh;
      } catch (e) {
        const cache = await caches.open(CACHE);
        return (await cache.match(req)) || (await cache.match("index.html")) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) {
      fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); }).catch(() => null);
      return hit;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone()).catch(() => null);
      return res;
    } catch (e) { return Response.error(); }
  })());
});

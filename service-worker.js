const appScope = new URL(self.registration.scope);
const scopeKey = appScope.pathname.replace(/[^a-z0-9_-]/gi, "_");
const cachePrefix = `teacher-exam-lab-${scopeKey}-`;
const cacheVersion = "v31";
const cacheName = `${cachePrefix}${cacheVersion}`;
const shellPaths = [
  "index.html",
  "offline.html",
  "manifest.webmanifest",
  "css/styles.css",
  "css/dock.css",
  "js/app.js",
  "js/DockNavigation.js",
  "js/icons.js",
  "js/navigationConfig.js",
  "js/profileImageStore.js",
  "js/questions.js",
  "js/dataService.js",
  "js/pwa.js",
  "js/storage.js",
  "js/vocabEngine.js",
  "js/adaptiveEngine.js",
  "js/cefrVocabulary.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png"
];
const shellUrls = shellPaths.map(path => new URL(path, appScope).href);
const indexUrl = new URL("index.html", appScope).href;
const offlineUrl = new URL("offline.html", appScope).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      const requests = shellUrls.map(url => new Request(url, {cache: "reload"}));
      await cache.addAll(requests);
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "ACTIVATE_UPDATE") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (request.method !== "GET" ||
      requestUrl.origin !== appScope.origin ||
      !requestUrl.pathname.startsWith(appScope.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (request.mode === "navigate") {
      const cachedPage = await cache.match(request) || await cache.match(indexUrl);
      if (cachedPage) return cachedPage;
      try {
        return await fetch(request);
      } catch {
        return await cache.match(offlineUrl) || new Response("Offline", {status: 503});
      }
    }

    return await cache.match(request) || fetch(request);
  })());
});

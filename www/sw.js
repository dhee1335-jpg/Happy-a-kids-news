/* 어린이신문 뉴뉴 · 서비스워커 (PWA 오프라인 캐시)
 * - 설치할 때 앱 껍데기와 오늘 호 그림·만화를 미리 캐시한다.
 * - data/issues.json 은 "네트워크 먼저(Network-first)"로 받아 매일 새 호가 바로 반영되게 한다.
 * - 그 밖의 같은 주소 GET 요청은 "캐시 먼저, 없으면 네트워크" 방식으로 응답한다.
 * - 외부 원문 링크(다른 도메인)는 건드리지 않는다.
 * - 기사를 새로 발행해 www 폴더를 바꿀 때는 CACHE_VERSION 을 올려 주면 옛 캐시가 지워진다.
 */
var CACHE_VERSION = 'happya-kids-news-2026-12-25-contact2';

var PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './privacy.html',
  './contact.html',
  './data/issues.json',
  './images/icon-192.png',
  './images/icon-512.png',
  './images/icon-maskable-512.png',
  './images/apple-touch-icon.png',
  './images/favicon-48.png',
  './images/2026-12-25-science.png',
  './images/2026-12-25-culture.png',
  './images/2026-12-25-society.png',
  './images/2026-12-25-economy.png',
  './images/2026-12-25-comic.png',
  './images/2026-12-25-book.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(function (cache) { return cache.addAll(PRECACHE_URLS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (key) { return key !== CACHE_VERSION; }).map(function (key) {
          return caches.delete(key);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  var isIssuesData = /\/data\/issues\.json$/.test(url.pathname);

  event.respondWith((async function () {
    /* 신문 데이터는 매일 아침 새 호가 올라오므로, 온라인일 때는 항상 네트워크 최신본을 먼저 받는다.
       (네트워크가 없을 때만 캐시된 지난 호 데이터를 보여 준다.) */
    if (isIssuesData) {
      try {
        var fresh = await fetch(request, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          var dataCache = await caches.open(CACHE_VERSION);
          dataCache.put(new Request(url.origin + url.pathname), fresh.clone());
          return fresh;
        }
        if (fresh) return fresh;
      } catch (err) {
        /* 오프라인: 아래 캐시로 넘어간다. */
      }
      var cachedData = await caches.match(request, { ignoreSearch: true });
      if (!cachedData) cachedData = await caches.match('./data/issues.json');
      if (cachedData) return cachedData;
      return new Response('오프라인 상태예요. 인터넷에 연결되면 다시 열어 주세요.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }

    var cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;

    try {
      var response = await fetch(request);
      if (response && response.ok) {
        var cache = await caches.open(CACHE_VERSION);
        cache.put(request, response.clone());
      }
      return response;
    } catch (err) {
      if (request.mode === 'navigate') {
        var fallback = await caches.match('./index.html');
        if (fallback) return fallback;
      }
      return new Response('오프라인 상태예요. 인터넷에 연결되면 다시 열어 주세요.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});

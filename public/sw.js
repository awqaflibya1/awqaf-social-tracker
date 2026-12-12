// عامل الخدمة: يجعل اللوحة قابلة للتثبيت كتطبيق، ويحفظ ملفات الواجهة لتفتح بسرعة.
// البيانات (/api) لا تُحفظ أبداً، تُجلب دائماً من الخادم.
const CACHE = 'awqaf-v4';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/icons/app-round-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // ملفات Next الثابتة لا تتغير (أسماؤها فيها بصمة)، فنقدّمها من الذاكرة أولاً.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  // الصفحات: من الشبكة أولاً، وعند انقطاع الإنترنت نعرض آخر نسخة محفوظة.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('/', copy)); }
      return res;
    }).catch(() => caches.match('/')));
  }
});

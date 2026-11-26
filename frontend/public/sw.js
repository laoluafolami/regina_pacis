self.addEventListener('install', (event) => {
  event.waitUntil(caches.open('regina-pacis-v1').then((cache) => cache.addAll(['/'])))
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  if (event.request.url.includes('/api/')) return
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request).then((r) => r || caches.match('/'))),
  )
})

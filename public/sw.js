const CACHE_NAME = 'matchanotes-pwa-v3'
const PRECACHE_URLS = ['/', '/index.html', '/manifest.json', '/icon.png', '/favicon.png']

/**
 * Extracts built Vite asset paths (/assets/...) referenced in index.html so the
 * full app bundle is precached on first install — enabling immediate offline launch.
 */
async function precacheAppShell(cache) {
  await cache.addAll(PRECACHE_URLS)
  try {
    const res = await fetch('/index.html', { cache: 'no-store' })
    if (!res.ok) return
    const html = await res.text()
    const assetMatches = html.match(/(?:src|href)="(\/assets\/[^"]+)"/g) || []
    const assetUrls = Array.from(
      new Set(
        assetMatches
          .map((m) => m.match(/"(\/assets\/[^"]+)"/)?.[1])
          .filter(Boolean)
      )
    )
    if (assetUrls.length > 0) {
      await Promise.allSettled(assetUrls.map((url) => cache.add(url)))
    }
  } catch {
    // Offline during install or dev server; runtime caching will handle remaining assets
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => precacheAppShell(cache))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Never cache Supabase API or auth/storage calls (handled by IndexedDB offline sync)
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('supabase.in') ||
    url.pathname.startsWith('/rest/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/storage/')
  ) {
    return
  }

  // Navigation requests: network-first with cached index.html fallback for offline launch
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy))
          }
          return response
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    )
    return
  }

  // Cache Google Fonts stylesheets & font files for crisp offline typography
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && (response.status === 200 || response.type === 'opaque')) {
              const copy = response.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
            }
            return response
          })
          .catch(() => cached)

        return cached || networkFetch
      })
    )
    return
  }

  // Same-origin static assets (JS, CSS, images, icons): cache-first with background refresh
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
            }
            return response
          })
          .catch(() => cached)

        return cached || networkFetch
      })
    )
  }
})

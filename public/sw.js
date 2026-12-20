// Service worker Watermark PM: hanya untuk push notifikasi.
// Tidak ada handler fetch, jadi halaman dan data tidak pernah disimpan offline.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data ? event.data.text() : '' } }
  const title = data.title || 'Watermark PM'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    tag: data.tag || undefined,
    data: { url: data.url || '/dashboard' },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/dashboard', self.location.origin)
  if (target.origin !== self.location.origin) return
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if (new URL(w.url).origin !== self.location.origin) continue
      try {
        await w.focus()
        if ('navigate' in w) await w.navigate(target.href)
        return
      } catch { /* jendela belum dikendalikan service worker ini: buka jendela baru */ }
    }
    await self.clients.openWindow(target.href)
  })())
})

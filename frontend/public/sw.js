/* AgriMart Web Push service worker.
   Handles push events from the backend dispatcher and deep-links clicks to
   the in-app location carried in the payload. */
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'AgriMart', body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'AgriMart update'
  const options = {
    body: data.body || '',
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-192.png',
    tag: data.tag || 'agrimart-notification',
    data: { url: data.url || data.link || '/notifications' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data && event.notification.data.url) || '/notifications'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client) client.navigate(target)
          return
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target)
    }),
  )
})

self.addEventListener('pushsubscriptionchange', (event) => {
  const key = event.oldSubscription && event.oldSubscription.options
    ? event.oldSubscription.options.applicationServerKey
    : null
  event.waitUntil(
    (async () => {
      try {
        const subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        })
        // The new endpoint is picked up by the app on next load via
        // subscribeToPush(); log it here for debugging in dev tools.
        console.info('Push subscription rotated:', subscription && subscription.endpoint)
      } catch {
        // Subscription rotation is best-effort; the user can re-enable push.
      }
    })(),
  )
})

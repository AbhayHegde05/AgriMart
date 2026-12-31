// Browser Web Push helpers: service-worker registration and subscription
// management. The backend stores subscriptions (POST /notifications/
// push-subscriptions) and sends via VAPID; the worker in public/sw.js shows
// the notification. Everything no-ops when push is unsupported/unconfigured.

export function isPushSupported(nav) {
  const navigatorObj = nav || (typeof navigator !== 'undefined' ? navigator : null)
  const win = typeof window !== 'undefined' ? window : null
  return Boolean(
    navigatorObj &&
    win &&
    'serviceWorker' in navigatorObj &&
    'PushManager' in win &&
    'Notification' in win,
  )
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const decode = typeof atob === 'function'
    ? atob
    : (text) => Buffer.from(text, 'base64').toString('binary')
  const rawData = decode(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i)
  return outputArray
}

export async function registerServiceWorker() {
  if (!isPushSupported() || typeof navigator === 'undefined') return null
  try {
    return await navigator.serviceWorker.register('/sw.js')
  } catch {
    return null
  }
}

export async function subscribeToPush({ vapidPublicKey, saveSubscription } = {}) {
  if (!isPushSupported() || !vapidPublicKey) return null
  const permission = await window.Notification.requestPermission()
  if (permission !== 'granted') return null
  const registration = await registerServiceWorker()
  if (!registration?.pushManager) return null
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  })
  const json = subscription.toJSON()
  const payload = {
    endpoint: subscription.endpoint,
    p256dh: json?.keys?.p256dh || '',
    auth: json?.keys?.auth || '',
    user_agent: navigator.userAgent,
  }
  if (typeof saveSubscription === 'function') await saveSubscription(payload)
  return payload
}

export async function unsubscribeFromPush({ removeSubscription } = {}) {
  if (!isPushSupported() || typeof navigator === 'undefined') return false
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager?.getSubscription()
    if (!subscription) return false
    if (typeof removeSubscription === 'function') await removeSubscription(subscription.endpoint)
    return Boolean(await subscription.unsubscribe())
  } catch {
    return false
  }
}

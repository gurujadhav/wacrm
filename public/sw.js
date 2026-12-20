/* wacrm service worker — Web Push for new customer messages.
 *
 * Registered from Settings → Browser notifications (see
 * src/lib/notifications/web-push-client.ts). The server encrypts a small
 * JSON payload per subscribed browser (src/lib/notifications/
 * push-dispatch.ts); this worker shows it as a notification, so alerts
 * arrive even when every wacrm tab is closed.
 *
 * Plain JS, no build step: Next serves /public as-is at the site root,
 * which gives the worker scope "/".
 */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function viewingConversation(clientUrl, conversationId) {
  if (!conversationId) return false
  try {
    const url = new URL(clientUrl)
    return url.pathname.replace(/\/+$/, '') === '/inbox' &&
      url.searchParams.get('c') === conversationId
  } catch {
    return false
  }
}

function sameOriginPath(path) {
  try {
    const url = new URL(path || '/inbox', self.location.origin)
    return url.origin === self.location.origin ? url.href : self.location.origin + '/inbox'
  } catch {
    return self.location.origin + '/inbox'
  }
}

self.addEventListener('push', (event) => {
  let data = {}
  if (event.data) {
    try {
      data = event.data.json()
    } catch {
      data = { body: event.data.text() }
    }
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // Same rule as the in-tab alerts: stay quiet when a visible tab
    // already has this conversation open — the thread is the alert.
    const watching = windows.some((c) =>
      c.visibilityState === 'visible' && viewingConversation(c.url, data.conversationId))
    if (watching) return

    await self.registration.showNotification(data.title || 'New message', {
      body: data.body || '',
      // One alert per conversation; a newer message replaces the older
      // one and alerts again.
      tag: data.tag || data.conversationId || 'wacrm-message',
      renotify: Boolean(data.tag || data.conversationId),
      icon: '/icon',
      badge: '/icon',
      data: { url: sameOriginPath(data.url) },
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data && event.notification.data.url) ||
    self.location.origin + '/inbox'

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue
      await client.focus()
      if ('navigate' in client) {
        try {
          await client.navigate(target)
        } catch {
          // An uncontrolled client can't be navigated; focusing it is enough.
        }
      }
      return
    }
    await self.clients.openWindow(target)
  })())
})

// The browser can rotate a subscription on its own (expiry, key
// change). Re-subscribe with the same server key and tell the server,
// so the device keeps getting alerts without a visit to Settings.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const old = event.oldSubscription
    const key = old && old.options && old.options.applicationServerKey
    if (!key) return
    const sub = event.newSubscription ||
      await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    await fetch('/api/push/subscriptions', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub.toJSON()),
    })
    if (old && old.endpoint !== sub.endpoint) {
      await fetch('/api/push/subscriptions', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: old.endpoint }),
      })
    }
  })().catch(() => {}))
})

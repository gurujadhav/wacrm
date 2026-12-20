/**
 * Browser side of Web Push: registers public/sw.js, subscribes this
 * browser with the server's VAPID key, and saves the subscription via
 * /api/push/subscriptions. All functions are SSR-guarded.
 *
 * The outcome is kept in localStorage (device-scoped, like the
 * notifications opt-in itself) so the Settings card can show it and the
 * in-tab listener knows push already covers this device.
 */

/** localStorage key holding the last outcome for this device. */
export const WEB_PUSH_STORAGE_KEY = 'wacrm:web-push'
export const WEB_PUSH_CHANGE_EVENT = 'wacrm:web-push-change'

export type WebPushStatus =
  | 'off'
  | 'pending'
  | 'active'
  | 'server-off'
  | 'unsupported'
  | 'failed'

const STATUSES: readonly WebPushStatus[] = [
  'off',
  'pending',
  'active',
  'server-off',
  'unsupported',
  'failed',
]

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function readWebPushStatus(): WebPushStatus {
  if (typeof window === 'undefined') return 'off'
  try {
    const value = window.localStorage.getItem(WEB_PUSH_STORAGE_KEY)
    return STATUSES.includes(value as WebPushStatus) ? (value as WebPushStatus) : 'off'
  } catch {
    return 'off'
  }
}

function writeWebPushStatus(status: WebPushStatus): void {
  if (typeof window === 'undefined') return
  try {
    if (status === 'off') window.localStorage.removeItem(WEB_PUSH_STORAGE_KEY)
    else window.localStorage.setItem(WEB_PUSH_STORAGE_KEY, status)
  } catch {
    // Best-effort, like the opt-in itself.
  }
  window.dispatchEvent(new Event(WEB_PUSH_CHANGE_EVENT))
}

/** Shaped for `useSyncExternalStore`. */
export function subscribeWebPushStatus(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === WEB_PUSH_STORAGE_KEY) onChange()
  }
  window.addEventListener(WEB_PUSH_CHANGE_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(WEB_PUSH_CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** base64url → bytes, for `applicationServerKey`. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const base64 = padded + '='.repeat((4 - (padded.length % 4)) % 4)
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false
  const left = new Uint8Array(a)
  if (left.length !== b.length) return false
  return left.every((byte, i) => byte === b[i])
}

let inFlight: Promise<WebPushStatus> | null = null

/**
 * Make sure this browser is subscribed and the server has the current
 * subscription bound to the signed-in user. Idempotent and safe to call
 * on every dashboard load (concurrent calls share one run). Requires
 * notification permission to be granted already.
 */
export function enableWebPush(): Promise<WebPushStatus> {
  inFlight ??= runEnable().finally(() => {
    inFlight = null
  })
  return inFlight
}

async function runEnable(): Promise<WebPushStatus> {
  if (!isWebPushSupported()) {
    writeWebPushStatus('unsupported')
    return 'unsupported'
  }
  if (Notification.permission !== 'granted') {
    writeWebPushStatus('off')
    return 'off'
  }
  if (readWebPushStatus() !== 'active') writeWebPushStatus('pending')
  try {
    const cfgRes = await fetch('/api/push/subscriptions', { credentials: 'same-origin' })
    if (!cfgRes.ok) throw new Error(`config ${cfgRes.status}`)
    const cfg = (await cfgRes.json()) as { enabled: boolean; publicKey: string | null }
    if (!cfg.enabled || !cfg.publicKey) {
      writeWebPushStatus('server-off')
      return 'server-off'
    }
    const serverKey = base64UrlToBytes(cfg.publicKey)

    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    await navigator.serviceWorker.ready

    let subscription = await registration.pushManager.getSubscription()
    // Keys rotated on the server → the old subscription can't be used.
    if (subscription && !sameKey(subscription.options.applicationServerKey, serverKey)) {
      await subscription.unsubscribe().catch(() => false)
      subscription = null
    }
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: serverKey,
    })

    const saveRes = await fetch('/api/push/subscriptions', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(subscription.toJSON()),
    })
    if (!saveRes.ok) throw new Error(`save ${saveRes.status}`)
    writeWebPushStatus('active')
    return 'active'
  } catch (err) {
    console.error('[web-push] enabling failed:', err)
    writeWebPushStatus('failed')
    return 'failed'
  }
}

/**
 * Unsubscribe this browser and remove it server-side. Called when the
 * toggle goes off and on sign-out (so a signed-out browser stops
 * receiving message previews). Never throws.
 */
export async function disableWebPush(): Promise<void> {
  try {
    if (!isWebPushSupported()) return
    const registration = await navigator.serviceWorker.getRegistration('/')
    const subscription = await registration?.pushManager.getSubscription()
    if (subscription) {
      await fetch('/api/push/subscriptions', {
        method: 'DELETE',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }).catch(() => undefined)
      await subscription.unsubscribe().catch(() => false)
    }
  } catch (err) {
    console.error('[web-push] disabling failed:', err)
  } finally {
    writeWebPushStatus('off')
  }
}

/**
 * Remove every browser of the signed-in user from the server, then this
 * one locally. For "Sign out everywhere". Never throws.
 */
export async function disableWebPushEverywhere(): Promise<void> {
  try {
    await fetch('/api/push/subscriptions', {
      method: 'DELETE',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    })
  } catch {
    // Best-effort.
  }
  await disableWebPush()
}

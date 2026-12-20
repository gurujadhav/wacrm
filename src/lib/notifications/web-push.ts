import {
  createCipheriv,
  createECDH,
  createHash,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto'

/**
 * Minimal Web Push sender (RFC 8030 delivery, RFC 8291 `aes128gcm`
 * payload encryption, RFC 8292 VAPID). Server-only — it uses
 * `node:crypto`. Written in-house instead of pulling in the `web-push`
 * package: the whole protocol is a handful of HKDF / ECDH / AES-GCM
 * calls that Node already ships, and the receiver side is exercised in
 * web-push.test.ts by decrypting what this module produces.
 *
 * Configure with three env vars (see .env.example):
 *   VAPID_PUBLIC_KEY   base64url, 65-byte uncompressed P-256 point
 *   VAPID_PRIVATE_KEY  base64url, 32-byte P-256 private scalar
 *   VAPID_SUBJECT      mailto: address or https: URL push services can
 *                      contact about abuse
 * Generate a pair with `npm run push:vapid-keys`.
 */

export interface PushTarget {
  endpoint: string
  /** base64url client public key (65-byte uncompressed P-256 point). */
  p256dh: string
  /** base64url 16-byte client auth secret. */
  auth: string
}

export interface VapidConfig {
  publicKey: string
  privateKey: string
  subject: string
}

export interface PushSendOptions {
  /** Seconds the push service may hold an undelivered message. */
  ttl?: number
  urgency?: 'very-low' | 'low' | 'normal' | 'high'
  /**
   * Collapse key: a newer pending message with the same topic replaces
   * an undelivered older one at the push service. Hashed to fit the
   * 32-char base64url limit.
   */
  topic?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

export interface PushSendResult {
  ok: boolean
  status: number
  /** The subscription is dead (404/410) and should be deleted. */
  gone: boolean
}

/**
 * How long a push service keeps a message for a browser it can't reach
 * (desktop Chrome fully closed, phone offline). It's shown when the
 * browser comes back, as long as it hasn't expired.
 */
export const DEFAULT_TTL_SECONDS = 3 * 24 * 60 * 60

/** Push services cap a message at 4096 bytes of ciphertext. */
export const MAX_PAYLOAD_BYTES = 3000
const RECORD_SIZE = 4096

export function base64UrlEncode(buf: Uint8Array): string {
  return Buffer.from(buf).toString('base64url')
}

export function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, 'base64url')
}

/**
 * Push service hosts we are willing to POST to. The endpoint URL comes
 * from the browser, so without this a signed-in member could point the
 * server at an internal address. Covers Chrome/Edge(Chromium)/Opera/
 * Brave/Samsung (FCM), Firefox (Mozilla autopush), Safari (Apple) and
 * legacy Edge (WNS).
 */
const PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
]

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  if (url.username || url.password) return false
  if (url.port && url.port !== '443') return false
  const host = url.hostname.toLowerCase()
  return PUSH_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  )
}

/** Shape check for the keys a browser's PushSubscription hands us. */
export function isValidSubscriptionKeys(p256dh: unknown, auth: unknown): boolean {
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return false
  if (!/^[A-Za-z0-9_-]+=*$/.test(p256dh) || !/^[A-Za-z0-9_-]+=*$/.test(auth)) {
    return false
  }
  const pub = base64UrlDecode(p256dh)
  const secret = base64UrlDecode(auth)
  return pub.length === 65 && pub[0] === 0x04 && secret.length === 16
}

/** Reads the VAPID env vars. Null (push off) when any is missing or malformed. */
export function readVapidConfig(env: NodeJS.ProcessEnv = process.env): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = env.VAPID_PRIVATE_KEY?.trim()
  const subject = env.VAPID_SUBJECT?.trim()
  if (!publicKey || !privateKey || !subject) return null
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null
  const pub = base64UrlDecode(publicKey)
  const priv = base64UrlDecode(privateKey)
  if (pub.length !== 65 || pub[0] !== 0x04 || priv.length !== 32) return null
  return { publicKey, privateKey, subject }
}

function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Buffer {
  return Buffer.from(hkdfSync('sha256', ikm, salt, info, length))
}

/**
 * RFC 8291 encryption of one push message into a single aes128gcm
 * record. `salt` and `serverPrivateKey` are only injectable so tests
 * can be deterministic; production always uses fresh random values.
 */
export function encryptPushPayload(
  payload: Uint8Array,
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  testing?: { salt?: Uint8Array; serverPrivateKey?: Uint8Array }
): Buffer {
  if (payload.length > MAX_PAYLOAD_BYTES) {
    throw new Error(`push payload too large (${payload.length} bytes)`)
  }
  const uaPublic = base64UrlDecode(target.p256dh)
  const authSecret = base64UrlDecode(target.auth)

  const ecdh = createECDH('prime256v1')
  if (testing?.serverPrivateKey) ecdh.setPrivateKey(Buffer.from(testing.serverPrivateKey))
  else ecdh.generateKeys()
  const asPublic = ecdh.getPublicKey()
  const ecdhSecret = ecdh.computeSecret(uaPublic)

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic])
  const ikm = hkdf(authSecret, ecdhSecret, keyInfo, 32)

  const salt = testing?.salt ? Buffer.from(testing.salt) : randomBytes(16)
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12)

  // 0x02 = padding delimiter for the last (and only) record.
  const plaintext = Buffer.concat([Buffer.from(payload), Buffer.from([0x02])])
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])

  const header = Buffer.alloc(16 + 4 + 1)
  salt.copy(header, 0)
  header.writeUInt32BE(RECORD_SIZE, 16)
  header.writeUInt8(asPublic.length, 20)
  return Buffer.concat([header, asPublic, ciphertext])
}

/** RFC 8292 VAPID JWT (ES256) for one push service origin. */
export function createVapidJwt(
  audience: string,
  vapid: VapidConfig,
  nowSeconds = Math.floor(Date.now() / 1000)
): string {
  const pub = base64UrlDecode(vapid.publicKey)
  const key = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: vapid.privateKey.replace(/=+$/, ''),
      x: base64UrlEncode(pub.subarray(1, 33)),
      y: base64UrlEncode(pub.subarray(33, 65)),
    },
    format: 'jwk',
  })
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = base64UrlEncode(
    Buffer.from(
      JSON.stringify({ aud: audience, exp: nowSeconds + 12 * 60 * 60, sub: vapid.subject })
    )
  )
  const signingInput = `${header}.${claims}`
  const signature = sign('sha256', Buffer.from(signingInput), {
    key,
    dsaEncoding: 'ieee-p1363',
  })
  return `${signingInput}.${base64UrlEncode(signature)}`
}

export function topicFor(value: string): string {
  return createHash('sha256').update(value).digest('base64url').slice(0, 32)
}

/** Encrypt + POST one message. Never throws; network errors return ok=false. */
export async function sendWebPush(
  target: PushTarget,
  payload: string,
  vapid: VapidConfig,
  opts: PushSendOptions = {}
): Promise<PushSendResult> {
  if (!isAllowedPushEndpoint(target.endpoint)) {
    return { ok: false, status: 0, gone: true }
  }
  try {
    const body = encryptPushPayload(Buffer.from(payload, 'utf8'), target)
    const audience = new URL(target.endpoint).origin
    const headers: Record<string, string> = {
      Authorization: `vapid t=${createVapidJwt(audience, vapid)}, k=${vapid.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(opts.ttl ?? DEFAULT_TTL_SECONDS),
      Urgency: opts.urgency ?? 'high',
    }
    if (opts.topic) headers.Topic = topicFor(opts.topic)

    const res = await (opts.fetchImpl ?? fetch)(target.endpoint, {
      method: 'POST',
      headers,
      body: new Uint8Array(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    })
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      gone: res.status === 404 || res.status === 410,
    }
  } catch (err) {
    console.error('[web-push] send failed:', err instanceof Error ? err.message : err)
    return { ok: false, status: 0, gone: false }
  }
}

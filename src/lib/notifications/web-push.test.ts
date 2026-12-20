import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

import {
  base64UrlDecode,
  base64UrlEncode,
  createVapidJwt,
  encryptPushPayload,
  isAllowedPushEndpoint,
  isValidSubscriptionKeys,
  readVapidConfig,
  sendWebPush,
  topicFor,
  type VapidConfig,
} from './web-push'

// RFC 8291 Appendix A test vector.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

function makeVapid(): VapidConfig {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwkPub = publicKey.export({ format: 'jwk' })
  const jwkPriv = privateKey.export({ format: 'jwk' })
  const raw = Buffer.concat([
    Buffer.from([0x04]),
    base64UrlDecode(jwkPub.x!),
    base64UrlDecode(jwkPub.y!),
  ])
  return {
    publicKey: base64UrlEncode(raw),
    privateKey: jwkPriv.d!,
    subject: 'mailto:ops@example.com',
  }
}

describe('encryptPushPayload', () => {
  it('matches the RFC 8291 test vector byte for byte', () => {
    const out = encryptPushPayload(
      Buffer.from(RFC.plaintext),
      { p256dh: RFC.uaPublic, auth: RFC.auth },
      { salt: base64UrlDecode(RFC.salt), serverPrivateKey: base64UrlDecode(RFC.asPrivate) }
    )
    expect(out.toString('base64url')).toBe(RFC.body)
  })

  it('uses a fresh salt and key per message', () => {
    const a = encryptPushPayload(Buffer.from('x'), { p256dh: RFC.uaPublic, auth: RFC.auth })
    const b = encryptPushPayload(Buffer.from('x'), { p256dh: RFC.uaPublic, auth: RFC.auth })
    expect(a.equals(b)).toBe(false)
    expect(a.readUInt32BE(16)).toBe(4096)
    expect(a[20]).toBe(65)
  })

  it('refuses payloads too big for one record', () => {
    expect(() =>
      encryptPushPayload(Buffer.alloc(5000), { p256dh: RFC.uaPublic, auth: RFC.auth })
    ).toThrow(/too large/)
  })
})

describe('createVapidJwt', () => {
  it('signs an ES256 token the public key verifies', () => {
    const vapid = makeVapid()
    const jwt = createVapidJwt('https://fcm.googleapis.com', vapid, 1_700_000_000)
    const [h, c, s] = jwt.split('.')
    expect(JSON.parse(base64UrlDecode(h).toString())).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(base64UrlDecode(c).toString())).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_700_000_000 + 12 * 3600,
      sub: 'mailto:ops@example.com',
    })
    const pub = base64UrlDecode(vapid.publicKey)
    const key = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: base64UrlEncode(pub.subarray(1, 33)),
        y: base64UrlEncode(pub.subarray(33)),
      },
      format: 'jwk',
    })
    const ok = verify(
      'sha256',
      Buffer.from(`${h}.${c}`),
      { key, dsaEncoding: 'ieee-p1363' },
      base64UrlDecode(s)
    )
    expect(ok).toBe(true)
  })
})

describe('isAllowedPushEndpoint', () => {
  it('accepts the real push services', () => {
    for (const url of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGuQ',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(true)
    }
  })

  it('rejects anything that could reach the internal network', () => {
    for (const url of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://169.254.169.254/latest',
      'https://localhost/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com.attacker.io/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'not a url',
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(false)
    }
  })
})

describe('isValidSubscriptionKeys', () => {
  it('checks lengths and the uncompressed point prefix', () => {
    expect(isValidSubscriptionKeys(RFC.uaPublic, RFC.auth)).toBe(true)
    expect(isValidSubscriptionKeys(RFC.uaPublic.slice(2), RFC.auth)).toBe(false)
    expect(isValidSubscriptionKeys(RFC.uaPublic, 'short')).toBe(false)
    expect(isValidSubscriptionKeys(123, RFC.auth)).toBe(false)
  })
})

describe('readVapidConfig', () => {
  it('is null unless all three vars are present and well-formed', () => {
    const v = makeVapid()
    const readVapid = (env: Record<string, string>) =>
      readVapidConfig(env as unknown as NodeJS.ProcessEnv)
    expect(readVapid({})).toBeNull()
    expect(
      readVapid({ VAPID_PUBLIC_KEY: v.publicKey, VAPID_PRIVATE_KEY: v.privateKey })
    ).toBeNull()
    expect(
      readVapid({
        VAPID_PUBLIC_KEY: v.publicKey,
        VAPID_PRIVATE_KEY: v.privateKey,
        VAPID_SUBJECT: 'ops@example.com',
      })
    ).toBeNull()
    expect(
      readVapid({
        VAPID_PUBLIC_KEY: v.publicKey,
        VAPID_PRIVATE_KEY: v.privateKey,
        VAPID_SUBJECT: v.subject,
      })
    ).toEqual(v)
  })
})

describe('sendWebPush', () => {
  const target = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    p256dh: RFC.uaPublic,
    auth: RFC.auth,
  }

  it('posts an encrypted body with VAPID auth headers', async () => {
    const vapid = makeVapid()
    const fetchImpl = vi.fn(async () => new Response(null, { status: 201 }))
    const res = await sendWebPush(target, '{"title":"Hi"}', vapid, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      topic: 'conv-1',
    })
    expect(res).toEqual({ ok: true, status: 201, gone: false })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(target.endpoint)
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toMatch(/^vapid t=[^.]+\.[^.]+\.[^,]+, k=/)
    expect(headers['Content-Encoding']).toBe('aes128gcm')
    expect(headers.Topic).toBe(topicFor('conv-1'))
    expect(headers.Topic).toHaveLength(32)
    expect(init.redirect).toBe('manual')
  })

  it('flags 404 and 410 as gone', async () => {
    const vapid = makeVapid()
    for (const status of [404, 410]) {
      const fetchImpl = vi.fn(async () => new Response(null, { status }))
      const res = await sendWebPush(target, '{}', vapid, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
      expect(res.gone).toBe(true)
    }
  })

  it('never calls a disallowed endpoint', async () => {
    const fetchImpl = vi.fn()
    const res = await sendWebPush(
      { ...target, endpoint: 'https://10.0.0.1/x' },
      '{}',
      makeVapid(),
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    )
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(res.gone).toBe(true)
  })

  it('returns ok=false instead of throwing on network errors', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNRESET')
    })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await sendWebPush(target, '{}', makeVapid(), {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(res).toEqual({ ok: false, status: 0, gone: false })
    spy.mockRestore()
  })
})

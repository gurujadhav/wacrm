import { beforeEach, describe, expect, it, vi } from 'vitest'

const ACCOUNT = '11111111-2222-3333-4444-555555555555'
const OTHER = '99999999-8888-7777-6666-555555555555'
const TEAMMATE = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const STRANGER = 'ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee'

const h = vi.hoisted(() => ({
  session: 'member' as 'member' | 'none',
  apiKeyAccount: null as string | null,
  signed: [] as { bucket: string; path: string; ttl: number }[],
  signError: false,
  removed: [] as { bucket: string; paths: string[] }[],
  removeError: false,
}))

vi.mock('@/lib/auth/account', () => ({
  getCurrentAccount: vi.fn(async () => {
    if (h.session === 'none') throw Object.assign(new Error('unauthorized'), { status: 401 })
    return { accountId: ACCOUNT, userId: TEAMMATE }
  }),
  toErrorResponse: vi.fn((err: { status?: number }) =>
    Response.json({ error: 'auth' }, { status: err.status ?? 500 }),
  ),
}))

vi.mock('@/lib/auth/api-context', () => ({
  requireApiKey: vi.fn(async () => {
    if (!h.apiKeyAccount) throw Object.assign(new Error('bad key'), { status: 401 })
    return { accountId: h.apiKeyAccount }
  }),
}))

vi.mock('@/lib/api/v1/respond', () => ({
  toApiErrorResponse: vi.fn((err: { status?: number }) =>
    Response.json({ error: 'api' }, { status: err.status ?? 500 }),
  ),
}))

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: () => {
      let userId = ''
      const builder = {
        select: () => builder,
        eq: (_col: string, value: string) => {
          userId = value
          return builder
        },
        maybeSingle: async () => ({
          data:
            userId === TEAMMATE
              ? { account_id: ACCOUNT }
              : userId === STRANGER
                ? { account_id: OTHER }
                : null,
          error: null,
        }),
      }
      return builder
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          h.removed.push({ bucket, paths })
          return { error: h.removeError ? { message: 'boom' } : null }
        },
        createSignedUrl: async (path: string, ttl: number) => {
          h.signed.push({ bucket, path, ttl })
          if (h.signError) return { data: null, error: { message: 'Object not found' } }
          return {
            data: { signedUrl: `https://abc.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=t` },
            error: null,
          }
        },
      }),
    },
  }),
}))

import { DELETE, GET } from './route'

function call(bucket: string, path: string[], headers: Record<string, string> = {}) {
  const request = new Request(`http://localhost/api/media/${bucket}/${path.join('/')}`, { headers })
  return GET(request, { params: Promise.resolve({ bucket, path }) })
}

beforeEach(() => {
  h.session = 'member'
  h.apiKeyAccount = null
  h.signed = []
  h.signError = false
  h.removed = []
  h.removeError = false
})

describe('GET /api/media/[bucket]/[...path]', () => {
  it('redirects a member to a short-lived signed URL for their account media', async () => {
    const res = await call('chat-media', [`account-${ACCOUNT}`, 'inbound', '1-a.jpg'])
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(
      `https://abc.supabase.co/storage/v1/object/sign/chat-media/account-${ACCOUNT}/inbound/1-a.jpg?token=t`,
    )
    expect(res.headers.get('cache-control')).toMatch(/^private/)
    expect(h.signed).toEqual([
      { bucket: 'chat-media', path: `account-${ACCOUNT}/inbound/1-a.jpg`, ttl: 15 * 60 },
    ])
  })

  it("lets a member read a teammate's avatar", async () => {
    const res = await call('avatars', [TEAMMATE, 'avatar-1.png'])
    expect(res.status).toBe(302)
  })

  it("refuses another account's media without signing it", async () => {
    const res = await call('chat-media', [`account-${OTHER}`, '1-a.jpg'])
    expect(res.status).toBe(404)
    expect(h.signed).toHaveLength(0)
  })

  it("refuses an avatar of a user in another account", async () => {
    const res = await call('avatars', [STRANGER, 'avatar-1.png'])
    expect(res.status).toBe(404)
    expect(h.signed).toHaveLength(0)
  })

  it.each([
    [[`account-${ACCOUNT}`, '..', `account-${OTHER}`, 'x.png']],
    [[`account-${ACCOUNT}`, '%2e%2e', `account-${OTHER}`, 'x.png']],
    [[`account-${ACCOUNT}`, `..%2faccount-${OTHER}%2fx.png`]],
  ])('refuses path traversal %j', async (path) => {
    const res = await call('chat-media', path)
    expect(res.status).toBe(404)
    expect(h.signed).toHaveLength(0)
  })

  it('refuses buckets outside the media set', async () => {
    const res = await call('secrets', [`account-${ACCOUNT}`, 'x.png'])
    expect(res.status).toBe(404)
  })

  it('returns 401 without a session', async () => {
    h.session = 'none'
    const res = await call('chat-media', [`account-${ACCOUNT}`, '1-a.jpg'])
    expect(res.status).toBe(401)
    expect(h.signed).toHaveLength(0)
  })

  it("authorizes API keys against the key's account", async () => {
    h.apiKeyAccount = ACCOUNT
    const ok = await call('chat-media', [`account-${ACCOUNT}`, '1-a.jpg'], {
      authorization: 'Bearer wacrm_live_x',
    })
    expect(ok.status).toBe(302)

    h.apiKeyAccount = OTHER
    const refused = await call('chat-media', [`account-${ACCOUNT}`, '1-a.jpg'], {
      authorization: 'Bearer wacrm_live_x',
    })
    expect(refused.status).toBe(404)
  })

  it('returns 404 when the object does not exist', async () => {
    h.signError = true
    const res = await call('chat-media', [`account-${ACCOUNT}`, 'gone.jpg'])
    expect(res.status).toBe(404)
  })
})

function del(bucket: string, path: string[]) {
  const request = new Request(`http://localhost/api/media/${bucket}/${path.join('/')}`, {
    method: 'DELETE',
  })
  return DELETE(request, { params: Promise.resolve({ bucket, path }) })
}

describe('DELETE /api/media/[bucket]/[...path]', () => {
  it("removes the caller's own account media", async () => {
    const res = await del('chat-media', [`account-${ACCOUNT}`, '1-a.jpg'])
    expect(res.status).toBe(204)
    expect(h.removed).toEqual([{ bucket: 'chat-media', paths: [`account-${ACCOUNT}/1-a.jpg`] }])
  })

  it("lets a user remove their own avatar but not a teammate's", async () => {
    expect((await del('avatars', [TEAMMATE, 'avatar-1.png'])).status).toBe(204)
    expect((await del('avatars', [STRANGER, 'avatar-1.png'])).status).toBe(404)
    expect(h.removed).toHaveLength(1)
  })

  it("refuses another account's media and traversal", async () => {
    expect((await del('chat-media', [`account-${OTHER}`, '1-a.jpg'])).status).toBe(404)
    expect((await del('chat-media', [`account-${ACCOUNT}`, '..', `account-${OTHER}`, 'x'])).status).toBe(404)
    expect(h.removed).toHaveLength(0)
  })

  it('reports a storage failure', async () => {
    h.removeError = true
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await del('chat-media', [`account-${ACCOUNT}`, '1-a.jpg'])).status).toBe(502)
    warn.mockRestore()
  })

  it('returns 401 without a session', async () => {
    h.session = 'none'
    expect((await del('chat-media', [`account-${ACCOUNT}`, '1-a.jpg'])).status).toBe(401)
    expect(h.removed).toHaveLength(0)
  })
})

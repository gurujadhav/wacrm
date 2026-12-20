import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

import { buildPushPayload, dispatchInboundPush } from './push-dispatch'
import type { VapidConfig } from './web-push'

const P256DH =
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'
const AUTH = 'BTBZMqHH6r4Tts7J_aSIgg'

// A real (throwaway) VAPID pair so the JWT signing path runs.
const VAPID: VapidConfig = {
  publicKey:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  privateKey: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  subject: 'mailto:ops@example.com',
}

const message = {
  id: 'msg-1',
  conversation_id: 'conv-1',
  sender_type: 'customer' as const,
  content_type: 'text' as const,
  content_text: 'Is the order ready?',
}

interface FakeDb {
  subs: { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }[]
  members: string[]
  deleted: string[][]
}

function fakeAdmin(db: FakeDb): SupabaseClient {
  return {
    from(table: string) {
      if (table === 'push_subscriptions') {
        return {
          select: () => ({
            eq: async () => ({ data: db.subs, error: null }),
          }),
          delete: () => ({
            in: async (_col: string, ids: string[]) => {
              db.deleted.push(ids)
              return { error: null }
            },
          }),
        }
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              in: async (_col: string, ids: string[]) => ({
                data: ids.filter((id) => db.members.includes(id)).map((user_id) => ({ user_id })),
                error: null,
              }),
            }),
          }),
        }
      }
      throw new Error(`unexpected table ${table}`)
    },
  } as unknown as SupabaseClient
}

const sub = (id: string, user_id: string) => ({
  id,
  user_id,
  endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
  p256dh: P256DH,
  auth: AUTH,
})

describe('buildPushPayload', () => {
  it('uses the contact name and deep-links to the conversation', () => {
    expect(buildPushPayload({ accountId: 'a', message, contact: { name: 'Ana' } })).toEqual({
      title: 'Ana',
      body: 'Is the order ready?',
      tag: 'conv-1',
      url: '/inbox?c=conv-1',
      conversationId: 'conv-1',
      messageId: 'msg-1',
    })
  })
})

describe('dispatchInboundPush', () => {
  it('does nothing without VAPID keys', async () => {
    const db: FakeDb = { subs: [sub('s1', 'u1')], members: ['u1'], deleted: [] }
    const fetchImpl = vi.fn()
    const res = await dispatchInboundPush(fakeAdmin(db), { accountId: 'a', message }, {
      vapid: null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(res).toEqual({ sent: 0, removed: 0 })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('skips agent messages', async () => {
    const db: FakeDb = { subs: [sub('s1', 'u1')], members: ['u1'], deleted: [] }
    const fetchImpl = vi.fn()
    await dispatchInboundPush(
      fakeAdmin(db),
      { accountId: 'a', message: { ...message, sender_type: 'agent' } },
      { vapid: VAPID, fetchImpl: fetchImpl as unknown as typeof fetch }
    )
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('pushes to current members and prunes dead or departed devices', async () => {
    const db: FakeDb = {
      subs: [sub('s1', 'u1'), sub('s2', 'u2'), sub('s3', 'u-left')],
      members: ['u1', 'u2'],
      deleted: [],
    }
    const fetchImpl = vi.fn(async (url: string) =>
      new Response(null, { status: url.endsWith('/s2') ? 410 : 201 })
    )
    const res = await dispatchInboundPush(fakeAdmin(db), { accountId: 'a', message }, {
      vapid: VAPID,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(res).toEqual({ sent: 1, removed: 2 })
    expect(db.deleted).toEqual([['s3', 's2']])
  })
})

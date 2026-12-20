import { NextResponse } from 'next/server'

import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { getT } from '@/lib/i18n/translate'
import {
  isAllowedPushEndpoint,
  isValidSubscriptionKeys,
  readVapidConfig,
} from '@/lib/notifications/web-push'

const t = getT('Api')

// Web Push subscriptions for the signed-in user's current browser.
//   GET    → { enabled, publicKey } — whether the server can send push
//            (VAPID keys set) and the key the browser subscribes with.
//   POST   → save { endpoint, keys: { p256dh, auth } } for this user +
//            account. Upsert on endpoint, so re-subscribing or another
//            user signing in on the same browser moves the row.
//   DELETE → remove { endpoint } (only the caller's own row), or
//            { all: true } to remove every browser of the caller (used
//            by "Sign out everywhere").
//
// Any member may subscribe: the in-tab alerts already reach every
// member who can read the account's messages. Writes go through the
// service role because the table has no RLS policies (migration 071).

export async function GET() {
  try {
    await getCurrentAccount()
  } catch (err) {
    return toErrorResponse(err)
  }
  const vapid = readVapidConfig()
  return NextResponse.json({ enabled: vapid !== null, publicKey: vapid?.publicKey ?? null })
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await getCurrentAccount()
  } catch (err) {
    return toErrorResponse(err)
  }
  if (!readVapidConfig()) {
    return NextResponse.json({ error: t('push.disabled') }, { status: 503 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: t('common.invalidJson') }, { status: 400 })
  }
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : ''
  const p256dh = body.keys?.p256dh
  const auth = body.keys?.auth
  if (
    endpoint.length > 2048 ||
    !isAllowedPushEndpoint(endpoint) ||
    !isValidSubscriptionKeys(p256dh, auth)
  ) {
    return NextResponse.json({ error: t('push.invalidSubscription') }, { status: 400 })
  }

  const { error } = await supabaseAdmin()
    .from('push_subscriptions')
    .upsert(
      {
        endpoint,
        p256dh,
        auth,
        user_id: ctx.userId,
        account_id: ctx.accountId,
        user_agent: request.headers.get('user-agent')?.slice(0, 300) ?? null,
      },
      { onConflict: 'endpoint' }
    )
  if (error) {
    console.error('[push] saving subscription failed:', error.message)
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  let ctx
  try {
    ctx = await getCurrentAccount()
  } catch (err) {
    return toErrorResponse(err)
  }
  const body = await request.json().catch(() => null)
  const all = body?.all === true
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : ''
  if (!all && !endpoint) {
    return NextResponse.json({ error: t('push.invalidSubscription') }, { status: 400 })
  }
  let query = supabaseAdmin().from('push_subscriptions').delete().eq('user_id', ctx.userId)
  if (!all) query = query.eq('endpoint', endpoint)
  const { error } = await query
  if (error) {
    console.error('[push] deleting subscription failed:', error.message)
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

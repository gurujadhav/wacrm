import type { SupabaseClient } from '@supabase/supabase-js'

import { getT } from '@/lib/i18n/translate'
import {
  buildNotificationContent,
  conversationHref,
  DEFAULT_NOTIFICATION_LABELS,
  pickContactDisplayName,
  type NotifiableMessage,
  type NotificationLabels,
} from './browser-notify'
import { readVapidConfig, sendWebPush, type VapidConfig } from './web-push'

/**
 * Web Push fan-out for a new inbound customer message: one encrypted
 * push per browser that a member of the account switched notifications
 * on in (Settings → Browser notifications), so the alert arrives with
 * every wacrm tab closed. The service worker (public/sw.js) shows it.
 *
 * No-op when the VAPID env vars are unset. Never throws — called from
 * the WhatsApp webhook's `after()` block, where a failure here must not
 * skip the automations / AI / webhook steps that follow.
 */

/** What the service worker receives (JSON-encoded, encrypted). */
export interface PushPayload {
  title: string
  body: string
  /** Notification tag — one alert per conversation. */
  tag: string
  /** Same-origin path the notification click opens. */
  url: string
  conversationId: string
  messageId: string
}

interface SubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

export interface InboundPushInput {
  accountId: string
  message: NotifiableMessage
  contact?: { name?: string | null; wa_username?: string | null; phone?: string | null } | null
}

function serverLabels(): NotificationLabels {
  try {
    const t = getT('Settings.browserNotifications.labels')
    return {
      fallbackTitle: t('fallbackTitle'),
      image: t('image'),
      audio: t('audio'),
      video: t('video'),
      document: t('document'),
      location: t('location'),
      template: t('template'),
    }
  } catch {
    return DEFAULT_NOTIFICATION_LABELS
  }
}

export function buildPushPayload(
  input: InboundPushInput,
  labels: NotificationLabels = DEFAULT_NOTIFICATION_LABELS
): PushPayload {
  const { title, body } = buildNotificationContent(
    input.message,
    pickContactDisplayName(input.contact),
    labels
  )
  return {
    title,
    body,
    tag: input.message.conversation_id,
    url: conversationHref(input.message.conversation_id),
    conversationId: input.message.conversation_id,
    messageId: input.message.id,
  }
}

export async function dispatchInboundPush(
  admin: SupabaseClient,
  input: InboundPushInput,
  opts: { vapid?: VapidConfig | null; fetchImpl?: typeof fetch } = {}
): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 }
  try {
    if (input.message.sender_type !== 'customer') return result
    const vapid = opts.vapid === undefined ? readVapidConfig() : opts.vapid
    if (!vapid) return result

    const { data: subs, error } = await admin
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
      .eq('account_id', input.accountId)
    if (error) {
      console.error('[push] loading subscriptions failed:', error.message)
      return result
    }
    const rows = (subs ?? []) as SubscriptionRow[]
    if (rows.length === 0) return result

    // A device stays bound to the account it subscribed under. Re-check
    // membership so someone who left or was removed stops getting this
    // account's message previews, and drop their stale rows.
    const userIds = [...new Set(rows.map((r) => r.user_id))]
    const { data: members, error: memberErr } = await admin
      .from('profiles')
      .select('user_id')
      .eq('account_id', input.accountId)
      .in('user_id', userIds)
    if (memberErr) {
      console.error('[push] loading members failed:', memberErr.message)
      return result
    }
    const memberIds = new Set(((members ?? []) as { user_id: string }[]).map((m) => m.user_id))

    const payload = JSON.stringify(buildPushPayload(input, serverLabels()))
    const dead: string[] = rows.filter((r) => !memberIds.has(r.user_id)).map((r) => r.id)
    const live = rows.filter((r) => memberIds.has(r.user_id))

    const outcomes = await Promise.all(
      live.map(async (row) => ({
        row,
        res: await sendWebPush(row, payload, vapid, {
          topic: input.message.conversation_id,
          fetchImpl: opts.fetchImpl,
        }),
      }))
    )
    for (const { row, res } of outcomes) {
      if (res.ok) result.sent++
      else if (res.gone) dead.push(row.id)
      else console.warn('[push] push service answered', res.status)
    }

    if (dead.length > 0) {
      const { error: delErr } = await admin.from('push_subscriptions').delete().in('id', dead)
      if (delErr) console.error('[push] pruning subscriptions failed:', delErr.message)
      else result.removed = dead.length
    }
  } catch (err) {
    console.error('[push] dispatch failed:', err instanceof Error ? err.message : err)
  }
  return result
}

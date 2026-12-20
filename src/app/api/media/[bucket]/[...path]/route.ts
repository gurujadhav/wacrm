import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { requireApiKey } from '@/lib/auth/api-context'
import { toApiErrorResponse } from '@/lib/api/v1/respond'
import { getT } from '@/lib/i18n/translate'
import { parseMediaObject } from '@/lib/storage/media-ref'
import {
  accountOwnsMedia,
  adminMediaAccessDeps,
  UI_MEDIA_URL_TTL_SECONDS,
} from '@/lib/storage/media-access'
import { objectStore } from '@/lib/storage/object-store'

const t = getT('Api')

const REDIRECT_CACHE_SECONDS = Math.floor(UI_MEDIA_URL_TTL_SECONDS / 3)

function notFound(): NextResponse {
  return NextResponse.json({ error: t('media.notFound') }, { status: 404 })
}

async function callerAccountId(
  request: Request,
): Promise<{ accountId: string } | { response: NextResponse }> {
  if (request.headers.get('authorization')) {
    try {
      const ctx = await requireApiKey(request, 'messages:read')
      return { accountId: ctx.accountId }
    } catch (err) {
      return { response: toApiErrorResponse(err) }
    }
  }
  try {
    const ctx = await getCurrentAccount()
    return { accountId: ctx.accountId }
  } catch (err) {
    return { response: toErrorResponse(err) }
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bucket: string; path: string[] }> },
) {
  const { bucket, path } = await params

  const caller = await callerAccountId(request)
  if ('response' in caller) return caller.response

  const ref = parseMediaObject(bucket, path ?? [])
  if (!ref) return notFound()

  if (!(await accountOwnsMedia(ref.owner, caller.accountId, adminMediaAccessDeps))) {
    return notFound()
  }

  const signed = await adminMediaAccessDeps.signObject(
    ref.bucket,
    ref.path,
    UI_MEDIA_URL_TTL_SECONDS,
  )
  if (!signed) return notFound()

  const response = NextResponse.redirect(signed, 302)
  response.headers.set('Cache-Control', `private, max-age=${REDIRECT_CACHE_SECONDS}`)
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

/**
 * DELETE /api/media/<bucket>/<path>
 *
 * Removes a staged upload that was never sent (cancelled draft, failed
 * Meta send). Session callers only. Account media can be removed by any
 * member of the owning account; an avatar only by its own user. Works
 * the same on Supabase Storage and Cloudflare R2.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ bucket: string; path: string[] }> },
) {
  const { bucket, path } = await params

  let ctx
  try {
    ctx = await getCurrentAccount()
  } catch (err) {
    return toErrorResponse(err)
  }

  const ref = parseMediaObject(bucket, path ?? [])
  if (!ref) return notFound()

  const allowed =
    ref.owner.kind === 'account'
      ? ref.owner.id === ctx.accountId.toLowerCase()
      : ref.owner.id === ctx.userId.toLowerCase()
  if (!allowed) return notFound()

  const { error } = await objectStore().remove(ref.bucket, [ref.path])
  if (error) {
    console.warn('[media] delete failed:', error.message)
    return NextResponse.json({ error: t('media.deleteFailed') }, { status: 502 })
  }
  return new NextResponse(null, { status: 204 })
}

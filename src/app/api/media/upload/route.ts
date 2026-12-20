import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { getT } from '@/lib/i18n/translate';
import { checkBucketRules, baseMimeType } from '@/lib/storage/bucket-rules';
import { isMediaBucket, mediaProxyUrl } from '@/lib/storage/media-ref';
import { r2Store, storageProvider } from '@/lib/storage/object-store';
import {
  UPLOAD_URL_TTL_SECONDS,
  uploadPath,
  type UploadTicket,
} from '@/lib/storage/upload-ticket';

const t = getT('Api');

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * POST /api/media/upload
 * Body: { bucket, fileName, contentType, size }
 *
 * Checks the file against the bucket's type and size rules and hands
 * back where to put it:
 *
 * - Supabase Storage: the account-scoped path. The browser uploads with
 *   its own session, and the bucket's RLS policies and limits apply as
 *   before.
 * - Cloudflare R2: a short-lived presigned PUT URL. Content-Type and
 *   Content-Length are signed, so R2 refuses any other file.
 */
export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await getCurrentAccount();
  } catch (err) {
    return toErrorResponse(err);
  }

  const body = (await request.json().catch(() => null)) as {
    bucket?: unknown;
    fileName?: unknown;
    contentType?: unknown;
    size?: unknown;
  } | null;
  if (
    !body ||
    typeof body.bucket !== 'string' ||
    !isMediaBucket(body.bucket) ||
    typeof body.fileName !== 'string' ||
    typeof body.contentType !== 'string' ||
    typeof body.size !== 'number'
  ) {
    return badRequest(t('media.uploadInvalid'));
  }

  const bucket = body.bucket;
  const contentType = baseMimeType(body.contentType);
  const check = checkBucketRules(bucket, contentType, body.size);
  if (check === 'type') return badRequest(t('media.uploadType'));
  if (check === 'size') return badRequest(t('media.uploadSize'));

  const path = uploadPath(bucket, body.fileName, ctx);
  const mediaUrl = mediaProxyUrl(bucket, path);

  if (storageProvider() !== 'r2') {
    const ticket: UploadTicket = {
      provider: 'supabase',
      bucket,
      path,
      mediaUrl,
    };
    return NextResponse.json(ticket);
  }

  try {
    const signed = await r2Store().signPut(
      bucket,
      path,
      // Sign the type the browser will send (File.type), not the
      // normalized one, so the PUT's Content-Type matches.
      { contentType: body.contentType, contentLength: body.size },
      UPLOAD_URL_TTL_SECONDS
    );
    const ticket: UploadTicket = {
      provider: 'r2',
      bucket,
      path,
      mediaUrl,
      uploadUrl: signed.url,
      headers: signed.headers,
    };
    return NextResponse.json(ticket, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[media/upload] could not sign R2 upload:', err);
    return NextResponse.json(
      { error: t('media.storageUnavailable') },
      { status: 500 }
    );
  }
}

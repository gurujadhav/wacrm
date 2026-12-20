import type { MediaBucket } from './media-ref';

/**
 * Size and MIME limits for each media bucket.
 *
 * With Supabase Storage these are enforced by the buckets themselves
 * (`file_size_limit` / `allowed_mime_types`, migrations 008, 016, 023 and
 * 039). Cloudflare R2 has no per-bucket limits, so when
 * `STORAGE_PROVIDER=r2` the server checks the same rules before it hands
 * out an upload URL or writes an object. Keep the lists in step with the
 * migrations so both providers accept exactly the same files.
 */
export interface BucketRule {
  maxBytes: number;
  mimeTypes: readonly string[];
}

const IMAGES = ['image/png', 'image/jpeg', 'image/webp'] as const;
const VIDEOS = ['video/mp4', 'video/3gpp'] as const;
const DOCUMENTS = [
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
] as const;
const AUDIO = [
  'audio/ogg',
  'audio/mpeg',
  'audio/aac',
  'audio/mp4',
  'audio/amr',
] as const;

export const BUCKET_RULES: Record<MediaBucket, BucketRule> = {
  // Migration 008.
  avatars: {
    maxBytes: 2 * 1024 * 1024,
    mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  },
  // Migration 016.
  'flow-media': {
    maxBytes: 16 * 1024 * 1024,
    mimeTypes: [...IMAGES, ...VIDEOS, ...DOCUMENTS],
  },
  // Migration 023, widened by 039 for mirrored inbound media.
  'chat-media': {
    maxBytes: 16 * 1024 * 1024,
    mimeTypes: [
      ...IMAGES,
      'image/gif',
      ...VIDEOS,
      'video/3gp',
      'video/quicktime',
      ...DOCUMENTS,
      ...AUDIO,
      'audio/opus',
    ],
  },
};

/** `audio/ogg; codecs=opus` → `audio/ogg`; null for anything unusable. */
export function baseMimeType(value?: string | null): string | null {
  if (!value) return null;
  const base = value.split(';')[0].trim().toLowerCase();
  return base.includes('/') ? base : null;
}

export type BucketCheck = 'ok' | 'type' | 'size';

/** Would this bucket accept an object of this type and size? */
export function checkBucketRules(
  bucket: MediaBucket,
  contentType: string | null | undefined,
  size: number
): BucketCheck {
  const rule = BUCKET_RULES[bucket];
  const mime = baseMimeType(contentType);
  if (!mime || !rule.mimeTypes.includes(mime)) return 'type';
  if (!Number.isFinite(size) || size <= 0 || size > rule.maxBytes)
    return 'size';
  return 'ok';
}

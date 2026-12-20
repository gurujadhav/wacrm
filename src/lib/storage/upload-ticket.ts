import type { MediaBucket } from './media-ref';
import { buildMediaPath } from './upload-media';

/** How long the browser has to start its PUT after asking for a ticket. */
export const UPLOAD_URL_TTL_SECONDS = 5 * 60;

/** What `POST /api/media/upload` answers: where the browser puts the file. */
export type UploadTicket =
  | {
      provider: 'supabase';
      bucket: MediaBucket;
      path: string;
      mediaUrl: string;
    }
  | {
      provider: 'r2';
      bucket: MediaBucket;
      path: string;
      mediaUrl: string;
      uploadUrl: string;
      headers: Record<string, string>;
    };

/**
 * Object path for a new upload. Account media lives under
 * `account-<accountId>/` (what the Supabase RLS policies and the media
 * route's ownership check expect); avatars under `<userId>/`, the same
 * shape the profile form has always used.
 */
export function uploadPath(
  bucket: MediaBucket,
  fileName: string,
  ids: { accountId: string; userId: string },
  now: number = Date.now()
): string {
  if (bucket === 'avatars') {
    const raw = /\.[^.]+$/.test(fileName)
      ? fileName.split('.').pop()!.toLowerCase()
      : '';
    const ext = raw.replace(/[^a-z0-9]/g, '') || 'png';
    return `${ids.userId}/avatar-${now}.${ext}`;
  }
  return buildMediaPath(ids.accountId, fileName, now);
}

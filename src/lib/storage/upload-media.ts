import { createClient } from "@/lib/supabase/client";
import { getT } from "@/lib/i18n/translate";
import { mediaProxyUrl, type MediaBucket } from "./media-ref";
import type { UploadTicket } from "./upload-ticket";

const t = getT("LibErrors");

/**
 * Shared media-upload helper for the media buckets (Supabase Storage or
 * Cloudflare R2, see `object-store.ts`) that use the
 * account-scoped path convention introduced in migration 020
 * (`flow-media`) and reused by migration 023 (`chat-media`):
 *
 *   <bucket>/account-<account_id>/<timestamp>-<basename>.<ext>
 *
 * The first path segment (`account-<uuid>`) is what the bucket's RLS
 * write policies match on, so every caller MUST go through here rather
 * than hand-rolling a path — a mismatched segment is silently rejected
 * by RLS. Both the Flows builder (`node-config-form`) and the inbox
 * composer call this so the logic lives in exactly one place.
 */

/** 16 MB — matches the `file_size_limit` on both buckets (migrations 016/020/023). */
export const MEDIA_MAX_BYTES = 16 * 1024 * 1024;

/**
 * Per-kind upload ceilings that mirror Meta's WhatsApp Cloud API caps so
 * a file that the bucket would accept (≤16 MB) but Meta would reject is
 * caught client-side BEFORE upload — otherwise it lands in storage as an
 * orphan and the send fails with a confusing 400. Images are Meta's
 * tightest cap at 5 MB; documents are held at the 16 MB bucket limit
 * (Meta allows 100 MB, but the bucket — and shared-hosting upload UX —
 * caps lower).
 */
export const MEDIA_MAX_BYTES_BY_KIND = {
  image: 5 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  audio: 16 * 1024 * 1024,
  document: 16 * 1024 * 1024,
} as const;

/**
 * Build the account-scoped object path for an upload. Pure + exported so
 * it can be unit-tested without a Supabase client.
 *
 * - `basename` is stripped of its extension, lower-cased non-safe chars
 *   are collapsed to `_`, and it's capped at 40 chars (falls back to
 *   "file" when empty).
 * - The timestamp + the original name keep collisions between two
 *   concurrent uploads astronomically unlikely.
 *
 * `now = null` omits the timestamp prefix entirely. That's for callers
 * whose name is already unique AND who need the path to be *stable*
 * across repeated calls — the inbound mirror (`@/lib/whatsapp/
 * mirror-inbound-media`) keys on Meta's media id so a redelivered
 * webhook rewrites one object instead of orphaning a second copy.
 *
 * `subfolder` inserts one level below `account-<id>`. The bucket's RLS
 * write policies only match the FIRST path segment (migrations 020/023),
 * so nesting below it is free.
 */
export function buildMediaPath(
  accountId: string,
  fileName: string,
  now: number | null = Date.now(),
  subfolder?: string,
): string {
  // Only treat the trailing segment as an extension when there's a real
  // one — a bare name like "README" has no extension and falls back to
  // "bin" rather than becoming "readme".
  const hasExt = /\.[^.]+$/.test(fileName);
  const ext = hasExt ? fileName.split(".").pop()!.toLowerCase() : "bin";
  const safeBase =
    fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 40) || "file";
  const dir = subfolder
    ? `account-${accountId}/${subfolder}`
    : `account-${accountId}`;
  const stamp = now === null ? "" : `${now}-`;
  return `${dir}/${stamp}${safeBase}.${ext}`;
}

export interface UploadAccountMediaResult {
  mediaUrl: string;
  /** Storage object path (account-scoped). */
  path: string;
}

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" && body.error ? body.error : fallback;
}

/**
 * Upload a file to a media bucket. Throws with a user-facing message on
 * auth / validation / upload failure — callers surface it via a toast.
 *
 * The server (`POST /api/media/upload`) checks the file against the
 * bucket's type and size rules, picks the object path, and says where
 * the bytes go: Supabase Storage (uploaded here with the user's own
 * session, so the bucket's RLS policies still apply) or a presigned
 * Cloudflare R2 URL, depending on the deployment's `STORAGE_PROVIDER`.
 *
 * Size validation for the UX is still the caller's job (limits can
 * differ per feature); `MEDIA_MAX_BYTES` is exported for the common case.
 */
export async function uploadAccountMedia(
  bucket: MediaBucket,
  file: File,
): Promise<UploadAccountMediaResult> {
  const ticketResponse = await fetch("/api/media/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket,
      fileName: file.name,
      contentType: file.type,
      size: file.size,
    }),
  });
  if (ticketResponse.status === 401) throw new Error(t("upload.notSignedIn"));
  if (!ticketResponse.ok) {
    throw new Error(await errorMessage(ticketResponse, t("upload.failed")));
  }
  const ticket = (await ticketResponse.json()) as UploadTicket;

  if (ticket.provider === "r2") {
    const put = await fetch(ticket.uploadUrl, {
      method: "PUT",
      headers: ticket.headers,
      body: file,
    });
    if (!put.ok) throw new Error(t("upload.failed"));
  } else {
    const supabase = createClient();
    const { error: upErr } = await supabase.storage.from(bucket).upload(ticket.path, file, {
      cacheControl: "3600",
      // Avatar paths are per-user and timestamped; the old profile form
      // uploaded them with upsert, so keep that.
      upsert: bucket === "avatars",
      contentType: file.type,
    });
    if (upErr) throw new Error(upErr.message);
  }

  return { mediaUrl: ticket.mediaUrl, path: ticket.path };
}

/**
 * Delete a previously-uploaded object. Used to GC media that was staged
 * (uploaded) but never sent — a cancelled draft or a failed Meta send —
 * so abandoned attachments don't accumulate in the bucket. The server
 * only removes objects under the caller's own account folder.
 *
 * Best-effort: callers fire-and-forget and swallow errors (a missed
 * delete is a storage nit, not something to surface to the user).
 */
export async function deleteAccountMedia(
  bucket: MediaBucket,
  path: string,
): Promise<void> {
  const response = await fetch(mediaProxyUrl(bucket, path), { method: "DELETE" });
  if (!response.ok && response.status !== 404) {
    throw new Error(await errorMessage(response, t("upload.failed")));
  }
}

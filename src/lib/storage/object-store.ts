import { AwsClient, AwsV4Signer } from 'aws4fetch';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { checkBucketRules } from './bucket-rules';
import { isMediaBucket, type MediaBucket } from './media-ref';

/**
 * Server-only storage backend for the media buckets (`avatars`,
 * `flow-media`, `chat-media`).
 *
 * Two providers:
 *
 * - `supabase` (default): Supabase Storage, exactly as before.
 * - `r2`: one Cloudflare R2 bucket (`R2_BUCKET`) holding every media
 *   bucket as a top-level prefix, so the object `chat-media/account-<id>/x.png`
 *   in R2 is the Supabase object `x.png` in bucket `chat-media`. Keeping the
 *   same names means the `/api/media/<bucket>/<path>` URLs stored in the
 *   database keep working after the switch, with no data migration —
 *   only the bytes move (see `scripts/copy-storage-to-r2.mts`).
 *
 * Pick the provider with `STORAGE_PROVIDER=r2`. Everything that reads,
 * writes, signs or deletes media goes through `objectStore()`; the browser
 * never talks to R2 with credentials, only with short-lived signed URLs.
 */

export type StorageProvider = 'supabase' | 'r2';

type Env = Record<string, string | undefined>;

export function storageProvider(env: Env = process.env): StorageProvider {
  return env.STORAGE_PROVIDER?.trim().toLowerCase() === 'r2'
    ? 'r2'
    : 'supabase';
}

export interface PutOptions {
  contentType: string;
  cacheControl: string;
  upsert: boolean;
}

export type StoreResult = { error: { message: string } | null };

export interface ObjectStore {
  put(
    bucket: MediaBucket,
    path: string,
    body: Uint8Array,
    options: PutOptions
  ): Promise<StoreResult>;
  remove(bucket: MediaBucket, paths: string[]): Promise<StoreResult>;
  /** Short-lived URL that lets anyone holding it GET the object. */
  signGet(
    bucket: MediaBucket,
    path: string,
    ttlSeconds: number
  ): Promise<string | null>;
}

// ------------------------------------------------------------
// Cloudflare R2 (S3-compatible API)
// ------------------------------------------------------------

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Defaults to `https://<accountId>.r2.cloudflarestorage.com`. */
  endpoint: string;
}

export const R2_ENV_VARS = [
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
] as const;

export function r2ConfigFromEnv(env: Env = process.env): R2Config {
  const missing = R2_ENV_VARS.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `STORAGE_PROVIDER=r2 needs ${missing.join(', ')} to be set`
    );
  }
  const accountId = env.R2_ACCOUNT_ID!.trim();
  const endpoint = (
    env.R2_ENDPOINT?.trim() || `https://${accountId}.r2.cloudflarestorage.com`
  ).replace(/\/+$/, '');
  return {
    accountId,
    accessKeyId: env.R2_ACCESS_KEY_ID!.trim(),
    secretAccessKey: env.R2_SECRET_ACCESS_KEY!.trim(),
    bucket: env.R2_BUCKET!.trim(),
    endpoint,
  };
}

/** R2 object key for a media object: `<media bucket>/<path>`. */
export function r2ObjectKey(bucket: MediaBucket, path: string): string {
  return `${bucket}/${path}`;
}

/** Path-style S3 URL of a media object in the R2 bucket. */
export function r2ObjectUrl(
  config: R2Config,
  bucket: MediaBucket,
  path: string
): string {
  const key = r2ObjectKey(bucket, path)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `${config.endpoint}/${encodeURIComponent(config.bucket)}/${key}`;
}

/** S3 presigned URLs are capped at seven days. */
const MAX_PRESIGN_SECONDS = 7 * 24 * 60 * 60;

function expiresIn(ttlSeconds: number): string {
  return String(
    Math.max(1, Math.min(Math.floor(ttlSeconds), MAX_PRESIGN_SECONDS))
  );
}

export interface SignedPut {
  url: string;
  /** Headers the browser must send unchanged with the PUT. */
  headers: Record<string, string>;
}

export interface R2Store extends ObjectStore {
  /**
   * Presigned PUT for a direct browser upload. Content-Type and
   * Content-Length are part of the signature, so R2 refuses a body of
   * another type or size than the one the server checked.
   */
  signPut(
    bucket: MediaBucket,
    path: string,
    upload: { contentType: string; contentLength: number },
    ttlSeconds: number
  ): Promise<SignedPut>;
}

async function errorText(response: Response): Promise<string> {
  const body = await response.text().catch(() => '');
  const code = /<Code>([^<]+)<\/Code>/.exec(body)?.[1];
  return `R2 ${response.status}${code ? ` ${code}` : ''}`;
}

export function createR2Store(
  config: R2Config,
  fetchImpl: typeof fetch = fetch
): R2Store {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  const credentials = {
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  };

  async function send(url: string, init: RequestInit): Promise<Response> {
    const signed = await client.sign(url, init);
    return fetchImpl(signed);
  }

  return {
    async put(bucket, path, body, options) {
      // Mirror the Supabase bucket limits: R2 has none of its own.
      const check = checkBucketRules(
        bucket,
        options.contentType,
        body.byteLength
      );
      if (check !== 'ok') {
        return {
          error: {
            message:
              check === 'type'
                ? `mime type ${options.contentType} is not supported`
                : 'The object exceeded the maximum allowed size',
          },
        };
      }
      const headers: Record<string, string> = {
        'content-type': options.contentType,
        'cache-control': `max-age=${options.cacheControl}`,
      };
      // Supabase's `upsert: false` refuses to overwrite; R2 does the same
      // with a conditional PUT.
      if (!options.upsert) headers['if-none-match'] = '*';
      try {
        const response = await send(r2ObjectUrl(config, bucket, path), {
          method: 'PUT',
          headers,
          body: body as BodyInit,
        });
        if (response.ok) return { error: null };
        if (response.status === 412)
          return { error: { message: 'The resource already exists' } };
        return { error: { message: await errorText(response) } };
      } catch (error) {
        return {
          error: {
            message: error instanceof Error ? error.message : String(error),
          },
        };
      }
    },

    async remove(bucket, paths) {
      try {
        for (const path of paths) {
          const response = await send(r2ObjectUrl(config, bucket, path), {
            method: 'DELETE',
          });
          // R2 answers 204 whether or not the object existed.
          if (!response.ok && response.status !== 404) {
            return { error: { message: await errorText(response) } };
          }
        }
        return { error: null };
      } catch (error) {
        return {
          error: {
            message: error instanceof Error ? error.message : String(error),
          },
        };
      }
    },

    async signGet(bucket, path, ttlSeconds) {
      try {
        const url = new URL(r2ObjectUrl(config, bucket, path));
        url.searchParams.set('X-Amz-Expires', expiresIn(ttlSeconds));
        const signed = await new AwsV4Signer({
          ...credentials,
          method: 'GET',
          url: url.toString(),
          signQuery: true,
        }).sign();
        return signed.url.toString();
      } catch {
        return null;
      }
    },

    async signPut(bucket, path, upload, ttlSeconds) {
      const url = new URL(r2ObjectUrl(config, bucket, path));
      url.searchParams.set('X-Amz-Expires', expiresIn(ttlSeconds));
      const headers = {
        'content-type': upload.contentType,
        'content-length': String(upload.contentLength),
      };
      const signed = await new AwsV4Signer({
        ...credentials,
        method: 'PUT',
        url: url.toString(),
        headers,
        signQuery: true,
        // aws4fetch leaves content-length out of the signature by default;
        // signing it makes R2 reject any body of another size.
        allHeaders: true,
      }).sign();
      // The browser sets Content-Length itself and refuses to let script
      // set it, so only Content-Type goes back to the caller.
      return {
        url: signed.url.toString(),
        headers: { 'Content-Type': upload.contentType },
      };
    },
  };
}

// ------------------------------------------------------------
// Supabase Storage
// ------------------------------------------------------------

export function createSupabaseStore(): ObjectStore {
  return {
    async put(bucket, path, body, options) {
      const { error } = await supabaseAdmin()
        .storage.from(bucket)
        .upload(path, body, options);
      return { error: error ? { message: error.message } : null };
    },
    async remove(bucket, paths) {
      const { error } = await supabaseAdmin()
        .storage.from(bucket)
        .remove(paths);
      return { error: error ? { message: error.message } : null };
    },
    async signGet(bucket, path, ttlSeconds) {
      const { data, error } = await supabaseAdmin()
        .storage.from(bucket)
        .createSignedUrl(path, ttlSeconds);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    },
  };
}

// ------------------------------------------------------------
// Shared instance
// ------------------------------------------------------------

let cached: { provider: StorageProvider; store: ObjectStore } | null = null;

export function objectStore(): ObjectStore {
  const provider = storageProvider();
  if (!cached || cached.provider !== provider) {
    cached = {
      provider,
      store:
        provider === 'r2'
          ? createR2Store(r2ConfigFromEnv())
          : createSupabaseStore(),
    };
  }
  return cached.store;
}

/** The R2 store, for presigned uploads. Throws unless `STORAGE_PROVIDER=r2`. */
export function r2Store(): R2Store {
  if (storageProvider() !== 'r2') throw new Error('STORAGE_PROVIDER is not r2');
  return objectStore() as R2Store;
}

/**
 * `supabase.storage`-shaped view of `objectStore()` for code that only
 * uploads (the inbound media mirror). Unknown buckets fail like a
 * Supabase "bucket not found" instead of throwing.
 */
export function mediaStorage(): {
  from(bucket: string): {
    upload(
      path: string,
      body: Uint8Array,
      options: PutOptions
    ): Promise<StoreResult>;
  };
} {
  return {
    from(bucket) {
      return {
        async upload(path, body, options) {
          if (!isMediaBucket(bucket))
            return { error: { message: 'Bucket not found' } };
          return objectStore().put(bucket, path, body, options);
        },
      };
    },
  };
}

export function __resetObjectStore(): void {
  cached = null;
}

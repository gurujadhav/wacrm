// Copies every media object from Supabase Storage to the Cloudflare R2
// bucket, under the same names (`<bucket>/<path>`), so the
// `/api/media/...` links stored in the database keep working after
// `STORAGE_PROVIDER=r2` is switched on. See docs/r2-storage.md.
//
//   npm run storage:copy-to-r2 -- --dry-run
//   npm run storage:copy-to-r2
//   npm run storage:copy-to-r2 -- --bucket=chat-media --force
//
// Safe to re-run: objects already in R2 are skipped unless --force.
// Nothing is deleted from Supabase.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AwsClient } from 'aws4fetch';

const MEDIA_BUCKETS = ['avatars', 'flow-media', 'chat-media'];
const PAGE_SIZE = 1000;

interface Options {
  dryRun: boolean;
  force: boolean;
  buckets: string[];
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

function parseArgs(argv: string[]): Options | string {
  const options: Options = {
    dryRun: false,
    force: false,
    buckets: [...MEDIA_BUCKETS],
  };
  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--force') options.force = true;
    else if (arg.startsWith('--bucket=')) {
      const bucket = arg.slice('--bucket='.length);
      if (!MEDIA_BUCKETS.includes(bucket)) return `Unknown bucket ${bucket}`;
      options.buckets = [bucket];
    } else return `Unknown argument ${arg}`;
  }
  return options;
}

/** Every object path in a Supabase bucket, walking folders. */
async function listObjects(
  db: SupabaseClient,
  bucket: string,
  prefix = ''
): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(prefix, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });
    if (error) throw new Error(`${bucket}/${prefix}: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      // Folders come back with a null id.
      if (entry.id === null)
        paths.push(...(await listObjects(db, bucket, path)));
      else if (entry.name !== '.emptyFolderPlaceholder') paths.push(path);
    }
    if (data.length < PAGE_SIZE) break;
  }
  return paths;
}

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2));
  if (typeof parsed === 'string') {
    console.error(parsed);
    console.error(
      'Usage: npm run storage:copy-to-r2 -- [--dry-run] [--force] [--bucket=<name>]'
    );
    return 2;
  }

  const db = createClient(
    requiredEnv('NEXT_PUBLIC_SUPABASE_URL'),
    requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const accountId = requiredEnv('R2_ACCOUNT_ID');
  const r2Bucket = requiredEnv('R2_BUCKET');
  const endpoint = (
    process.env.R2_ENDPOINT?.trim() ||
    `https://${accountId}.r2.cloudflarestorage.com`
  ).replace(/\/+$/, '');
  const r2 = new AwsClient({
    accessKeyId: requiredEnv('R2_ACCESS_KEY_ID'),
    secretAccessKey: requiredEnv('R2_SECRET_ACCESS_KEY'),
    service: 's3',
    region: 'auto',
  });
  const objectUrl = (bucket: string, path: string) =>
    `${endpoint}/${encodeURIComponent(r2Bucket)}/${[bucket, ...path.split('/')]
      .map(encodeURIComponent)
      .join('/')}`;

  let copied = 0;
  let skipped = 0;
  let failed = 0;

  for (const bucket of parsed.buckets) {
    const paths = await listObjects(db, bucket);
    console.log(`${bucket}: ${paths.length} object(s)`);
    for (const path of paths) {
      const url = objectUrl(bucket, path);
      try {
        if (!parsed.force) {
          const head = await r2.fetch(url, { method: 'HEAD' });
          if (head.ok) {
            skipped++;
            continue;
          }
        }
        if (parsed.dryRun) {
          console.log(`  would copy ${bucket}/${path}`);
          copied++;
          continue;
        }
        const { data, error } = await db.storage.from(bucket).download(path);
        if (error || !data)
          throw new Error(error?.message ?? 'download returned nothing');
        const body = new Uint8Array(await data.arrayBuffer());
        const put = await r2.fetch(url, {
          method: 'PUT',
          headers: {
            'content-type': data.type || 'application/octet-stream',
            'cache-control': 'max-age=3600',
          },
          body,
        });
        if (!put.ok) throw new Error(`R2 answered ${put.status}`);
        copied++;
      } catch (error) {
        failed++;
        console.error(
          `  failed ${bucket}/${path}:`,
          error instanceof Error ? error.message : error
        );
      }
    }
  }

  console.log(
    `${parsed.dryRun ? 'Dry run: nothing was written. ' : ''}` +
      `${parsed.dryRun ? 'Would copy' : 'Copied'} ${copied}, already in R2 ${skipped}, failed ${failed}.`
  );
  return failed > 0 ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);

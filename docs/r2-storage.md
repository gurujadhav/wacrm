# Keeping media in Cloudflare R2

By default wacrm keeps media in three private Supabase Storage buckets:
`avatars`, `flow-media` and `chat-media` (composer attachments, template
header samples and copied inbound WhatsApp media). Setting
`STORAGE_PROVIDER=r2` keeps the same files in one private Cloudflare R2
bucket instead. Supabase is still used for the database and auth.

Nothing in the database changes. Media links are stored as
`/api/media/<bucket>/<path>`, and in R2 each file sits at the same name
(`<bucket>/<path>`), so links saved before the switch keep working once
the files are copied.

## How it works

- **Viewing:** `/api/media/...` checks that the file belongs to the
  caller's account, then redirects to a presigned R2 URL that lasts 15
  minutes.
- **Sending to WhatsApp:** Meta gets a presigned URL that lasts 24 hours.
- **Uploading:** the browser asks `POST /api/media/upload` for a ticket.
  The server checks the file type and size against the bucket's rules
  (the same limits Supabase enforced) and returns a presigned PUT URL
  that lasts 5 minutes. Content-Type and Content-Length are signed, so
  R2 rejects any other file.
- **Deleting staged uploads:** `DELETE /api/media/...`, limited to the
  caller's own account folder (or their own avatar).
- **Inbound media mirror:** the webhook writes straight to R2 with the
  server's keys.

The browser never holds R2 keys. The bucket stays private: no public
access and no `r2.dev` URL are needed. Presigned URLs only work on the
S3 API endpoint (`<account-id>.r2.cloudflarestorage.com`), not on a
custom domain.

## Setup

1. **Create a bucket** in the Cloudflare dashboard (R2 → Create bucket),
   for example `wacrm-media`. Leave public access off.
2. **Add a CORS policy** to the bucket (Settings → CORS policy), with your
   app's address in place of the example:

   ```json
   [
     {
       "AllowedOrigins": ["https://crm.example.com"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   PUT is for browser uploads; GET is for the inbox, which fetches media
   through a redirect to R2. Add `http://localhost:3000` too if you test
   locally against the same bucket.

3. **Create an API token** (R2 → Manage R2 API tokens) with _Object Read &
   Write_, limited to this bucket. Note the Access Key ID and Secret Access
   Key.
4. **Set the environment variables** (see `.env.example`), but leave
   `STORAGE_PROVIDER` unset for now:

   ```
   R2_ACCOUNT_ID=<your Cloudflare account id>
   R2_ACCESS_KEY_ID=<token access key id>
   R2_SECRET_ACCESS_KEY=<token secret>
   R2_BUCKET=wacrm-media
   ```

   `R2_ENDPOINT` is optional, for a jurisdiction endpoint such as
   `https://<account-id>.eu.r2.cloudflarestorage.com`.

5. **Copy the existing files** from Supabase to R2:

   ```
   npm run storage:copy-to-r2 -- --dry-run
   npm run storage:copy-to-r2
   ```

   The script needs `NEXT_PUBLIC_SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` as well. It skips files already in R2
   (`--force` overwrites them), takes `--bucket=<name>` to copy one bucket,
   and never deletes anything from Supabase.

6. **Switch:** set `STORAGE_PROVIDER=r2` and redeploy.
7. **Run the copy once more** right after switching, to catch files that
   were uploaded to Supabase between step 5 and the redeploy.

To go back, unset `STORAGE_PROVIDER`. Files uploaded while R2 was on stay
in R2 and would need copying back by hand.

## Notes

- The Content-Security-Policy (report-only) allows
  `https://*.r2.cloudflarestorage.com` for media and fetches.
- Supabase's `file_size_limit` and `allowed_mime_types` don't apply in R2,
  so the same lists live in `src/lib/storage/bucket-rules.ts`. Keep them in
  step with the storage migrations.

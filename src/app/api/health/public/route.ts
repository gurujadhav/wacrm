// Public health check for the status page (ok/down only, no auth).
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { metaCheck } from '@/lib/health/meta'
import { cachedCheck, createPublicHealthHandler } from '@/lib/health/public'
import { probeDatabase } from '@/lib/health/report'
import { getClientIp } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export const GET = createPublicHealthHandler(
  'wacrm',
  {
    db: async () => ((await probeDatabase(supabaseAdmin)) === 'ok' ? 'ok' : 'down'),
    redis: async () => 'n/a',
    queue: async () => 'n/a',
    meta: cachedCheck(metaCheck, 5 * 60_000),
  },
  getClientIp,
)

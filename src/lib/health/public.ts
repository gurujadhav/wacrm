/**
 * Public health report (GET /api/health/public, Testify public health contract).
 * No auth. The body only ever says ok/degraded/down per check: never add hosts, ports,
 * versions, error text, env values or counts here.
 */
export type CheckStatus = 'ok' | 'down' | 'n/a';
export type Check = () => Promise<CheckStatus>;

export const CHECK_TIMEOUT_MS = 2_000;
const REPORT_CACHE_MS = 30_000;
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const MAX_BUCKETS = 10_000;
const STATS_ORIGIN = /^https:\/\/stats(\.(dev|test))?\.testifysamples\.com$/;

interface HealthReport {
  status: 'ok' | 'degraded' | 'down';
  service: string;
  checkedAt: string;
  checks: Record<string, CheckStatus>;
}

/** Runs one check; a throw or a timeout is 'down'. */
async function runCheck(check: Check): Promise<CheckStatus> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      check(),
      new Promise<CheckStatus>((resolve) => {
        timer = setTimeout(() => resolve('down'), CHECK_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

/** Keeps a check's last answer for `ttlMs` (for checks that must run less often than the report). */
export function cachedCheck(check: Check, ttlMs: number): Check {
  let cached: { value: CheckStatus; expiresAt: number } | null = null;
  let inFlight: Promise<CheckStatus> | null = null;
  return () => {
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
    inFlight ??= runCheck(check)
      .then((value) => {
        // A failure is retried sooner, so one slow cold call does not stay "down".
        cached = { value, expiresAt: Date.now() + (value === 'down' ? REPORT_CACHE_MS : ttlMs) };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}

/** The rightmost forwarded hop is the one added by our proxy; earlier ones are client-supplied. */
function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',').pop()?.trim();
  return forwarded || req.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function createPublicHealthHandler(
  service: string,
  checks: Record<string, Check>,
  ipOf: (req: Request) => string = clientIp,
): (req: Request) => Promise<Response> {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let cached: { report: HealthReport; expiresAt: number } | null = null;
  let inFlight: Promise<HealthReport> | null = null;

  async function build(): Promise<HealthReport> {
    const results = await Promise.all(
      Object.entries(checks).map(async ([name, check]) => [name, await runCheck(check)] as const),
    );
    const all: Record<string, CheckStatus> = { app: 'ok', ...Object.fromEntries(results) };
    const status = all.db === 'down' ? 'down' : Object.values(all).includes('down') ? 'degraded' : 'ok';
    return { status, service, checkedAt: new Date().toISOString(), checks: all };
  }

  function report(): Promise<HealthReport> {
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.report);
    inFlight ??= build()
      .then((value) => {
        cached = { report: value, expiresAt: Date.now() + REPORT_CACHE_MS };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  function retryAfter(ip: string): number {
    const now = Date.now();
    if (buckets.size >= MAX_BUCKETS) buckets.clear();
    const bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return 0;
    }
    bucket.count += 1;
    return bucket.count > RATE_LIMIT ? Math.ceil((bucket.resetAt - now) / 1000) : 0;
  }

  return async (req: Request) => {
    const headers: Record<string, string> = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const origin = req.headers.get('origin');
    if (origin && STATS_ORIGIN.test(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'GET';
    }
    const wait = retryAfter(ipOf(req));
    if (wait > 0) {
      headers['Retry-After'] = String(wait);
      return Response.json({ error: 'rate_limited' }, { status: 429, headers });
    }
    const body = await report();
    return Response.json(body, { status: body.status === 'down' ? 503 : 200, headers });
  };
}

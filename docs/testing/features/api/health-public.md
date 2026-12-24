# Public health report

`GET /api/health/public` — no sign-in, for the status page. Route: `src/app/api/health/public/route.ts`; shared logic: `src/lib/health/public.ts`. No UI, so no locators.

## Response

`200 { "status": "ok"|"degraded", "service": "wacrm", "checkedAt": ISO, "checks": { ... } }`; `503` with the same body and `"status": "down"` when `db` is down. Any other check down gives `degraded`. No `workers` object yet.

| Check | Meaning |
|---|---|
| `app` | always `ok` |
| `db` | Supabase probe (`probeDatabase`, `src/lib/health/report.ts`) |
| `redis` | always `n/a` (no Redis) |
| `queue` | always `n/a` (no queue) |
| `meta` | `ok` when any of up to 3 connected numbers (`whatsapp_config`) answers a Graph API phone-number lookup (`src/lib/health/meta.ts`); `down` when none answers or none is connected. `ok` is cached 5 min, `down` 30 s |

Each check times out after 2 s. The report is cached 30 s per process. Limit: 60 requests per minute per IP, then `429` with `Retry-After`.

## Positive cases
- Anonymous `GET` returns 200, `status: ok`, only the keys above.
- A second call within 30 s returns the same `checkedAt`.
- `Origin: https://stats.testifysamples.com` (also `stats.dev` / `stats.test`) is allowed by CORS.

## Negative and failure cases
- Database unreachable: 503, `status: down`, `db: down`.
- Another dependency unreachable or slower than 2 s: 200, `status: degraded`, that check `down`.
- 61st request in a minute from one IP: 429.

## Security cases
- No sign-in, cookie or token needed, and none is read.
- The body never holds hosts, IPs, ports, versions, error text, env values, ids, counts or secrets.
- Other origins get no `Access-Control-Allow-Origin` header.

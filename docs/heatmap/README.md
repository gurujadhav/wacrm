# wacrm-new heatmap
> Updated 2026-12-24 on branch `local` (BUILD-HC1): added public `GET /api/health/public` (`src/app/api/health/public/route.ts`; `src/lib/health/public.ts`, `src/lib/health/meta.ts`): ok/down checks for db, redis, queue, meta; no sign-in, 30 s cache, 60/min per IP, CORS for the stats host. `src/middleware.ts` skips Supabase Auth for this path.

> Indexed from branch `local` at commit `32c38fd` (2026-10-12), on 2026-12-12. If the repo's HEAD has moved on, check `git log 32c38fd..HEAD --stat` and refresh the changed parts.

**Keep this current:** when you add, change or remove a function, route, table, env var or cross-repo call, update this file and `graph.json` in the same commit.

## What this repo does
wacrm is a self-hostable WhatsApp CRM: shared inbox, contacts with tags and custom fields, deal pipelines, template broadcasts, no-code automations, conversational flows, an AI auto-reply/draft agent (bring-your-own OpenAI, Anthropic or OpenAI-compatible key) and multi-user accounts with roles. It is a fork of another developer's public open-source project (MIT, upstream `ArnasDon/wacrm`, package `wacrm` v0.8.0) and is mounted in the Testify Labs monorepo as the `apps/wacrm` submodule. Stack: Next.js 16.3 (App Router, React 19.2, next-intl), Supabase (Postgres 17 with pgvector, Auth, Storage, Realtime) and the Meta WhatsApp Cloud API (Graph API v21.0). It runs on port **3002** (`next dev -p 3002`; the Docker image listens on 3000). Inside Testify it is used as the WhatsApp sending layer: the monorepo's `apps/api` and forge-auth send template/OTP messages through its public `POST /api/v1/messages`. A separate `mcp-server/` package (`wacrm-mcp`) exposes the public API to MCP clients. This repo is **public** on GitHub.

## How to run and check it
| Command | What it does |
|---|---|
| `npm install` | Install (npm 10, Node >= 20; `package-lock.json` committed) |
| `npm run dev` | `next dev -p 3002` |
| `npm run build` / `npm start` | Production build / `next start -p 3002` (standalone output) |
| `npm run lint` | ESLint (eslint-config-next 16.3.8) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` / `npm run test:watch` | Vitest (`src/**/*.test.ts(x)`, node env, dummy secrets set in `vitest.config.ts`) |
| `npm run format` / `format:check` | Prettier |
| `docker compose up` | Multi-stage `Dockerfile` (standalone server on 3000, host port from `HOST_PORT`); see `docs/docker.md` |
| `cd mcp-server && npm run build && npm start` | Build and run the MCP server (needs `WACRM_BASE_URL`, `WACRM_API_KEY`) |

Needs a Supabase project (apply `supabase/migrations/*` in order, or `supabase/full_schema.sql` plus migrations 043-046), plus `ENCRYPTION_KEY` and `META_APP_SECRET` (the webhook rejects everything without it). Connecting WhatsApp needs a Meta app, a WABA, a phone number id and a permanent access token, entered in Settings, not env. Meta must be pointed at `/api/whatsapp/webhook`. The two cron endpoints (`/api/automations/cron`, `/api/flows/cron`) must be called by an external scheduler with the `x-cron-secret` header; there is no `vercel.json` in the repo. CI: `.github/workflows/ci.yml` (lint, typecheck, test, build with dummy env) and `migrations.yml` (replays all migrations on a local Supabase and runs `supabase/ci/verify-schema.sql`).

## Folder guide
| Path | What lives there |
|---|---|
| `src/app/(auth)/` | Login, signup, forgot/reset password pages |
| `src/app/(dashboard)/` | Signed-in pages (`dashboard-shell.tsx`, `layout.tsx`) for inbox, contacts, pipelines, broadcasts, automations, flows, agents, notifications, settings |
| `src/app/join/` | Invitation acceptance page `/join/[token]` |
| `src/app/api/` | All route handlers (see API routes) |
| `src/app/api/v1/` | Public REST API, API-key auth (`docs/public-api.md`) |
| `src/app/api/whatsapp/` | Meta webhook, send, react, broadcast, templates, media proxy, connection config |
| `src/app/auth/callback/` | Supabase email-link landing |
| `src/components/` | Feature components: `inbox/`, `flows/`, `automations/`, `broadcasts/`, `contacts/`, `pipelines/`, `settings/`, `dashboard/`, `agents/`, `interactive/`, `layout/`, `presence/`, `notifications/`, `tremor/` (vendored charts) |
| `src/components/ui/` | shadcn-style primitives on `@base-ui/react` (button, dialog, input, select...) |
| `src/hooks/` | `use-auth`, `use-realtime`, `use-presence`, `use-broadcast-sending`, notifications, theme, `use-can` |
| `src/lib/whatsapp/` | Meta Graph API client and everything WhatsApp: signature, encryption, send core, broadcasts, templates, identity, media mirror |
| `src/lib/automations/` | Automation engine and builder helpers |
| `src/lib/flows/` | Flow (node graph) engine, validation, layout, templates |
| `src/lib/ai/` | AI reply/draft, providers, knowledge base (FTS + pgvector), usage logging |
| `src/lib/auth/` | Account/role resolution, API-key context, invitations, callback parsing |
| `src/lib/api/v1/` | Public API serializers, pagination, response envelope |
| `src/lib/api-keys/` | Key generation, hashing, scopes, lookup |
| `src/lib/webhooks/` | Outgoing customer webhooks (events, signing, SSRF guard, delivery) |
| `src/lib/contacts/`, `src/lib/inbox/`, `src/lib/conversations/` | Contact dedupe/CSV/tags, inbox selects, reopen logic |
| `src/lib/media/`, `src/lib/storage/` | Media blob cache, filenames, gallery; Supabase Storage uploads |
| `src/lib/supabase/` | Browser and SSR Supabase clients, paged queries |
| `src/lib/dashboard/`, `src/lib/notifications/`, `src/lib/i18n/` | Dashboard queries, browser notifications, server translator |
| `src/i18n/` | next-intl request config |
| `src/types/` | Shared DB row types |
| `messages/` | Translation catalogues `en`, `es`, `ko`, `pt` |
| `supabase/` | `config.toml` (Postgres 17), `full_schema.sql`, `backfill_users.sql`, `ci/verify-schema.sql` |
| `supabase/migrations/` | 46 ordered migrations `001`-`046` |
| `mcp-server/` | `wacrm-mcp` package: `src/index.ts`, `client.ts`, `config.ts`, `tools/` |
| `docs/` | public-api, mcp, multi-waba, docker, auth-emails, whatsapp-connection-troubleshooting |
| `public/` | Static assets, `opus/` voice recorder worker files |
| `.github/` | CI workflows, issue/PR templates, CODEOWNERS, SECURITY, dependabot |

## Entry points
- `src/middleware.ts` - Supabase session refresh on every request; redirects signed-in users away from auth pages and anonymous users away from dashboard paths.
- `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/(dashboard)/layout.tsx` + `dashboard-shell.tsx` - app shell.
- `src/app/api/whatsapp/webhook/route.ts` - Meta webhook (GET verify, POST receive). The heart of inbound processing.
- `src/app/api/v1/*` - public API used by other Testify repos and `mcp-server`.
- `src/app/api/automations/cron/route.ts`, `src/app/api/flows/cron/route.ts` - cron workers over HTTP.
- `next.config.ts` - security headers, `output: "standalone"`, next-intl plugin, `allowedDevOrigins`.
- `mcp-server/src/index.ts` - MCP stdio server (bin `wacrm-mcp`).
- `Dockerfile`, `docker-compose.yml` - container build/run.

## Hot spots
Import fan-in counted over non-test `.ts/.tsx` files (resolving `@/` to `src/` and relative paths).

| File | Imported by N files | What it does |
|---|---|---|
| `src/types/index.ts` | 74 | Shared DB row types (Profile, Contact, Conversation, Message, WhatsAppConfig, MessageTemplate, Broadcast...) |
| `src/lib/utils.ts` | 68 | cn() Tailwind class merge |
| `src/lib/i18n/translate.ts` | 67 | getT(): server-side translator over messages/*.json |
| `src/components/ui/button.tsx` | 52 | Button primitive |
| `src/lib/supabase/client.ts` | 47 | createClient(): browser Supabase client |
| `src/hooks/use-auth.tsx` | 37 | AuthProvider/useAuth: user, profile, account, role context |
| `src/lib/auth/account.ts` | 34 | getCurrentAccount, requireRole, UnauthorizedError/ForbiddenError, toErrorResponse |
| `src/components/ui/input.tsx` | 31 | Input primitive |
| `src/lib/rate-limit.ts` | 24 | In-memory fixed-window rate limiter and RATE_LIMITS presets |
| `src/lib/ai/types.ts` | 22 | AI types and AiError |
| `src/components/ui/dialog.tsx` | 21 | Dialog primitive |
| `src/components/ui/card.tsx` | 20 | Card primitive |
| `src/lib/whatsapp/encryption.ts` | 20 | encrypt/decrypt (AES-256-GCM with ENCRYPTION_KEY), isLegacyFormat |
| `src/components/ui/label.tsx` | 19 | Label primitive |
| `src/lib/whatsapp/meta-api.ts` | 19 | Meta Graph API v21.0 client: send text/media/template/interactive/reaction/typing, register/verify phone, subscribe WABA, templates CRUD, media URL/download, resumable upload |
| `src/lib/whatsapp/interactive.ts` | 15 | Interactive buttons/list payload validation and preview |
| `src/lib/auth/roles.ts` | 14 | Role ladder owner>admin>agent>viewer and can* helpers |
| `src/lib/supabase/server.ts` | 14 | createClient(): SSR cookie-based Supabase client |
| `src/lib/whatsapp/phone-utils.ts` | 13 | Phone normalisation, E.164 checks, variants |
| `src/components/ui/dropdown-menu.tsx` | 12 | Dropdown menu primitive |

Biggest / most central modules (lines): `src/components/automations/automation-builder.tsx` (1637), `src/app/api/whatsapp/webhook/route.ts` (1469), `src/lib/whatsapp/meta-api.ts` (1243), `src/lib/flows/engine.ts` (1213), `src/components/inbox/message-thread.tsx` (1207), `src/components/settings/template-manager.tsx` (1169), `src/lib/automations/engine.ts` (1159), `src/components/settings/whatsapp-config.tsx` (1073), `src/components/flows/forms/node-config-form.tsx` (1065), `src/components/inbox/message-composer.tsx` (912), `src/lib/flows/validate.ts` (807), `src/app/api/whatsapp/config/route.ts` (632).

## Key modules and functions
### Middleware, types, shared
- `src/middleware.ts` - Supabase session refresh, redirects for auth/protected pages
- `src/types/index.ts` - Shared DB row types (Profile, Contact, Conversation, Message, WhatsAppConfig, MessageTemplate, Broadcast...)
- `src/lib/utils.ts` - cn() Tailwind class merge
- `src/lib/i18n/translate.ts` - getT(): server-side translator over messages/*.json
- `src/lib/rate-limit.ts` - In-memory fixed-window rate limiter and RATE_LIMITS presets

### Supabase and hooks
- `src/lib/supabase/client.ts` - createClient(): browser Supabase client
- `src/lib/supabase/server.ts` - createClient(): SSR cookie-based Supabase client
- `src/lib/supabase/paged-query.ts` - fetchAllPages / fetchAllInChunks helpers to beat PostgREST row caps
- `src/hooks/use-auth.tsx` - AuthProvider/useAuth: user, profile, account, role context
- `src/hooks/use-realtime.ts` - Supabase realtime subscription hook
- `src/hooks/use-presence.ts` - Member presence from member_presence + realtime
- `src/hooks/use-can.ts` - useCan(): role-based UI permission checks
- `src/hooks/use-broadcast-sending.ts` - Client-driven broadcast fan-out with variable resolution

### Auth, roles, API keys
- `src/lib/auth/account.ts` - getCurrentAccount, requireRole, UnauthorizedError/ForbiddenError, toErrorResponse
- `src/lib/auth/roles.ts` - Role ladder owner>admin>agent>viewer and can* helpers
- `src/lib/auth/api-context.ts` - requireApiKey(): Bearer wacrm_live_ key auth, scope check, rate limit for /api/v1
- `src/lib/auth/invitations.ts` - Invite token generation, hashing, URL and expiry
- `src/lib/auth/callback.ts` - Parse Supabase email links and safe redirect paths
- `src/lib/api-keys/keys.ts` - generateApiKey, hashApiKey, timingSafeHexEqual
- `src/lib/api-keys/scopes.ts` - API_SCOPES list and hasScope
- `src/lib/api-keys/store.ts` - findActiveKeyByHash, touchLastUsed

### Public API helpers
- `src/lib/api/v1/respond.ts` - Public API envelope: ok, okList, fail, ApiError
- `src/lib/api/v1/contacts.ts` - Public API contact find-or-create, tags, serializer
- `src/lib/api/v1/conversations.ts` - Public API conversation/message serializers
- `src/lib/api/v1/pagination.ts` - Keyset cursor pagination

### WhatsApp / Meta
- `src/lib/whatsapp/meta-api.ts` - Meta Graph API v21.0 client: send text/media/template/interactive/reaction/typing, register/verify phone, subscribe WABA, templates CRUD, media URL/download, resumable upload
- `src/lib/whatsapp/webhook-signature.ts` - verifyMetaWebhookSignature(): HMAC-SHA256 against META_APP_SECRET list
- `src/lib/whatsapp/encryption.ts` - encrypt/decrypt (AES-256-GCM with ENCRYPTION_KEY), isLegacyFormat
- `src/lib/whatsapp/send-message.ts` - sendMessageToConversation(): shared validate, send to Meta, persist, pause flows (used by dashboard and /api/v1)
- `src/lib/whatsapp/resolve-conversation.ts` - resolveConversationByPhone(): find-or-create contact and conversation for /api/v1/messages
- `src/lib/whatsapp/broadcast-core.ts` - createBroadcast, deliverBroadcast, finalizeBroadcastStatus
- `src/lib/whatsapp/broadcast-resume.ts` - Plan/claim/release server-side broadcast resume
- `src/lib/whatsapp/template-webhook.ts` - handleTemplateWebhookChange(): Meta template status/quality webhook events
- `src/lib/whatsapp/template-validators.ts` - Template name/body/header/buttons validators
- `src/lib/whatsapp/template-components.ts` - buildMetaTemplatePayload() for template submit
- `src/lib/whatsapp/template-send-builder.ts` - buildSendComponents() for template sends
- `src/lib/whatsapp/template-header-handle.ts` - ensureMediaHeaderHandle(): resumable upload for media headers
- `src/lib/whatsapp/mirror-inbound-media.ts` - Copy inbound media into the chat-media storage bucket
- `src/lib/whatsapp/wa-identity.ts` - Inbound identity (phone vs business-scoped user id) and send target
- `src/lib/whatsapp/phone-utils.ts` - Phone normalisation, E.164 checks, variants
- `src/lib/whatsapp/interactive.ts` - Interactive buttons/list payload validation and preview
- `src/lib/whatsapp/meta-error-explain.ts` - Human-readable explanations of Meta errors
- `src/lib/whatsapp/waba-pairing.ts` - Check phone belongs to WABA and app subscription state

### Automations
- `src/lib/automations/engine.ts` - runAutomationsForTrigger, resumePendingExecution, resumeAwaitingReply, expireAwaitingReplies
- `src/lib/automations/meta-send.ts` - engineSendText/Template/Interactive for automations
- `src/lib/automations/steps-tree.ts` - loadStepsTree, replaceSteps, insertSteps
- `src/lib/automations/validate.ts` - validateStepsForActivation, validateTriggerForActivation
- `src/lib/automations/templates.ts` - AUTOMATION_TEMPLATES starter definitions

### Flows
- `src/lib/flows/engine.ts` - dispatchInboundToFlows(): run flow node graph on inbound messages
- `src/lib/flows/meta-send.ts` - loadAccountMetaCredentials and engineSend* for flows
- `src/lib/flows/validate.ts` - validateFlowForActivation, reachableFromEntry
- `src/lib/flows/types.ts` - Flow node/trigger/run types and DEFAULT_FALLBACK_POLICY
- `src/lib/flows/templates.ts` - Flow template gallery

### AI
- `src/lib/ai/auto-reply.ts` - dispatchInboundToAiReply(): eligibility gates, generate, send, handoff
- `src/lib/ai/generate.ts` - generateReply(): provider dispatch and output parsing
- `src/lib/ai/config.ts` - loadAiConfig, loadEmbeddingsKey (decrypts keys)
- `src/lib/ai/knowledge.ts` - ingestDocument, retrieveKnowledge (FTS + pgvector)
- `src/lib/ai/embeddings.ts` - embedTexts() via OpenAI embeddings
- `src/lib/ai/handoff.ts` - buildHandoffSummary(): summary posted when the AI hands a thread to a human
- `src/lib/ai/providers/openai.ts` - generateOpenAi()
- `src/lib/ai/providers/anthropic.ts` - generateAnthropic()
- `src/lib/ai/providers/openai-compatible.ts` - generateOpenAiCompatible() with base URL guard

### Outgoing webhooks, storage, contacts, misc
- `src/lib/webhooks/deliver.ts` - dispatchWebhookEvent(): signed POST to account webhook endpoints, failure tracking
- `src/lib/webhooks/sign.ts` - buildSignatureHeader / verifySignatureHeader (X-Wacrm-Signature)
- `src/lib/webhooks/ssrf.ts` - isDeliverableUrl(): block private/reserved targets
- `src/lib/webhooks/events.ts` - WEBHOOK_EVENTS list
- `src/lib/storage/upload-media.ts` - uploadAccountMedia / deleteAccountMedia in Supabase Storage
- `src/lib/contacts/tag-events.ts` - addContactTagAndDispatch(): tag + tag_added automations
- `src/lib/contacts/dedupe.ts` - Contact de-duplication by phone
- `src/lib/broadcast-audience.ts` - resolveAudienceContacts() by tags/custom fields/CSV
- `src/lib/dashboard/queries.ts` - Dashboard metrics and chart queries
- `src/lib/inbox/conversations.ts` - CONVERSATION_SELECT and normalisers

### Big UI components
- `src/components/automations/automation-builder.tsx` - Automation builder UI (largest component)
- `src/components/inbox/message-thread.tsx` - Inbox message thread with realtime
- `src/components/inbox/message-composer.tsx` - Composer: text, media, voice, templates, quick replies, AI draft
- `src/components/settings/whatsapp-config.tsx` - WhatsApp connection settings UI
- `src/components/settings/template-manager.tsx` - Message template manager UI
- `src/components/flows/flow-canvas.tsx` - React Flow canvas for flows
- `src/components/flows/forms/node-config-form.tsx` - Flow node config forms

### MCP server
- `mcp-server/src/index.ts` - MCP stdio server entry (registers tools)
- `mcp-server/src/client.ts` - WacrmClient: thin REST client over /api/v1
- `mcp-server/src/config.ts` - loadConfig() from WACRM_* env
- `mcp-server/src/tools/read.ts` - whoami, list/get contacts, conversations, messages tools
- `mcp-server/src/tools/write.ts` - send_message, create/update_contact tools (gated by WACRM_ENABLE_WRITES)
- `mcp-server/src/tools/broadcast.ts` - send_broadcast, get_broadcast tools (gated)

### Webhook route internals (`src/app/api/whatsapp/webhook/route.ts`)
- `GET` - matches `hub.verify_token` against every `whatsapp_config.verify_token` (decrypted), upgrades legacy-encrypted tokens to GCM.
- `POST` - reads raw body, `verifyMetaWebhookSignature` (401 on mismatch), returns 200 immediately and runs `processWebhook` inside Next `after()` (`maxDuration = 60`).
- `processWebhook` - template events go to `handleTemplateWebhookChange`; `statuses` go to `handleStatusUpdate` (status ladder pending>sent>delivered>read>replied, updates `messages` and `broadcast_recipients`, emits `message.status_updated`); `messages` resolve `whatsapp_config` by `phone_number_id` then `processMessage`.
- `processMessage` - identity resolution, `findOrCreateContact`, `findOrCreateConversation` (emits `conversation.created`), `parseMessageContent` (media verified via Meta and optionally mirrored to `chat-media`), `bump_conversation_on_inbound` RPC, reactions, `dispatchInboundToFlows`, `runAutomationsForTrigger` (new_contact_created, first_inbound_message, keyword/message triggers, interactive_reply), `dispatchInboundToAiReply`, then `message.received` webhook.

## API routes
Methods are the exported handlers in each `route.ts`. Dashboard routes authenticate by Supabase cookie session and check roles with `requireRole`; `/api/v1/*` uses `Authorization: Bearer wacrm_live_...` API keys with scopes (`messages:send`, `messages:read`, `contacts:read`, `contacts:write`, `conversations:read`, `broadcasts:send`, `webhooks:manage`).

### Account and members
| Method | Path | File | What it does |
|---|---|---|---|
| DELETE | `/api/account/api-keys/[id]` | `src/app/api/account/api-keys/[id]/route.ts` | Soft-revoke a public API key (sets revoked_at). Admin+. |
| GET | `/api/account/api-keys` | `src/app/api/account/api-keys/route.ts` | List the account's API keys (safe columns only). Any member. |
| POST | `/api/account/api-keys` | `src/app/api/account/api-keys/route.ts` | Mint a new wacrm_live_ API key; plaintext returned once. Admin+. |
| DELETE | `/api/account/invitations/[id]` | `src/app/api/account/invitations/[id]/route.ts` | Hard-delete a pending invitation. Admin+. |
| GET | `/api/account/invitations` | `src/app/api/account/invitations/route.ts` | List outstanding invitations. Admin+. |
| POST | `/api/account/invitations` | `src/app/api/account/invitations/route.ts` | Create an invite link (token hash stored, plaintext returned once). Admin+. |
| PATCH | `/api/account/members/[userId]` | `src/app/api/account/members/[userId]/route.ts` | Change a member's role via set_member_role RPC. Admin+. |
| DELETE | `/api/account/members/[userId]` | `src/app/api/account/members/[userId]/route.ts` | Remove a member via remove_account_member RPC. Admin+. |
| GET | `/api/account/members` | `src/app/api/account/members/route.ts` | List account members (email only for admin+). |
| GET | `/api/account` | `src/app/api/account/route.ts` | Current caller's account and role. |
| PATCH | `/api/account` | `src/app/api/account/route.ts` | Rename the account. Admin+. |
| POST | `/api/account/transfer-ownership` | `src/app/api/account/transfer-ownership/route.ts` | Transfer ownership via transfer_account_ownership RPC. Owner only. |

### Invitations
| Method | Path | File | What it does |
|---|---|---|---|
| GET | `/api/invitations/[token]/peek` | `src/app/api/invitations/[token]/peek/route.ts` | Public: preview an invitation (account name, role) via peek_invitation RPC. |
| POST | `/api/invitations/[token]/redeem` | `src/app/api/invitations/[token]/redeem/route.ts` | Join the inviter's account via redeem_invitation RPC. |

### AI
| Method | Path | File | What it does |
|---|---|---|---|
| POST | `/api/ai/autoreply/[conversationId]` | `src/app/api/ai/autoreply/[conversationId]/route.ts` | Pause/resume the AI auto-reply bot for one conversation (inbox Take over / Resume AI). Agent+. |
| GET | `/api/ai/config` | `src/app/api/ai/config/route.ts` | Read AI provider config (never returns the key, only has_key). |
| POST | `/api/ai/config` | `src/app/api/ai/config/route.ts` | Save AI provider/model/key/system prompt (key encrypted). Admin+. |
| DELETE | `/api/ai/config` | `src/app/api/ai/config/route.ts` | Remove the account's AI config. Admin+. |
| POST | `/api/ai/draft` | `src/app/api/ai/draft/route.ts` | Generate a suggested reply for the composer (read-only). Agent+. |
| GET | `/api/ai/knowledge/[id]` | `src/app/api/ai/knowledge/[id]/route.ts` | Read one knowledge-base document. |
| PATCH | `/api/ai/knowledge/[id]` | `src/app/api/ai/knowledge/[id]/route.ts` | Update a knowledge-base document and re-index it. |
| DELETE | `/api/ai/knowledge/[id]` | `src/app/api/ai/knowledge/[id]/route.ts` | Delete a knowledge-base document. |
| POST | `/api/ai/knowledge/reindex` | `src/app/api/ai/knowledge/reindex/route.ts` | Re-chunk and re-embed every document in the account. Admin+. |
| GET | `/api/ai/knowledge` | `src/app/api/ai/knowledge/route.ts` | List knowledge-base documents. |
| POST | `/api/ai/knowledge` | `src/app/api/ai/knowledge/route.ts` | Create a knowledge-base document (chunk + embed). |
| POST | `/api/ai/playground` | `src/app/api/ai/playground/route.ts` | Test-chat with the account's AI agent without WhatsApp. Agent+. |
| POST | `/api/ai/test` | `src/app/api/ai/test/route.ts` | Validate a provider/model/key without saving. Admin+. |
| GET | `/api/ai/usage` | `src/app/api/ai/usage/route.ts` | Token-spend summary over the last N days. Admin+. |

### Automations
| Method | Path | File | What it does |
|---|---|---|---|
| POST | `/api/automations/[id]/duplicate` | `src/app/api/automations/[id]/duplicate/route.ts` | Clone an automation and its steps within the caller's account. Agent+. |
| GET | `/api/automations/[id]` | `src/app/api/automations/[id]/route.ts` | Read one automation with its step tree. |
| PATCH | `/api/automations/[id]` | `src/app/api/automations/[id]/route.ts` | Update an automation and replace its steps (validates on activation). |
| DELETE | `/api/automations/[id]` | `src/app/api/automations/[id]/route.ts` | Delete an automation. |
| GET | `/api/automations/cron` | `src/app/api/automations/cron/route.ts` | Cron: drain due automation_pending_executions and expire awaiting-reply runs. Needs x-cron-secret = AUTOMATION_CRON_SECRET. |
| POST | `/api/automations/engine` | `src/app/api/automations/engine/route.ts` | Manually fire automations for a trigger in the caller's account. |
| GET | `/api/automations` | `src/app/api/automations/route.ts` | List the account's automations. |
| POST | `/api/automations` | `src/app/api/automations/route.ts` | Create an automation (optionally from a template). Agent+. |

### Contacts
| Method | Path | File | What it does |
|---|---|---|---|
| POST | `/api/contacts/[id]/tags` | `src/app/api/contacts/[id]/tags/route.ts` | Add a tag to a contact and dispatch tag_added automations. |
| DELETE | `/api/contacts/[id]/tags` | `src/app/api/contacts/[id]/tags/route.ts` | Remove a tag from a contact. |

### Flows
| Method | Path | File | What it does |
|---|---|---|---|
| POST | `/api/flows/[id]/activate` | `src/app/api/flows/[id]/activate/route.ts` | Set flow status draft/active/archived; activation runs the full validator. |
| GET | `/api/flows/[id]` | `src/app/api/flows/[id]/route.ts` | Fetch one flow with its nodes. |
| PUT | `/api/flows/[id]` | `src/app/api/flows/[id]/route.ts` | Replace flow settings and full node graph. |
| DELETE | `/api/flows/[id]` | `src/app/api/flows/[id]/route.ts` | Hard-delete a flow (cascades nodes, runs, events). |
| GET | `/api/flows/[id]/runs` | `src/app/api/flows/[id]/runs/route.ts` | Newest-first flow runs with event timelines. |
| GET | `/api/flows/cron` | `src/app/api/flows/cron/route.ts` | Cron: mark stale active flow runs timed_out. Needs x-cron-secret = AUTOMATION_CRON_SECRET. |
| GET | `/api/flows` | `src/app/api/flows/route.ts` | List the caller's flows. |
| POST | `/api/flows` | `src/app/api/flows/route.ts` | Create a draft flow (blank or cloned from a template). |
| GET | `/api/flows/templates` | `src/app/api/flows/templates/route.ts` | Static flow template gallery. |

### Quick replies
| Method | Path | File | What it does |
|---|---|---|---|
| PATCH | `/api/quick-replies/[id]` | `src/app/api/quick-replies/[id]/route.ts` | Update a quick reply (account-scoped). |
| DELETE | `/api/quick-replies/[id]` | `src/app/api/quick-replies/[id]/route.ts` | Delete a quick reply. |
| GET | `/api/quick-replies` | `src/app/api/quick-replies/route.ts` | List quick replies (text or interactive). |
| POST | `/api/quick-replies` | `src/app/api/quick-replies/route.ts` | Create a quick reply. Agent+. |

### Public API v1
| Method | Path | File | What it does |
|---|---|---|---|
| GET | `/api/v1/broadcasts/[id]` | `src/app/api/v1/broadcasts/[id]/route.ts` | Public API: broadcast status and counts (scope broadcasts:send). |
| POST | `/api/v1/broadcasts` | `src/app/api/v1/broadcasts/route.ts` | Public API: launch a template broadcast to 1..1000 recipients (scope broadcasts:send). |
| GET | `/api/v1/contacts/[id]` | `src/app/api/v1/contacts/[id]/route.ts` | Public API: read a contact (contacts:read). |
| PATCH | `/api/v1/contacts/[id]` | `src/app/api/v1/contacts/[id]/route.ts` | Public API: update a contact / replace tags (contacts:write). |
| GET | `/api/v1/contacts` | `src/app/api/v1/contacts/route.ts` | Public API: keyset-paginated contact list with search/tag filters (contacts:read). |
| POST | `/api/v1/contacts` | `src/app/api/v1/contacts/route.ts` | Public API: find-or-create contact by phone (contacts:write). |
| GET | `/api/v1/conversations/[id]/messages` | `src/app/api/v1/conversations/[id]/messages/route.ts` | Public API: a conversation's messages, newest first (messages:read). |
| GET | `/api/v1/conversations/[id]` | `src/app/api/v1/conversations/[id]/route.ts` | Public API: read one conversation (conversations:read). |
| GET | `/api/v1/conversations` | `src/app/api/v1/conversations/route.ts` | Public API: list conversations with status/contact filters (conversations:read). |
| GET | `/api/v1/me` | `src/app/api/v1/me/route.ts` | Public API: identity probe; returns account and key scopes. |
| POST | `/api/v1/messages` | `src/app/api/v1/messages/route.ts` | Public API: send a WhatsApp message (text/template/media) to a phone number; resolves or creates contact+conversation (messages:send). Called by monorepo apps/api and forge-auth. |
| GET | `/api/v1/webhooks/[id]` | `src/app/api/v1/webhooks/[id]/route.ts` | Public API: read an outgoing webhook endpoint (webhooks:manage). |
| PATCH | `/api/v1/webhooks/[id]` | `src/app/api/v1/webhooks/[id]/route.ts` | Public API: update url/events/is_active. |
| DELETE | `/api/v1/webhooks/[id]` | `src/app/api/v1/webhooks/[id]/route.ts` | Public API: remove a webhook endpoint. |
| GET | `/api/v1/webhooks` | `src/app/api/v1/webhooks/route.ts` | Public API: list webhook endpoints (webhooks:manage). |
| POST | `/api/v1/webhooks` | `src/app/api/v1/webhooks/route.ts` | Public API: register a webhook endpoint; signing secret returned once. |

### WhatsApp
| Method | Path | File | What it does |
|---|---|---|---|
| POST | `/api/whatsapp/broadcast/[id]/resume` | `src/app/api/whatsapp/broadcast/[id]/resume/route.ts` | Server-side resume / retry-failed delivery of an existing broadcast. |
| POST | `/api/whatsapp/broadcast` | `src/app/api/whatsapp/broadcast/route.ts` | Dashboard: create and send a template broadcast batch. |
| GET | `/api/whatsapp/config` | `src/app/api/whatsapp/config/route.ts` | Read the account's WhatsApp connection state (token never returned). |
| POST | `/api/whatsapp/config` | `src/app/api/whatsapp/config/route.ts` | Save WhatsApp Cloud API settings: verify phone with Meta, register, subscribe WABA to app, encrypt token. Admin+. |
| DELETE | `/api/whatsapp/config` | `src/app/api/whatsapp/config/route.ts` | Disconnect WhatsApp. |
| GET | `/api/whatsapp/config/verify-registration` | `src/app/api/whatsapp/config/verify-registration/route.ts` | Diagnostic: checks the saved number is reachable on Meta's side. |
| GET | `/api/whatsapp/media/[mediaId]` | `src/app/api/whatsapp/media/[mediaId]/route.ts` | Proxy: fetch inbound media from Meta with the account token and stream it. |
| POST | `/api/whatsapp/react` | `src/app/api/whatsapp/react/route.ts` | Send an emoji reaction to Meta and mirror it into message_reactions. |
| POST | `/api/whatsapp/send` | `src/app/api/whatsapp/send/route.ts` | Dashboard outbound send (by conversation_id or contact_id); delegates to sendMessageToConversation. Rate limited. |
| PATCH | `/api/whatsapp/templates/[id]` | `src/app/api/whatsapp/templates/[id]/route.ts` | Edit and resubmit a Meta message template. |
| DELETE | `/api/whatsapp/templates/[id]` | `src/app/api/whatsapp/templates/[id]/route.ts` | Delete a template on Meta and locally. |
| POST | `/api/whatsapp/templates/submit` | `src/app/api/whatsapp/templates/submit/route.ts` | Validate and submit a new template to Meta, upsert local row. |
| POST | `/api/whatsapp/templates/sync` | `src/app/api/whatsapp/templates/sync/route.ts` | Pull templates from Meta into message_templates. |
| GET | `/api/whatsapp/webhook` | `src/app/api/whatsapp/webhook/route.ts` | Meta webhook verification (hub.mode/hub.verify_token/hub.challenge) against encrypted verify tokens in whatsapp_config. |
| POST | `/api/whatsapp/webhook` | `src/app/api/whatsapp/webhook/route.ts` | Meta webhook receiver: verifies X-Hub-Signature-256, then in after() handles template events, status updates, inbound messages (contacts, conversations, media mirror, flows, automations, AI reply, outgoing webhooks). |

### Auth
| Method | Path | File | What it does |
|---|---|---|---|
| GET | `/auth/callback` | `src/app/auth/callback/route.ts` | Supabase email-link landing (sign-up confirmation, password reset, invite, magic link). |

Total: 83 method+path pairs in 55 route files.

### Pages
| Path | File |
|---|---|
| `/forgot-password` | `src/app/(auth)/forgot-password/page.tsx` |
| `/login` | `src/app/(auth)/login/page.tsx` |
| `/reset-password` | `src/app/(auth)/reset-password/page.tsx` |
| `/signup` | `src/app/(auth)/signup/page.tsx` |
| `/agents` | `src/app/(dashboard)/agents/page.tsx` |
| `/automations/[id]/edit` | `src/app/(dashboard)/automations/[id]/edit/page.tsx` |
| `/automations/[id]/logs` | `src/app/(dashboard)/automations/[id]/logs/page.tsx` |
| `/automations/new` | `src/app/(dashboard)/automations/new/page.tsx` |
| `/automations` | `src/app/(dashboard)/automations/page.tsx` |
| `/broadcasts/[id]` | `src/app/(dashboard)/broadcasts/[id]/page.tsx` |
| `/broadcasts/new` | `src/app/(dashboard)/broadcasts/new/page.tsx` |
| `/broadcasts` | `src/app/(dashboard)/broadcasts/page.tsx` |
| `/contacts` | `src/app/(dashboard)/contacts/page.tsx` |
| `/dashboard` | `src/app/(dashboard)/dashboard/page.tsx` |
| `/flows/[id]` | `src/app/(dashboard)/flows/[id]/page.tsx` |
| `/flows/[id]/runs` | `src/app/(dashboard)/flows/[id]/runs/page.tsx` |
| `/flows` | `src/app/(dashboard)/flows/page.tsx` |
| `/inbox` | `src/app/(dashboard)/inbox/page.tsx` |
| `/notifications` | `src/app/(dashboard)/notifications/page.tsx` |
| `/pipelines` | `src/app/(dashboard)/pipelines/page.tsx` |
| `/settings` | `src/app/(dashboard)/settings/page.tsx` |
| `/join/[token]` | `src/app/join/[token]/page.tsx` |
| `/` | `src/app/page.tsx` |

### Public health (status page)
| Method | Path | File | What it does |
|---|---|---|---|
| GET | `/api/health/public` | `src/app/api/health/public/route.ts` | Public ok/degraded/down report, no sign-in (`docs/testing/features/api/health-public.md`) |

## Database
Supabase Postgres 17 (`supabase/config.toml`), accessed with `@supabase/supabase-js` / `@supabase/ssr` (no ORM). Schema source of truth: `supabase/migrations/001_initial_schema.sql` .. `046_ai_openai_compatible.sql`. `supabase/full_schema.sql` is a concatenation of migrations **001-042 only** (043-046 are not in it). Extensions: `uuid-ossp`, `vector` (pgvector). Row level security on every table; migration 017 added `account_id` tenancy to most tables (older rows also keep `user_id` as author). Storage buckets: `avatars` (008), `flow-media` (016), `chat-media` (023/039); 043 makes reads member-scoped. Server code that bypasses RLS uses the service-role client and must filter by `account_id`.

| Table | Key fields / purpose | Created in | Used by (non-test code) |
|---|---|---|---|
| `profiles` | user_id, full_name, email, avatar_url, role, account_id; one per auth user (handle_new_user trigger) | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/inbox/page.tsx`, `src/app/api/account/members/route.ts`, `src/app/api/ai/config/route.ts`, `src/app/api/automations/route.ts` (+11 more) |
| `accounts` | name, owner_user_id; tenant for multi-user sharing | `supabase/migrations/017_account_sharing.sql` | `src/app/api/account/route.ts`, `src/components/settings/deals-settings.tsx`, `src/hooks/use-auth.tsx`, `src/lib/api-keys/store.ts` (+3 more) |
| `account_invitations` | account_id, token_hash, role, expires_at, accepted_at | `supabase/migrations/017_account_sharing.sql` | `src/app/api/account/invitations/[id]/route.ts`, `src/app/api/account/invitations/route.ts` |
| `contacts` | account_id, phone, name, email, company, WhatsApp business-scoped user id (040) | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/contacts/page.tsx`, `src/app/api/v1/contacts/[id]/route.ts`, `src/app/api/v1/contacts/route.ts`, `src/app/api/whatsapp/send/route.ts` (+19 more) |
| `tags` | account_id, name, color | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/contacts/page.tsx`, `src/components/automations/automation-builder.tsx`, `src/components/broadcasts/step2-select-audience.tsx`, `src/components/contacts/contact-detail-view.tsx` (+7 more) |
| `contact_tags` | contact_id, tag_id join table | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/contacts/page.tsx`, `src/components/contacts/contact-detail-view.tsx`, `src/components/inbox/contact-sidebar.tsx`, `src/lib/api/v1/contacts.ts` (+5 more) |
| `custom_fields` | field_name, field_type, field_options | `supabase/migrations/001_initial_schema.sql` | `src/components/automations/automation-builder.tsx`, `src/components/broadcasts/step2-select-audience.tsx`, `src/components/broadcasts/step3-personalize.tsx`, `src/components/contacts/contact-detail-view.tsx` (+3 more) |
| `contact_custom_values` | contact_id, custom_field_id, value | `supabase/migrations/001_initial_schema.sql` | `src/components/broadcasts/step3-personalize.tsx`, `src/components/contacts/contact-detail-view.tsx`, `src/hooks/use-broadcast-sending.ts`, `src/lib/automations/engine.ts` (+1 more) |
| `contact_notes` | contact_id, user_id, note_text | `supabase/migrations/001_initial_schema.sql` | `src/components/contacts/contact-detail-view.tsx`, `src/components/inbox/contact-sidebar.tsx` |
| `conversations` | contact_id, status (open/pending/closed), assigned_agent_id, last_message_*, unread_count, AI pause fields | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/inbox/page.tsx`, `src/app/api/ai/autoreply/[conversationId]/route.ts`, `src/app/api/ai/draft/route.ts`, `src/app/api/v1/conversations/[id]/messages/route.ts` (+20 more) |
| `messages` | conversation_id, sender_type, content_type, content_text, media_url, template_name, message_id (Meta wamid), status, failure reason (042) | `supabase/migrations/001_initial_schema.sql` | `src/app/api/v1/conversations/[id]/messages/route.ts`, `src/app/api/whatsapp/react/route.ts`, `src/app/api/whatsapp/webhook/route.ts`, `src/components/inbox/message-thread.tsx` (+6 more) |
| `message_reactions` | message_id, actor_type (agent/customer), emoji | `supabase/migrations/009_message_actions.sql` | `src/app/api/whatsapp/react/route.ts`, `src/app/api/whatsapp/webhook/route.ts`, `src/components/inbox/message-thread.tsx` |
| `whatsapp_config` | account_id, phone_number_id (unique), waba_id, encrypted access_token and verify_token, status, registration fields, mirror_inbound_media | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/inbox/page.tsx`, `src/app/api/whatsapp/broadcast/route.ts`, `src/app/api/whatsapp/config/route.ts`, `src/app/api/whatsapp/config/verify-registration/route.ts` (+16 more) |
| `message_templates` | name, language, category, header/body/footer/buttons, Meta status and meta_template_id | `supabase/migrations/001_initial_schema.sql` | `src/app/api/whatsapp/templates/[id]/route.ts`, `src/app/api/whatsapp/templates/submit/route.ts`, `src/app/api/whatsapp/templates/sync/route.ts`, `src/components/automations/automation-builder.tsx` (+6 more) |
| `pipelines` | name | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/pipelines/page.tsx`, `src/components/automations/automation-builder.tsx`, `src/components/pipelines/pipeline-settings.tsx` |
| `pipeline_stages` | pipeline_id, name, position, color | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/pipelines/page.tsx`, `src/components/automations/automation-builder.tsx`, `src/components/pipelines/pipeline-settings.tsx`, `src/lib/dashboard/queries.ts` |
| `deals` | pipeline_id, stage_id, contact_id, value, currency, status | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/pipelines/page.tsx`, `src/components/contacts/contact-detail-view.tsx`, `src/components/inbox/contact-sidebar.tsx`, `src/components/pipelines/deal-form.tsx` (+3 more) |
| `broadcasts` | template_name, audience_filter, status, sent/delivered/read/replied/failed counts, delivery lock (038) | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/broadcasts/[id]/page.tsx`, `src/app/(dashboard)/broadcasts/new/page.tsx`, `src/app/(dashboard)/broadcasts/page.tsx`, `src/app/api/v1/broadcasts/[id]/route.ts` (+4 more) |
| `broadcast_recipients` | broadcast_id, contact_id, status ladder, wamid (003), timestamps | `supabase/migrations/001_initial_schema.sql` | `src/app/(dashboard)/broadcasts/[id]/page.tsx`, `src/app/api/whatsapp/webhook/route.ts`, `src/hooks/use-broadcast-sending.ts`, `src/lib/whatsapp/broadcast-core.ts` (+1 more) |
| `automations` | trigger_type, trigger_config, is_active, execution_count | `supabase/migrations/006_automations.sql` | `src/app/(dashboard)/automations/[id]/logs/page.tsx`, `src/app/(dashboard)/automations/page.tsx`, `src/app/api/automations/[id]/duplicate/route.ts`, `src/app/api/automations/[id]/route.ts` (+3 more) |
| `automation_steps` | automation_id, parent_step_id, branch, step_type, step_config, position (tree) | `supabase/migrations/006_automations.sql` | `src/app/api/automations/[id]/duplicate/route.ts`, `src/lib/automations/engine.ts`, `src/lib/automations/steps-tree.ts` |
| `automation_logs` | automation run log: steps_executed, status, error | `supabase/migrations/006_automations.sql` | `src/app/(dashboard)/automations/[id]/logs/page.tsx`, `src/lib/automations/engine.ts`, `src/lib/dashboard/queries.ts` |
| `automation_pending_executions` | delayed / awaiting-reply automation continuations drained by cron (045 adds wait-for-reply) | `supabase/migrations/006_automations.sql` | `src/app/api/automations/cron/route.ts`, `src/lib/automations/engine.ts` |
| `flows` | status, trigger_type, entry_node_id, fallback_policy | `supabase/migrations/010_flows.sql` | `src/app/api/flows/[id]/activate/route.ts`, `src/app/api/flows/[id]/route.ts`, `src/app/api/flows/[id]/runs/route.ts`, `src/app/api/flows/route.ts` (+1 more) |
| `flow_nodes` | flow_id, node_key, node_type, config, canvas position | `supabase/migrations/010_flows.sql` | `src/app/api/flows/[id]/activate/route.ts`, `src/app/api/flows/[id]/route.ts`, `src/app/api/flows/route.ts`, `src/lib/flows/engine.ts` |
| `flow_runs` | flow_id, contact_id, status, current_node_key, vars; one active run per contact | `supabase/migrations/010_flows.sql` | `src/app/api/flows/[id]/runs/route.ts`, `src/app/api/flows/cron/route.ts`, `src/lib/flows/engine.ts`, `src/lib/whatsapp/send-message.ts` |
| `flow_run_events` | flow_run_id, event_type, payload audit timeline | `supabase/migrations/010_flows.sql` | `src/app/api/flows/[id]/runs/route.ts`, `src/app/api/flows/cron/route.ts`, `src/lib/flows/engine.ts` |
| `member_presence` | user_id, account_id, status, last_seen_at | `supabase/migrations/024_member_presence.sql` | `src/hooks/use-presence.ts` |
| `api_keys` | account_id, key_prefix, key_hash, scopes, expires_at, revoked_at | `supabase/migrations/026_api_keys.sql` | `src/app/api/account/api-keys/[id]/route.ts`, `src/app/api/account/api-keys/route.ts`, `src/lib/api-keys/store.ts` |
| `notifications` | user_id, type, conversation_id, title, body, read_at | `supabase/migrations/027_notifications.sql` | `src/app/(dashboard)/notifications/page.tsx`, `src/hooks/use-unread-notifications.ts` |
| `webhook_endpoints` | url, encrypted secret, events, is_active, failure_count | `supabase/migrations/028_webhook_endpoints.sql` | `src/app/api/v1/webhooks/[id]/route.ts`, `src/app/api/v1/webhooks/route.ts`, `src/lib/webhooks/deliver.ts` |
| `ai_configs` | provider, model, encrypted api_key, system_prompt, auto-reply settings, base_url (046) | `supabase/migrations/029_ai_reply.sql` | `src/app/api/ai/config/route.ts`, `src/app/api/ai/test/route.ts`, `src/lib/ai/config.ts` |
| `ai_knowledge_documents` | title, content | `supabase/migrations/030_ai_knowledge.sql` | `src/app/api/ai/knowledge/[id]/route.ts`, `src/app/api/ai/knowledge/reindex/route.ts`, `src/app/api/ai/knowledge/route.ts` |
| `ai_knowledge_chunks` | document_id, chunk_index, content, fts tsvector, embedding (pgvector) | `supabase/migrations/030_ai_knowledge.sql` | `src/lib/ai/knowledge.ts` |
| `ai_usage_log` | mode, provider, model, token counts | `supabase/migrations/033_ai_reply_polish.sql` | `src/app/api/ai/usage/route.ts`, `src/lib/ai/usage.ts` |
| `quick_replies` | title, kind (text/interactive), content_text, interactive_payload | `supabase/migrations/035_interactive_messages.sql` | `src/app/api/quick-replies/[id]/route.ts`, `src/app/api/quick-replies/route.ts` |

Postgres functions called as RPCs: `bump_conversation_on_inbound` (webhook), `claim_ai_reply_slot` (AI auto-reply), `create_broadcast_with_recipients` (broadcast-core), `filter_contacts_by_tags` (contacts page), `increment_automation_execution_count`, `increment_flow_execution_count`, `match_ai_knowledge_fts`, `match_ai_knowledge_semantic`, `peek_invitation`, `redeem_invitation`, `set_member_role`, `remove_account_member`, `transfer_account_ownership`, `record_webhook_failure`, `touch_presence`. Trigger/internal functions include `handle_new_user`, `is_account_member`, `notify_conversation_assigned`, `recompute_broadcast_counts`, `broadcast_recipient_aggregate_trigger`, `merge_duplicate_contacts`, `merge_duplicate_conversations`, `enforce_profile_privilege_columns`, `update_updated_at_column`.

## Environment variables
Names only. Template: `.env.local.example` (app) and `mcp-server/.env.example`.

| Name | Used in | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | src/lib/supabase/client.ts, src/lib/supabase/server.ts, src/middleware.ts, src/lib/{ai,flows,automations}/admin-client.ts, src/app/api/whatsapp/webhook/route.ts, src/app/api/whatsapp/config/route.ts | Supabase project URL (also a Docker build arg) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | src/lib/supabase/client.ts, src/lib/supabase/server.ts, src/middleware.ts | Supabase anon key for browser/SSR clients |
| `SUPABASE_SERVICE_ROLE_KEY` | src/lib/{ai,flows,automations}/admin-client.ts, src/app/api/whatsapp/webhook/route.ts, src/app/api/whatsapp/config/route.ts | Service-role key (bypasses RLS) for webhook, engines, public API |
| `ENCRYPTION_KEY` | src/lib/whatsapp/encryption.ts, src/lib/ai/config.ts, src/app/api/whatsapp/config/route.ts | 64-hex AES-256-GCM key for WhatsApp tokens, AI keys, webhook secrets |
| `META_APP_SECRET` | src/lib/whatsapp/webhook-signature.ts | Meta app secret(s), comma-separated, to verify X-Hub-Signature-256 on webhooks |
| `META_APP_ID` | src/lib/whatsapp/meta-api.ts, src/lib/whatsapp/template-header-handle.ts, src/lib/whatsapp/waba-pairing.ts, src/app/api/whatsapp/config/route.ts, src/app/api/whatsapp/templates/submit/route.ts | Meta app id for resumable media upload (template headers) and WABA subscription check |
| `AUTOMATION_CRON_SECRET` | src/app/api/automations/cron/route.ts, src/app/api/flows/cron/route.ts | Shared secret for the x-cron-secret header on both cron routes |
| `NEXT_PUBLIC_SITE_URL` | src/app/api/account/invitations/route.ts, Dockerfile, docker-compose.yml | Canonical public URL (fallback origin for invite links) |
| `ALLOWED_INVITE_HOSTS` | src/app/api/account/invitations/route.ts | Allow-list of hosts invite links may be built for |
| `NEXT_PUBLIC_APP_LOCALE` | src/i18n/request.ts, src/lib/i18n/translate.ts, next.config.ts | UI language (en/ko/pt/es), inlined at build |
| `ALLOWED_DEV_ORIGINS` | next.config.ts | Extra dev origins for next dev |
| `AI_CONTEXT_MESSAGE_LIMIT` | src/lib/ai/defaults.ts | How many recent messages go into AI context |
| `AI_REQUEST_TIMEOUT_MS` | src/lib/ai/defaults.ts | Timeout for AI provider calls |
| `AI_PROVIDER_ALLOWED_PRIVATE_HOSTS` | src/lib/ai/providers/openai-compatible.ts | Allow-list for private/http base URLs of OpenAI-compatible providers (SSRF guard) |
| `WHATSAPP_TEMPLATES_DRY_RUN` | src/app/api/whatsapp/templates/submit/route.ts, src/app/api/whatsapp/templates/[id]/route.ts | Skip real Meta calls when submitting/editing templates |
| `HOST_PORT` | docker-compose.yml | Host port mapped to the container |
| `WACRM_BASE_URL` | mcp-server/src/config.ts | MCP server: base URL of a wacrm instance |
| `WACRM_API_KEY` | mcp-server/src/config.ts | MCP server: wacrm_live_ API key |
| `WACRM_ENABLE_WRITES` | mcp-server/src/config.ts, mcp-server/src/index.ts, mcp-server/src/tools/write.ts | MCP server: enable write tools |
| `WACRM_ENABLE_BROADCASTS` | mcp-server/src/config.ts, mcp-server/src/tools/broadcast.ts | MCP server: enable broadcast tools |

WhatsApp credentials (access token, verify token, phone number id, WABA id) and AI provider keys are **not** env vars: they are stored per account in `whatsapp_config` / `ai_configs`, encrypted with `ENCRYPTION_KEY`.

## Links to other repos
This repo has **no outgoing code links** to other Testify repos: no forge-auth, PASETO, `@labs/*` or Testify imports, env vars or URLs (grep for FORGE, testify, PASETO, labs found nothing relevant). All links are incoming.

**Incoming**
| From | How | Files (in the calling repo) |
|---|---|---|
| testify-labs-monorepo | Git submodule `apps/wacrm` -> `gurujadhav/wacrm-new`, `update = none`, `.gitmodules` branch `main`, gitlink pinned at `32c38fd` (same commit as this index) | `.gitmodules` |
| testify-labs-monorepo `apps/api` | HTTP `POST {WACRM_API_URL}/messages` with `Authorization: Bearer {WACRM_API_KEY}` (template and text sends; falls back to direct Meta unless `WHATSAPP_PREFER_DIRECT`), i.e. wacrm `POST /api/v1/messages` | `apps/api/src/lib/whatsapp/service.ts`, `apps/api/scripts/send-test-whatsapp.ts` |
| testify-labs-monorepo `apps/api` | Receives wacrm outgoing webhooks (`X-Wacrm-Event`, `X-Wacrm-Signature` verified with `WACRM_WEBHOOK_SECRET`) at `/webhooks/wacrm` and `/api/webhooks/wacrm`; only works if an endpoint is registered in wacrm via `POST /api/v1/webhooks` | `apps/api/src/index.ts`, `apps/api/src/routes/webhooks/whatsapp.ts`, `apps/api/src/routes/user-portal/webhooks.ts` |
| forge-auth | `WacrmWhatsappChannel` sends WhatsApp OTP templates via `POST {WACRM_API_URL}/messages` (Bearer `WACRM_API_KEY`); `verify()` calls `GET {WACRM_API_URL}/templates` | `src/services/messaging/whatsapp.ts`, `src/env.ts`, `src/routes/super-admin/auth.ts` |
| testify-finance | App-switcher link to the deployed WACRM site (browser link only) | `src/components/Header.tsx` |
| testify-samples-user-app | Comment only: sign-in codes arrive on WhatsApp via forge-auth -> WACRM | `packages/api-client/src/endpoints/auth.ts` |
| testify-labs-test-suite | Runs wacrm unit tests from the monorepo submodule; forge-auth tests stub the wacrm API | `vitest.wacrm.config.ts`, `tests/wacrm/`, `tests/forge-auth/hermetic/byok-messaging.test.ts` |

**External services**
| Service | Files |
|---|---|
| Meta WhatsApp Cloud API / Graph API v21.0 (outbound) | `src/lib/whatsapp/meta-api.ts` (all calls), used by `src/lib/whatsapp/send-message.ts`, `src/lib/automations/meta-send.ts`, `src/lib/flows/meta-send.ts`, `src/app/api/whatsapp/*` |
| Meta webhooks (inbound) | `src/app/api/whatsapp/webhook/route.ts`, `src/lib/whatsapp/webhook-signature.ts`, `src/lib/whatsapp/template-webhook.ts` |
| Supabase (Postgres, Auth, Storage, Realtime) | `src/lib/supabase/*`, `src/lib/*/admin-client.ts`, `src/middleware.ts`, `src/lib/storage/upload-media.ts`, `src/lib/whatsapp/mirror-inbound-media.ts`, realtime in `src/hooks/use-realtime.ts`, `use-presence.ts`, `use-total-unread.ts`, `use-unread-notifications.ts`, `use-browser-notifications.ts`, `src/components/inbox/message-thread.tsx` |
| OpenAI (chat, embeddings), Anthropic, OpenAI-compatible APIs (BYO key per account) | `src/lib/ai/providers/*.ts`, `src/lib/ai/embeddings.ts` |
| Customer webhook URLs (outgoing, HMAC signed, SSRF-guarded) | `src/lib/webhooks/deliver.ts`, `src/lib/webhooks/sign.ts`, `src/lib/webhooks/ssrf.ts` |

## Events
No message bus (no NATS/Redis). Events are outgoing HTTP webhooks to endpoints registered via `/api/v1/webhooks` (`webhook_endpoints` table), sent by `dispatchWebhookEvent` in `src/lib/webhooks/deliver.ts` with headers `X-Wacrm-Event` and `X-Wacrm-Signature: t=<unix>,v1=<hmac-sha256>`; endpoints auto-disable after repeated failures (`record_webhook_failure`).

| Event | Published from |
|---|---|
| `message.received` | `src/app/api/whatsapp/webhook/route.ts` (`processMessage`) |
| `message.status_updated` | `src/app/api/whatsapp/webhook/route.ts` (`handleStatusUpdate`) |
| `conversation.created` | `src/app/api/whatsapp/webhook/route.ts` (`processMessage`) |

Consumer in Testify: monorepo `apps/api/src/routes/webhooks/whatsapp.ts` and `apps/api/src/routes/user-portal/webhooks.ts`. Internal "events" are in-process function calls, not a bus: automation trigger types (`src/lib/automations/trigger-meta.ts`) are `new_message_received`, `first_inbound_message`, `keyword_match`, `new_contact_created`, `conversation_assigned`, `tag_added`, `time_based`, `interactive_reply`; flows are dispatched on inbound messages; the `notify_conversation_assigned` DB trigger writes `notifications` rows.

## Tests that cover it
- In-repo: 96 Vitest files `src/**/*.test.ts(x)` (mostly `src/lib/**`, plus `src/app/api/whatsapp/webhook/route.test.ts`, `send/route.test.ts`, `templates/[id]/route.test.ts`, `automations/[id]/route.test.ts`, `contacts/[id]/tags/route.test.ts`, `auth/callback/route.test.ts`, `src/middleware.test.ts`, `src/next-config.test.ts`, `src/i18n/*.test.ts`, `src/components/flows/*.test.ts`, `src/components/ui/dropdown-menu-group-label.test.tsx`).
- testify-labs-test-suite: `tests/wacrm/` (96 files with the same relative paths as the in-repo tests: `app/`, `components/`, `i18n/`, `lib/`, `middleware.test.ts`, `next-config.test.ts`), run by `pnpm test:wacrm` with `vitest.wacrm.config.ts`, which reads source from `../testify-labs-monorepo/apps/wacrm` (override with `TESTIFY_WACRM_DIR`) and resolves `next`, `react`, Supabase packages from wacrm's own `node_modules`. Part of `test:dev-repos`.
- testify-labs-test-suite: `tests/forge-auth/hermetic/byok-messaging.test.ts` and `otp-quota.test.ts` cover forge-auth's WACRM channel with a stubbed wacrm.
- No mcp-server tests. CI also replays migrations (`.github/workflows/migrations.yml`).

## Gotchas
- **Public repository**: never commit secrets, private hostnames or internal details. `.env.local.example` holds names and comments only.
- Branch `local` was cut from `dev` on 2026-12-12; HEAD commit is dated 2026-10-12 and equals the monorepo submodule pin (`32c38fd`).
- `AGENTS.md` (referenced from `CLAUDE.md`) warns that this Next.js version (16.3.8) differs from older Next.js docs and points to the docs bundled in `node_modules/next`.
- The monorepo's `README.md`/`AGENTS.md` describe `apps/wacrm` as "Node.js Express" on port 8002; the code is Next.js on port 3002.
- The monorepo `.env.example` uses `WACRM_ENCRYPTION_KEY`, but this app reads `ENCRYPTION_KEY`.
- forge-auth's WACRM `verify()` calls `GET {WACRM_API_URL}/templates`; there is no `/api/v1/templates` route here, so that check would appear to get a 404 (sends via `/messages` are fine).
- `supabase/full_schema.sql` stops at migration 042; a database built only from it misses 043 (scoped storage reads), 044 (definer function grants), 045 (automation wait-for-reply columns) and 046 (`ai_configs.base_url`, OpenAI-compatible provider).
- Rate limiting (`src/lib/rate-limit.ts`) is in-memory per process; it does not hold across multiple instances.
- Cron routes are plain HTTP GETs that need an external scheduler and `AUTOMATION_CRON_SECRET`; without the automations cron, delayed and wait-for-reply steps never resume, and without the flows cron abandoned runs block new flow triggers for that contact.
- Webhook processing happens in `after()`; every downstream dispatch is awaited on purpose (detached promises were frozen, issues #301/#409).
- Many server routes use the service-role client (bypasses RLS) and must scope by `account_id`, not `user_id` (see the tenancy note in `src/app/api/automations/[id]/route.ts`, GHSA-xvrq-88hg-44q6).
- Rotating `ENCRYPTION_KEY` orphans all stored WhatsApp tokens, AI keys and webhook secrets.
- `META_APP_SECRET` may be a comma-separated list for WABAs under different Meta apps (`docs/multi-waba.md`).
- `src/components/tremor/` is vendored code from tremorlabs/tremor; `package.json` metadata (author, homepage, repository) still points at the upstream project.
- `middleware.test.ts` fails if a new top-level `(dashboard)` route is not added to the middleware's protected path list.


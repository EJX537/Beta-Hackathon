# TextRep — Comprehensive Audit

**Date:** June 13, 2026  
**Files audited:** 34 (all non-node_modules, non-git, non-dist files)  
**Scope:** Every `.ts`, `.tsx`, `.json`, `.cjs`, `.html`, `.css`, `.md` file

---

## 1. CRITICAL ISSUES

### 1.1 No `.env.example` file — setup is broken for new devs

- **File:** `README.md` line: `cp .env.example .env`
- **Reality:** `.env.example` does **not exist**.
- **Impact:** Any developer cloning this repo must guess or read source code to know which env vars to set. The `.env` file (which does exist) is in `.gitignore` and contains real API keys that shouldn't be shared.
- **Fix:** Create `.env.example` with all documented vars and empty values.

### 1.2 Zero tests — entire codebase is untested

- **Count:** 0 test files (`.test.ts`, `.spec.ts`, `__tests__/` — nothing).
- **Impact:** Critical message-processing pipeline (`agent.ts`), scoring engine (`scoring.ts`), agent response parser, and store operations have zero coverage. A refactor or regression cannot be caught.
- **Server + frontend:** No unit, integration, or e2e tests anywhere in the project.

### 1.3 Duplicate provider message ID dedup set grows unbounded

- **File:** `server/store.ts` line: `const processedProviderMessages = new Set<string>();`
- **Issue:** This Set is never pruned. Every inbound message ID is stored forever in memory.
- **Impact:** Under sustained load, memory grows linearly with message volume. On the Butterbase store (`butterbaseStore.ts`), the dedup queries the database each time, which is correct but slower.
- **Fix:** Add a TTL-based eviction or capped-size Set.

### 1.4 Live API keys in `.env` tracked by git (currently in .gitignore but risky)

- **File:** `.env` contains: `BUTTERBASE_API_KEY="bb_sk_8ae9b8252c8323a75b1c17b1757788132d44f5e9"`
- **Issue:** `.env` is in `.gitignore`, but if someone removes it from `.gitignore` or renames the file, the Butterbase API key is exposed. This key appears to have live credentials.
- **Risk:** Key exposure could lead to unauthorized LLM usage charges.

---

## 2. MISSING FILES

| Expected File | Found? | Notes |
|---|---|---|
| `.env.example` | ❌ | README references it; does not exist |
| `public/` directory | ❌ | Referenced in project-overview.md structure diagram |
| Any test file | ❌ | Zero tests in entire project |
| Dockerfile / docker-compose | ❌ | No deployment config |
| `.github/workflows/*` | ❌ | No CI/CD |
| ESLint / Prettier config | ❌ | No linting or formatting |
| `.nvmrc` or `.node-version` | ❌ | Not critical since Bun is used |

---

## 3. ENVIRONMENT VARIABLE ISSUES

### 3.1 Documented vs. Actually Used

| Variable | Used In | Documented In README? | In `.env`? | Notes |
|---|---|---|---|---|
| `BUTTERBASE_API_KEY` | butterbase.ts, butterbaseStore.ts | ✅ | ✅ | Core key for all Butterbase operations |
| `BUTTERBASE_APP_ID` | butterbase.ts, butterbaseStore.ts | ✅ | ✅ | `app_zi65sn0a4kmb` |
| `BUTTERBASE_MODEL` | butterbase.ts | ❌ | ❌ | Defaults to `minimax/minimax-m3` (see 4.1) |
| `BUTTERBASE_RAG_COLLECTION` | butterbase.ts | ❌ | ❌ | Fallback collection naming |
| `BUTTERBASE_MCP_URL` | butterbase.ts | ❌ | ❌ | Defaults to `https://api.butterbase.ai/mcp` |
| `PHOTON_API_KEY` | photon.ts | ✅ | ❌ | Bearer token auth for Photon |
| `PHOTON_PROJECT_ID` | photon.ts, spectrumClient.ts | ✅ | ❌ | Alt credential for Photon + Spectrum |
| `PHOTON_PROJECT_SECRET` | photon.ts, spectrumClient.ts | ✅ | ❌ | Alt credential for Photon + Spectrum |
| `PHOTON_WEBHOOK_SECRET` | index.ts | ✅ | ❌ | HMAC signature verification |
| `PHOTON_DRY_RUN` | photon.ts | ✅ | ❌ | Dry-run mode flag |
| `PHOTON_REST_FALLBACK` | photon.ts | ❌ | ❌ | Fallback from Spectrum to Photon REST |
| `PHOTON_SPECTRUM_LISTEN` | spectrumListener.ts | ❌ | ❌ | Disable Spectrum listener |
| `PROJECT_ID` | photon.ts, spectrumClient.ts, index.ts | ❌ | ✅ | Shorthand for PHOTON_PROJECT_ID |
| `PROJECT_SECRET` | photon.ts, spectrumClient.ts, index.ts | ❌ | ✅ | Shorthand for PHOTON_PROJECT_SECRET |
| `SPECTRUM_LISTEN` | spectrumListener.ts | ❌ | ❌ | Disable Spectrum listener |
| `SLACK_WEBHOOK_URL` | store.ts | ✅ | ❌ | Slack alert webhook |
| `PUBLIC_APP_URL` | agent.ts | ✅ | ✅ | Dashboard URL for Slack alerts |
| `PUBLIC_WEBHOOK_URL` | index.ts | ❌ | ❌ | Public webhook URL for diagnostics |
| `WEBHOOK_URL` | index.ts | ❌ | ❌ | Alias for PUBLIC_WEBHOOK_URL |
| `PORT` | index.ts | ✅ | ✅ | Default 3100 |
| `HOST` | index.ts | ✅ | ❌ | Default "127.0.0.1" |

### 3.2 Naming Inconsistencies

- `BUTTERBASE_KEY` used in plan.md pseudocode vs `BUTTERBASE_API_KEY` in actual code — confusing if someone cross-references.
- `PROJECT_ID` / `PROJECT_SECRET` vs `PHOTON_PROJECT_ID` / `PHOTON_PROJECT_SECRET` — both work as fallbacks but undocumented.
- `SPECTRUM_LISTEN` vs `PHOTON_SPECTRUM_LISTEN` — both checked in `spectrumListener.ts` but only one is mentioned anywhere.

---

## 4. CODE ISSUES (by file)

### 4.1 `server/butterbase.ts`

| Issue | Detail |
|---|---|
| **Wrong default model** | `DEFAULT_MODEL = "minimax/minimax-m3"` but plan.md specifies `claude-sonnet-4-6`. Either the plan is wrong or the default is wrong. |
| **Fragile SSE parsing** | `callMcpTool()` parses SSE by grabbing the first `data:` line via regex. SSE responses can have multiple data lines, and this will silently ignore them. The JSON envelope parsing from a partial SSE stream is unreliable. |
| **Fragile error string matching** | `if (!String(error).includes("VALIDATION_DUPLICATE_NAME"))` — error message matching on server strings is brittle across environments and version changes. |
| **Hardcoded fallback content** | `localProductContext()` checks `business.name.toLowerCase().includes("cloudsync")` — this is a demo hack that won't work for non-CloudSync businesses. Real businesses always get the generic fallback `business.description`. |
| **Prompt regex parsing** | `parseCurrentLead()` uses regex to extract JSON from a string it built itself. If the prompt template changes, this silently fails. |
| **Redundant local agent** | `localAgentResponse()` duplicates logic that already exists in `agent.ts` fallback. Two code paths for the same thing = maintenance burden. |
| **Doc content required** | `ingestProductDoc` returns `{ status: "ready" }` if `!doc.content?.trim()` — silently succeeds with nothing ingested. |

### 4.2 `server/index.ts`

| Issue | Detail |
|---|---|
| **CORS wide open** | `Access-Control-Allow-Origin: *` on all responses. Fine for hackathon, but a security issue for production. |
| **No request timeout** | No timeout on incoming request handling. Long-running requests block the event loop. |
| **No auth on dashboard** | All `/api/*` endpoints are unauthenticated. Any client that can reach the server can read/modify all leads, businesses, and docs. |
| **No input validation** | Request bodies are parsed with `await req.json()` and used directly without validation (e.g., `payload.from`, `payload.to`, `payload.body`). Missing fields return a 400 but the error messages leak the payload keys. |
| **Manual reply sends with no check** | `POST /api/leads/:id/conversation` sends the message via Photon before ensuring the store write succeeded. |
| **File upload parsing** | The multipart form-data handler checks `req.headers.get("content-type")?.includes("multipart/form-data")` — but Bun's built-in formData parsing may not work identically to Node's in all cases. |

### 4.3 `server/agent.ts`

| Issue | Detail |
|---|---|
| **Monolithic function** | `processInboundMessage()` is ~150 lines doing: dedup check, business lookup, lead upsert, rate limiting, unsubscribe handling, RAG query, LLM call, parsing, fallback extraction, scoring, message save, reply send, escalation, follow-up scheduling. Should be broken into smaller functions. |
| **Fallback extraction runs every time** | `fallbackExtract()` regex patterns run even when the LLM properly extracted data (they merge via `{ ...fallbackExtract(input.body), ...(agentData.extracted || {}) }`). This means regex can override LLM-extracted values if both match. |
| **Fragile regex patterns** | The use_case heuristic falls back to the entire message if keywords match — a message that happens to contain "sales" or "security" gets classified as a use case. |
| **Silent `sendReply` error** | If `input.sendReply` is provided and fails, the error is not caught. |
| **Follow-up for all non-escalated leads** | `agentData.follow_up_needed` defaults to `true` in the fallback parsing (line: `follow_up_needed: true`), which means most leads get a follow-up scheduled even if the agent didn't explicitly request one. |
| **Unsubscribe list incomplete** | The trigger list `["stop", "unsubscribe", "remove me", "opt out", "optout", "not interested"]` doesn't include "remove", "opt-out", "cancel", or "leave me alone" as mentioned in plan.md. |

### 4.4 `server/photon.ts`

| Issue | Detail |
|---|---|
| **Three auth methods** | Bearer token, project ID + secret, Basic auth — three ways to authenticate with Photon. The fallback from Bearer → Basic on 401/403 adds latency. |
| **No timeout on fetch** | `fetch("https://api.photon.codes/v1/messages", ...)` has no timeout. If Photon is slow, the request hangs indefinitely. |
| **Spectrum credentials checked but not documented** | `getSpectrumCredentials()` is called but the environment variables for Spectrum are not well-documented. |

### 4.5 `server/spectrumClient.ts`

| Issue | Detail |
|---|---|
| **Singleton appPromise** | `appPromise` is cached globally and never reset on error (except in the initial `.catch` which sets it to `undefined`). If Spectrum reconnection is needed after a failure, it won't retry until the module is reloaded. |
| **Non-standard property access** | `(space as Space & { phone?: string }).phone` accesses a `.phone` property that's not on the standard `Space` type. This is fragile if spectrum-ts changes. |

### 4.6 `server/spectrumListener.ts`

| Issue | Detail |
|---|---|
| **Complex content type handling** | `contentToText()` handles 11 content types, many of which (voice, poll_option, poll, reaction, contact) will never appear in iMessage. Dead code. |
| **No reconnection logic** | If `app.messages` async iterator ends due to a connection drop, the listener just logs an error and stops. No reconnection attempt. |
| **`spacePhone` may return empty string** | If the Space doesn't have a `.phone` property, the `to` field is empty and the message is ignored. |
| **Unbounded concurrency** | Each message spawns a `void handleSpectrumMessage(...)` — no backpressure control if messages arrive faster than they can be processed. |

### 4.7 `server/dataStore.ts`

| Issue | Detail |
|---|---|
| **One-way fallback** | Once Butterbase fails and falls back to memory, it never retries Butterbase. Server must be restarted to re-enable Butterbase store. |
| **Single fallback log** | `fallbackLogged` flag means only the first failure is logged. Subsequent failures across different operations are silent. |
| **No health check** | There's no periodic health check or reconnect logic for the Butterbase store. |

### 4.8 `server/butterbaseStore.ts`

| Issue | Detail |
|---|---|
| **No connection pooling** | Every REST call creates a new fetch. For the conversation-heavy workload, this is inefficient. |
| **Phone matching fallback loads all rows** | `findBusinessByPhone` and `findLead` first query with filter, then if no match, load ALL rows and iterate. For many businesses/leads, this is O(n) and slow. |
| **Query parameter encoding** | Uses `encodeURIComponent` on values but directly interpolates column names (`?order=timestamp.asc`) which could allow injection if column names came from user input. |
| **No pagination** | `getState()` loads ALL rows from all tables. For any real data volume, this will be slow and memory-heavy. |
| **No error retry** | Transient network failures cause immediate fallback to in-memory store. |

### 4.9 `server/store.ts`

| Issue | Detail |
|---|---|
| **Unbounded dedup Set** | `processedProviderMessages` grows forever (see 1.3). |
| **Hardcoded demo business** | CloudSync demo data is baked into the in-memory store constructor. |
| **No data persistence** | All data is lost on server restart. |

### 4.10 `server/scoring.ts`

| Issue | Detail |
|---|---|
| **Timeline regex is loose** | `/(now|asap|week|month|quarter|q[1-4]|30|60|90|<\s*3)/` — the number patterns "30", "60", "90" could match anything (age 30, $30, 30 minutes, etc.) |
| **No negative scoring** | Plan describes -20 for negative signals, but `FIELD_POINTS` only has positive values. Negative signals are never subtracted. |

### 4.11 `server/debugLog.ts`

| Issue | Detail |
|---|---|
| **Aggressive sanitization** | Regex `^[A-Za-z0-9_-]{20,}$` redacts ANY string ≥20 alphanumeric chars that doesn't start with "app_". This could redact legitimate non-secret strings like conversation IDs, lead IDs, phone numbers in certain formats. |
| **Small buffer** | 200 events max. Under heavy traffic, events rotate quickly and useful debugging info is lost. |

### 4.12 `src/App.tsx`

| Issue | Detail |
|---|---|
| **Polling not real-time** | 4-second polling interval instead of Butterbase real-time subscriptions (as described in plan.md). No real-time update code exists anywhere. |
| **Assumes single business** | `createMemo(() => dashboard()?.businesses[0])` — always uses the first business. Settings only edits this one. Multi-business support is incomplete. |
| **No error boundaries** | All `fetch` calls in `api.ts` throw on failure. There's no error UI, no retry, no user notification of failures. |
| **Auto-switch activeLead** | If `activeLeadId` doesn't match any lead (e.g., the lead was archived), `activeLead()` silently switches to `leads()[0]`. User loses their selection without feedback. |
| **`saveBusiness` no validation** | All form fields are read with `String(data.get("name") || "")` etc. No validation, no error display on save failure. |
| **`addDemoDoc` is hardcoded** | The button is labeled "Add demo doc" and hardcodes CloudSync content. There's no real file upload UI. |

### 4.13 `src/components/Conversation.tsx`

| Issue | Detail |
|---|---|
| **No send loading state** | After clicking "Send", the button doesn't show a loading state. Multiple rapid clicks could send the same message. |
| **No auto-scroll** | New messages appear at the bottom of the scroll container but the view doesn't auto-scroll to show them. |
| **No message timestamps** | Conversation bubbles don't show when each message was sent. |
| **No error handling** | If `onSend` throws, the error is unhandled (the `async function submit` is called without `.catch()`). |
| **No keyboard shortcuts** | Can't press Enter to send (only form submit on button click). |

### 4.14 `src/components/LeadCard.tsx`

| Issue | Detail |
|---|---|
| **`statusColor` not type-safe** | `Record<string, string>` — if a new status is added without a corresponding color, there's no compile-time error. The UI would show no background color. |
| **Platform icon always Phone** | Uses `<Phone>` icon for all platforms — `imessage` and `sms` both show the same icon. |

### 4.15 `src/lib/api.ts`

| Issue | Detail |
|---|---|
| **No request timeout** | Every `fetch()` call can hang indefinitely. |
| **No retry logic** | A single network failure propagates as an uncaught error in the UI. |
| **`addDemoDoc` hardcodes data** | This is a demo convenience, not a real upload flow. |

### 4.16 `src/lib/types.ts` — Type mismatches with server

| Field | Server Type | Frontend Type | Status |
|---|---|---|---|
| `Business.createdAt`/`updatedAt` | Present | Missing | ❌ Mismatch |
| `Lead.platform` | `MessagePlatform` (`"imessage" \| "sms" \| string`) | `string` | ⚠️ Weaker |
| `ConversationMessage.providerMessageId` | Present | Missing | ❌ Mismatch |
| `Business` missing `alertEmail` | Server has it | Missing | ⚠️ Not in frontend |

### 4.17 `index.html`

| Issue | Detail |
|---|---|
| No favicon | Browser tab shows default icon |
| No meta description | No SEO/social preview metadata |
| No `<noscript>` fallback | Users with JS disabled see a blank page |
| No `<title>` customization | Just "TextRep" — not per-page |

### 4.18 `src/styles.css`

| Issue | Detail |
|---|---|
| `font-family` hardcoded | Inter font is referenced but not imported anywhere. If Inter isn't installed locally, the browser falls back to system UI fonts. |

---

## 5. FEATURES FROM PLAN.MD THAT ARE MISSING OR INCOMPLETE

### 5.1 Not Implemented

| Feature | Plan Section | Status |
|---|---|---|
| **Real-time Butterbase subscriptions** | §10 Dashboard — "Use Butterbase real-time subscriptions to push lead updates without page refresh" | ❌ Not implemented. Uses 4-second polling instead. |
| **Butterbase MCP integration for schema management** | §2 Architecture, §16 Next Steps — "Apply schema via MCP `dry_run_schema`, then `apply_schema`" | ❌ No migration/schema apply code exists. `butterbase.schema.json` is unused. |
| **File upload UI** | §10 Dashboard — "Upload product docs (drag-and-drop zone)" | ❌ Only an "Add demo doc" button that hardcodes content. No file picker or drag-and-drop. |
| **Alert email notifications** | §11 Alerting — "Email (SendGrid)" mentioned in architecture diagram | ❌ `alertEmail` field exists in types but is never used in any alert code. |
| **Calendly meeting booking** | §6 State Machine, §7 System Prompt | ⚠️ Partially implemented. `calendlyUrl` is in the prompt but there's no actual "book meeting" flow or calendar integration. |
| **Lead detail page** | §10 Dashboard — `/leads/:id` page | ❌ Not a separate route. Lead details shown in a sidebar on the pipeline view. |
| **Slack alert button URL** | §11 Alerting — Dashboard link button | ⚠️ `PUBLIC_APP_URL` is used but if not set, defaults to localhost:5173 which won't work in production. |
| **Negative scoring** | §3 Lead Score Weights — "-20 points for negative signal" | ❌ No negative scoring logic in `scoring.ts`. |
| **PII clearing after 30 days** | §13 Security — v2 feature | ❌ Not implemented. |

### 5.2 Partially Implemented

| Feature | Status |
|---|---|
| **Rate limiting** | Basic check (5 messages/60s) implemented in agent.ts but no API-level rate limiting. |
| **Follow-up scheduler** | Implemented as `setInterval` in index.ts (every 5 min). Works but no configurable interval. |
| **Webhook signature verification** | Implemented with `crypto.subtle` but falls back to `return true` if no secret is configured. |
| **Unsubscribe handling** | Basic check implemented but trigger list is incomplete. |
| **Doc ingestion** | REST-based ingest works but no dashboard UI for real file uploads. MCP-based alternative also exists. |

---

## 6. CODE SMELLS & TECHNICAL DEBT

### 6.1 Architecture Issues

1. **`processInboundMessage` is a god function** — 150+ lines, 15+ operations, mixing error handling levels. Split into pipeline stages.
2. **No dependency injection** — Store, Photon client, and debug logger are all imported as singletons. Makes testing impossible.
3. **Butterbase REST + MCP dual path** — `butterbase.ts` implements both REST-based LLM calls and an MCP tool proxy for RAG. Two different API patterns for the same service adds complexity.
4. **`callMcpTool` as a generic MCP proxy** — This is a potentially powerful abstraction but currently only used for RAG operations and has fragile SSE parsing.
5. **Frontend/backend type duplication** — `server/types.ts` and `src/lib/types.ts` are separate files with overlapping types. No shared source of truth.

### 6.2 Naming Inconsistencies

| Location | Pattern | Issue |
|---|---|---|
| `server/butterbase.ts` | Functions use camelCase, types use PascalCase | Consistent within file but different from file name |
| `server/butterbaseStore.ts` vs `server/butterbase.ts` | Both start with "butterbase" but serve different purposes | Confusing when importing |
| `server/butterbase.ts` — `apiKey()` | Returns `Bun.env.BUTTERBASE_API_KEY` | Function name is too generic |
| `store.ts` — `upsertBusiness` | Takes `phoneNumber` but the plan schema has `phone_number` | Minor but inconsistent |
| `callAgent` vs `callLLM` in plan | Code function is `callAgent`, plan pseudocode is `callLLM` | Documentation mismatch |

### 6.3 Error Handling Gaps

| Location | Gap |
|---|---|
| `agent.ts` processInboundMessage | No try/catch around `store.addConversation` after LLM call |
| `agent.ts` | If `store.updateLead` fails after sending reply, the reply is sent but state isn't saved |
| `photon.ts` sendPhotonMessage | No error handling for network failures |
| `spectrumListener.ts` handleSpectrumMessage | Error caught and logged but no retry or circuit breaker |
| All frontend API calls | No error UI — errors bubble as unhandled rejections |
| `index.ts` doc upload POST | `await req.json().catch(() => ({}))` silently swallows parse errors |

### 6.4 Performance Concerns

| Location | Issue |
|---|---|
| `butterbaseStore.ts` getState() | Loads ALL rows from ALL tables in parallel. No pagination. |
| `store.ts` findBusinessByPhone | O(n) iteration over all businesses as fallback |
| App.tsx polling | Full state fetched every 4 seconds, even if nothing changed |
| `processedProviderMessages` | In-memory Set never pruned |
| `debugLog.ts` | Ring buffer maintains 200 entries but slice operation (`events.splice(maxEvents)`) is O(n) |

---

## 7. SECURITY CONCERNS

| Issue | Severity | Detail |
|---|---|---|
| No dashboard authentication | 🔴 High | All API endpoints accessible to anyone who can reach the server |
| CORS `*` | 🟡 Medium | Any website can make requests to the API |
| Webhook signature bypass | 🟡 Medium | Without `PHOTON_WEBHOOK_SECRET`, all webhooks pass verification |
| API key in `.env` | 🟡 Medium | Key is in a gitignored file but the file path is known |
| No input sanitization | 🟡 Medium | Request bodies are used directly in queries |
| No rate limiting on API | 🟡 Medium | An attacker could flood the server with POST requests |
| `btoa()` in photon.ts | 🟢 Low | Using `btoa` for Basic auth (works in Bun, but not in Node without polyfill) |
| Sensitive data in debug logs | 🟢 Low | Phone numbers and message previews logged, though phone numbers are masked |

---

## 8. BUILD & CONFIGURATION ISSUES

### 8.1 `package.json`

| Issue | Detail |
|---|---|
| `bun-types` in devDependencies | `bun-types` v1.3.4 — this is very outdated (Bun is currently at 1.2+). May have type mismatches. |
| No `@solidjs/router` | Dashboard has multiple "views" but handles them via state, not routing. No URL-based navigation. |
| No formatter/linter | No prettier, eslint, biome, or dprint config. |
| No test runner | No vitest, jest, bun:test — nothing. |
| No `type` field on root | `package.json` has `"type": "module"` which is correct for Bun. |

### 8.2 `vite.config.ts`

| Issue | Detail |
|---|---|
| Proxy assumes API on 3100 | If PORT is changed, Vite proxy still points to 3100. |
| No HMR configuration | SolidJS HMR may not work optimally with the default Vite config. |

### 8.3 `tsconfig.json`

| Issue | Detail |
|---|---|
| `types: ["bun-types"]` | Works but may conflict with other type packages. |
| No `baseUrl` or `paths` | All imports are relative (`../../lib/types`), not clean alias imports. |

### 8.4 `tailwind.config.ts`

| Issue | Detail |
|---|---|
| No `@font-face` or font import | The custom `ink` and `mist` colors are used extensively but Inter font is never imported. |
| No `container` utility customization | Uses `max-w-7xl` hardcoded in App.tsx. |

---

## 9. DEMO-SPECIFIC HARDCODING

| Location | Hardcoded Value | Reason |
|---|---|---|
| `server/store.ts` | CloudSync business, phone +15550101010, Maya/Alex names | Demo data embedded in production code path |
| `server/butterbase.ts` | `localProductContext()` checks for "cloudsync" | Fallback works only for demo business |
| `src/App.tsx` | `addDemoDoc()` hardcodes CloudSync text | No real upload flow exists |
| `src/lib/api.ts` | `addDemoDoc()` hardcodes filename and content | Demo-only function in application code |
| `agent.ts` fallback reply | "Sorry, I'm having a quick technical issue..." | Emergency fallback on LLM failure |
| `.env` | Portfolio-specific API keys | Cannot be used by other developers |

---

## 10. UNUSED IMPORTS & DEAD CODE

| Location | Code | Status |
|---|---|---|
| `src/App.tsx` — `Archive` import | Imported from lucide-solid | ✅ Used |
| `src/App.tsx` — `FileText` import | Imported from lucide-solid | ✅ Used |
| `src/App.tsx` — All lucide icons | All imports | ✅ All used |
| `src/main.tsx` | Clean entry point | ✅ Clean |
| `server/butterbase.ts` — `promptSection()` | Parses prompt from string | Used by `localAgentResponse()` |
| `server/butterbase.ts` — `parseCurrentLead()` | Parses lead from prompt | Used by `localAgentResponse()` |

No unused imports were found — the codebase is relatively clean in this regard.

---

## 11. SUMMARY

### Most Critical Fixes (Priority Order)

1. **Create `.env.example`** — Setup is broken without it.
2. **Add tests** — Zero coverage on critical message pipeline.
3. **Fix `processedProviderMessages` memory leak** — Unbounded Set growth.
4. **Add error boundaries to frontend** — Silent failures on all API calls.
5. **Validate default model** — `minimax/minimax-m3` vs documented `claude-sonnet-4-6`.
6. **Add API authentication** — No auth on any dashboard endpoint.
7. **Prune `fallbackExtract`** — Regex can override LLM-extracted fields.

### Quick Wins (1-2 hour fixes)

- Add loading state to Conversation.tsx Send button
- Add auto-scroll in conversation view
- Add message timestamps
- Add `noscript` fallback to index.html
- Add favicon
- Add error display in frontend (toast or alert)
- Fix `statusColor` to use proper type `Record<LeadStatus, string>`
- Add missing `createdAt`/`updatedAt` to frontend Business type
- Add `providerMessageId` to frontend ConversationMessage type
- Add negative scoring for "not interested" / budget too low cases

### Architecture Improvements (Longer Term)

- Split `processInboundMessage` into pipeline stages
- Add dependency injection for testability
- Implement real-time Butterbase subscriptions instead of polling
- Add file upload UI with proper drag-and-drop
- Add proper routing with `@solidjs/router`
- Implement Butterbase schema migration from `butterbase.schema.json`
- Add rate limiting to all API endpoints
- Add request timeouts to all external HTTP calls
- Implement Butterbase store reconnect logic

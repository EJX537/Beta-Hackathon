# TextRep — Full Codebase Audit

**Date:** 2026-06-13  
**Files examined:** All 30+ source files in `/server`, `/src`, `/docs`  
**Scope:** Completeness, correctness, fragility, security, and coverage

---

## 1. TODOs, FIXMEs, HACKs, XXX, Workarounds

**None found.** Zero annotations in the entire codebase. This is either very clean or an indication that known technical debt was never marked.

---

## 2. Hardcoded Values That Should Be Configurable

| # | File | Line | Value | Problem |
|---|------|------|-------|---------|
| H1 | `server/realtime.ts` | 3 | `wss://api.butterbase.ai/v1/app_zi65sn0a4kmb/realtime` | The app ID `app_zi65sn0a4kmb` is **hardcoded** in the WebSocket URL instead of using `Bun.env.BUTTERBASE_APP_ID`. This will break if the app ID changes. |
| H2 | `server/realtime.ts` | 4 | `RECONNECT_DELAY = 5000` | Reconnect delay is hardcoded to 5s; should be configurable. |
| H3 | `server/realtime.ts` | 5 | `SUBSCRIBED_TABLES` array | Table list is hardcoded; if schema changes, this must be updated. |
| H4 | `server/store.ts` | 13 | `leadScoreThreshold: 70` | Default threshold hardcoded in in-memory store. |
| H5 | `server/store.ts` | 16 | `calendlyUrl: "https://calendly.com/cloudsync/demo"` | Demo business has a hardcoded Calendly URL. |
| H6 | `server/store.ts` | 17 | `humanName: "Maya"` | Hardcoded demo business data. |
| H7 | `server/store.ts` | 18 | `agentName: "Alex"` | Hardcoded demo business data. |
| H8 | `server/store.ts` | 8 | `"+15550101010"` | Demo business phone number. |
| H9 | `server/scoring.ts` | 29-34 | `FIELD_POINTS` values | Scoring weights are hardcoded (name=10, email=15, etc.) |
| H10 | `server/scoring.ts` | 6-12 | `NEGATIVE_POINTS` values | Penalty values are hardcoded (-20, -15, etc.) |
| H11 | `server/agent.ts` | 312 | `30` minutes | Follow-up schedule interval hardcoded to 30 minutes. |
| H12 | `server/agent.ts` | 178 | `60_000` (1 minute) | Rate-limit window hardcoded. |
| H13 | `server/agent.ts` | 179 | `5` messages | Rate-limit threshold hardcoded. |
| H14 | `server/index.ts` | 419 | `5 * 60_000` (5 min) | Follow-up check interval hardcoded. |
| H15 | `server/butterbase.ts` | 95 | `top_k: 4`, `threshold: 0.6` | RAG query parameters hardcoded. |
| H16 | `server/butterbase.ts` | 6 | `BUTTERBASE_MCP_URL` default | Defaults to hardcoded URL `https://api.butterbase.ai/mcp`. |
| H17 | `server/debugLog.ts` | 7 | `maxEvents = 200` | Debug event buffer size hardcoded. |
| H18 | `server/calendar.ts` | 6 | `SCOPES = "https://www.googleapis.com/auth/calendar"` | Google Calendar scope hardcoded. |

---

## 3. Missing Error Handling

| # | File | Line | Issue |
|---|------|------|-------|
| E1 | `server/index.ts` | 218 | `req.json().catch(() => ({}))` — swallows JSON parse errors silently for manual reply. |
| E2 | `server/index.ts` | 253 | Same pattern for doc upload JSON parsing. |
| E3 | `server/index.ts` | 377 | Same pattern for book-meeting JSON parsing. |
| E4 | `src/App.tsx` | 132 | `.catch(() => {})` — Calendar status fetch failure is silently swallowed. |
| E5 | `server/realtime.ts` | 54-55 | WebSocket messages that fail to parse are silently skipped (`catch {}`). |
| E6 | `server/realtime.ts` | 31 | SSE broadcast failures caught but client is silently removed. |
| E7 | `server/realtime.ts` | 88 | Initial connected event silently dropped if client disconnected. |
| E8 | `src/App.tsx` | 439 | `() as any` — TypeScript unsafe cast for Google Meet URL extraction from notes. |
| E9 | `server/photon.ts` | 68 | `PHOTON_REST_FALLBACK` — if Spectrum send fails and this isn't set, the error propagates as an unhandled rejection in some code paths (agent.ts line 290 calls `sendPhotonMessage` without its own try/catch in the non-Spectrum path). |
| E10 | `server/butterbase.ts` | 308 | `console.warn` — Butterbase app-scoped chat failure logs but silently falls through. This means if the URL is wrong, it silently falls back. Could hide configuration errors. |

---

## 4. Missing Input Validation

| # | File | Line | Issue |
|---|------|------|-------|
| V1 | `server/index.ts` | 153 | `POST /api/businesses` — No validation that required fields (`name`, `phoneNumber`, `ownerEmail`) are present. |
| V2 | `server/index.ts` | 198 | `PATCH /api/leads/:id` — Accepts ANY JSON body. No validation that patch fields match the `Lead` type. |
| V3 | `server/index.ts` | 203 | `GET /api/leads/:id/conversation` — No pagination limit. Could return thousands of messages. |
| V4 | `server/index.ts` | 233-234 | `POST /api/businesses/:id/docs` — File upload doesn't validate file size or type. `content` could be arbitrarily large. |
| V5 | `server/index.ts` | 377-378 | `POST /api/leads/:id/book-meeting` — Minimal validation (only `startTime`/`endTime` required). No format validation for the date strings. |
| V6 | `server/index.ts` | 376 | No validation of `attendeeEmail` format. |

---

## 5. TypeScript Type Safety Gaps (`as any`, `as unknown as`, Unsafe Casts)

| # | File | Line | Cast | Issue |
|---|------|------|------|-------|
| T1 | `src/App.tsx` | 439 | `() as any` | Google Meet URL extraction returns `as any` for solid-js `Show` component. Type unsafe workaround. |
| T2 | `server/agent.ts` | 264 | `status: "meeting_booked" as any` | Lead status cast to `any` because the typed `LeadStatus` doesn't include `"meeting_booked"` in the union, OR it does but TypeScript can't verify it in this context. **BUG**: The `as any` hides type errors. |
| T3 | `server/index.ts` | 406 | `status: "meeting_booked" as any` | Same cast in the book-meeting API handler. |
| T4 | `server/test-setup.ts` | 3 | `(globalThis as any).Bun` | Necessary Vitest mock, but bypasses type checking on the mock shape. |

**Observation:** The `"meeting_booked" as any` casts in both `agent.ts` and `index.ts` suggest the `LeadStatus` type might need updating — but actually `LeadStatus` DOES include `"meeting_booked"`. The casts are unnecessary and harmful.

---

## 6. Missing Environment Variables (Undocumented or No Default)

| # | Variable | Used In | In `.env.example`? | Default? |
|---|----------|---------|--------------------|----------|
| M1 | `PROJECT_ID` | `spectrumClient.ts`, `photon.ts`, `index.ts` | ❌ **No** | Falls back to `PHOTON_PROJECT_ID` |
| M2 | `PROJECT_SECRET` | `spectrumClient.ts`, `photon.ts`, `index.ts` | ❌ **No** | Falls back to `PHOTON_PROJECT_SECRET` |
| M3 | `WEBHOOK_URL` | `index.ts` line 140 | ❌ **No** | Falls back to `PUBLIC_WEBHOOK_URL` |
| M4 | `BUTTERBASE_MCP_URL` | `butterbase.ts` line 6 | ❌ **No** | `https://api.butterbase.ai/mcp` |
| M5 | `PHOTON_REST_FALLBACK` | `photon.ts` line 68 | ❌ **No** | falls back to no fallback |

These are "graceful" fallbacks but should be documented.

---

## 7. Security Issues

| # | File | Lines | Issue | Severity |
|---|------|-------|-------|----------|
| S1 | `server/index.ts` | 18-23 | **CORS wide open** — `Access-Control-Allow-Origin: *` in production. Any website can make API calls. | **HIGH** |
| S2 | — | Entire dashboard API | **No authentication on any API endpoint.** Anyone who can reach the server can view/edit all leads, businesses, conversations, and settings. No session, no API key, no auth header. | **CRITICAL** |
| S3 | `server/index.ts` | 406 | **No authorization check** — The book-meeting endpoint doesn't verify the caller is the business owner. | **MEDIUM** |
| S4 | `service-account-key.json` | (on disk) | Google service account key file exists on disk. Currently gitignored, but at risk if someone force-adds it. | **HIGH** |
| S5 | `server/photon.ts` | 107-109 | Photon API key error messages are logged to debug log with status code and body. Could leak key details. | **LOW** |
| S6 | `server/index.ts` | Webhook | Webhook inbound endpoint has no IP allowlist or rate limiting. | **MEDIUM** |

---

## 8. No `@ts-ignore` or `@ts-expect-error` Found

Clean — zero suppressed TypeScript errors.

---

## 9. Console.log in Production Code

| # | File | Line | Log |
|---|------|------|-----|
| L1 | `src/App.tsx` | 143 | `console.log("[realtime] SSE connected")` |
| L2 | `src/App.tsx` | 160 | `console.log("[realtime] SSE connection error, will auto-reconnect")` |
| L3 | `server/realtime.ts` | 41 | `console.log("[realtime] Connected to Butterbase")` |
| L4 | `server/realtime.ts` | 45 | `console.log(Subscribed to ${table})` |
| L5 | `server/realtime.ts` | 63 | `console.log("[realtime] Disconnected, reconnecting in 5s...")` |
| L6 | `server/index.ts` | 422 | `console.log(TextRep API running on...)` |
| L7 | `server/debugLog.ts` | 53-54 | Core debug logging — intentional |

**Verdict:** The frontend console.logs are fine for debug. The server-side console.logs in realtime.ts should ideally use the `debugLog` system for consistency, but they're acceptable.

---

## 10. Unused Imports / Dead Code

| # | File | Line | Code |
|---|------|------|------|
| D1 | `server/types.ts` | 12 | `alertEmail?: string` — Field exists in Business type but is **never used** in any logic. ButterbaseStore reads/writes it, but nothing in agent.ts or scoring.ts or anywhere else references it. |
| D2 | `server/butterbaseStore.ts` | 57 | `alert_email: input.alertEmail` — Written to DB but never read for any alerting logic. |
| D3 | `src/App.tsx` | 2 | `createMemo` is imported but used (actually it IS used — false alarm). |
| D4 | `src/App.tsx` | 4 | `MessageSquare` is imported but I need to verify it's used... it IS used in LeadCard. |
| D5 | `src/components/LeadCard.tsx` | 1 | `Phone` is imported but **never used**. |

**Confirmed dead code:** `Phone` icon in `LeadCard.tsx`, `alertEmail` field in Business type.

---

## 11. Incomplete Features / Stubs / Placeholders

| # | Area | Details |
|---|------|---------|
| I1 | **Multiple businesses** | The in-memory store and the dashboard assume a single business (`dashboard()?.businesses[0]` in App.tsx line 100). The API supports multiple businesses but the UI has zero business switching — it just shows the first one. |
| I2 | **Doc upload UI** | The settings page has an "Add demo doc" button that adds a hardcoded document (cloudsync-one-pager.txt). There's no actual file upload UI (no `<input type="file">`). |
| I3 | **Doc deletion** | API supports `DELETE /api/docs/:id` (server/index.ts line 273-274) but the UI has no delete button — docs are displayed but can't be removed from the dashboard. |
| I4 | **Lead deletion** | There's no "delete lead" API or UI — only "Convert" and "Archive" (sets status to dead). |
| I5 | **Pagination** | No pagination anywhere — `/api/state` returns ALL leads, conversations, docs. For a business with thousands of leads this will be extremely slow. |
| I6 | **Search / Filter** | No search or filter on the pipeline view. Leads are grouped by status but you can't search by name, company, phone, etc. |
| I7 | **Conversation history view** | Shows all messages but has no search within conversation, no filtering by date, no export. |
| I8 | **Business settings** | Can edit business settings but the UI doesn't allow creating a NEW business — only editing the existing one. |

---

## 12. The "Unsubscribe" Feature (#13)

**Status: ✅ Implemented and tested.**

- `server/agent.ts` lines 7, 17-22: `unsubscribeTriggers` array defines stop words.
- `isUnsubscribeRequest()` function checks messages against triggers.
- Test coverage in `agent.test.ts` lines 82-111: 10 test cases, including edge cases like not false-positive on words containing "stop".
- When detected (agent.ts lines 182-196): Sets lead status to `dead`, clears follow-up, sends confirmation reply.
- **Issue:** The unsubscribe confirmation text ("You've been unsubscribed...") is hardcoded in English with no customization.

---

## 13. The "Negative Scoring" Feature (#14)

**Status: ✅ Implemented and tested.**

- `server/scoring.ts` lines 1-12: `NEGATIVE_POINTS` map with 5 categories.
- Lines 38-52: `NEGATIVE_KEYWORDS` map with keywords for each category.
- `negativeScore()` function matches body text against keywords.
- `scoreLead()` applies negative scores when `body` parameter is provided.
- Test coverage in `scoring.test.ts` lines 33-80: 14 test cases covering all negative categories.
- **Issue:** `negativeScore()` is NOT actually called during normal message processing in `agent.ts`. The `scoreLead()` call in agent.ts line 220 does NOT pass the `body` parameter (only `scoredLead` and `patch`), so negative scoring via keyword matching only works if explicitly called — it's **not wired into the agent pipeline**.

---

## 14. The "Slack Alerts" Feature (#15)

**Status: ⚠️ Implemented but has issues.**

- `server/agent.ts` lines 60-97: `triggerEscalationAlert()` function sends formatted Slack message with lead details.
- Called at line 308 when `shouldEscalate` is true.
- **Issue 1:** The function checks `if (!business.slackWebhookUrl) return;` — so it silently does nothing if no webhook URL.
- **Issue 2:** Slack webhook URL is read from the business record, but the in-memory demo business (store.ts line 14) uses `Bun.env.SLACK_WEBHOOK_URL` which only works for the demo business. For Butterbase-stored businesses, the webhook URL must be set per-business.
- **Issue 3:** No retry logic if Slack webhook returns an error (e.g., rate limiting).
- **Issue 4:** The Slack alert fires on EVERY escalation, not just the first time. The `!updatedLead.escalated` check at line 305 should prevent duplicates since it sets `escalated: true`, but if the store update fails, the Slack alert fires again.
- **Issue 5:** No test coverage for the Slack alert function at all.

---

## 15. The "RAG" Feature (#16)

**Status: ✅ Implemented end-to-end.**

- `server/butterbase.ts` lines 87-102: `queryProductContext()` calls MCP `rag_query` tool.
- Falls back to `localProductContext()` when Butterbase is not configured.
- `ingestProductDoc()` creates collections and ingests documents via MCP.
- Test coverage in `butterbase.test.ts` lines 114-124: Tests local fallback.
- **Issue 1:** If Butterbase is configured but RAG is empty, the fallback to `localProductContext` might provide irrelevant information.
- **Issue 2:** The `recall` vs `rag_query` split: `callMcpTool("rag_query", ...)` is used but the earlier code also had `recall` references in plan.md. The current implementation uses `rag_query` only, which is fine but should be verified against the actual MCP tool.
- **Issue 3:** No handling for when RAG returns chunk content that could be truncated or malformed.

---

## 16. Admin Dashboard (#17)

**Status: ⚠️ Functional but incomplete.**

| Feature | Status |
|---------|--------|
| View leads grouped by status | ✅ |
| View conversation thread | ✅ |
| Manual reply | ✅ |
| Convert/Archive leads | ✅ |
| Book meetings (Google Calendar) | ✅ |
| Edit business settings | ✅ |
| View debug logs | ✅ |
| Real-time SSE updates | ✅ |
| **Create new business** | ❌ Missing |
| **Switch between businesses** | ❌ Missing |
| **Delete leads** | ❌ Missing |
| **Delete docs** | ❌ Missing |
| **Search/filter leads** | ❌ Missing |
| **Pagination** | ❌ Missing |
| **Full conversation history search** | ❌ Missing |
| **Lead timeline/activity log** | ❌ Missing |
| **Export leads** | ❌ Missing |

---

## 17. Spectrum Outbound Messaging (#18)

**Status: ✅ Messages are sent, not just logged.**

- `server/spectrumClient.ts` lines 97-104: `sendSpectrumMessage()` creates a space and calls `space.send()`.
- `server/photon.ts` lines 56-70: `sendPhotonMessage()` first tries Spectrum, then falls back to Photon REST API.
- Dry-run mode (`PHOTON_DRY_RUN=true` or `"1"`) prevents actual sending and logs instead.
- **Issue:** If Spectrum is configured but the message send fails, and `PHOTON_REST_FALLBACK` is not set, the error propagates to the agent's catch handler (agent.ts line 208), which triggers the emergency fallback message instead of the actual reply. This means a failed outbound send will cause the agent to send a completely different reply.

---

## 18. Dry-Run Mode (#19)

**Status: ✅ Implemented but partial.**

- `server/photon.ts` lines 47-54: Dry-run check at the top of `sendPhotonMessage()`.
- Checked in `server/index.ts` line 149 for diagnostics.
- **Issue:** The dry-run check in photon.ts ONLY checks for `"1"` and `"true"`. The `.env.example` documents `PHOTON_DRY_RUN=true`, but the code also checks for `"1"`, which is inconsistent. It should normalize with a utility function.
- **Issue:** The dry-run mode doesn't apply to the Spectrum listener path — inbound messages are still processed and replies are attempted.

---

## 19. Calendly Integration (#20)

**Status: ❌ Calendly is prompt-only, not integrated.**

- The `calendlyUrl` field is stored in the Business model.
- `server/butterbase.ts` line 153: The system prompt tells the agent: *"If the user asks to book a meeting and a Calendly URL is available, share this link: ${business.calendlyUrl}"*.
- **The actual meeting booking is handled entirely through Google Calendar API** (`server/calendar.ts`).
- There is **no actual Calendly API integration** — no CreateEvent, no webhook, nothing.
- The Calendly URL in the prompt serves only as a fallback message the agent can share. The agent never calls Calendly.

---

## 20. butterbase.ts vs butterbaseStore.ts (#21)

**Status: ⚠️ Separate responsibilities but confusion risk.**

| File | Purpose |
|------|---------|
| `butterbase.ts` | AI/RAG adapter — calls Butterbase MCP for LLM, RAG, doc ingest |
| `butterbaseStore.ts` | Database adapter — REST CRUD against Butterbase tables |

**Issues:**
- Both files use `Bun.env.BUTTERBASE_API_KEY` and build their own headers (butterbaseStore.ts line 12-16, butterbase.ts lines 10-16).
- `butterbaseStore.ts` has its own `enabled()` check while `butterbase.ts` checks `apiKey()` inline.
- There's no shared config module for Butterbase connection details — each file handles URL construction independently.
- The `butterbase.schema.json` defines the DB schema but neither file references it — it's just documentation.

---

## 21. Test Coverage Gaps (#22)

| Area | Coverage | Gaps |
|------|----------|------|
| `parseAgentResponse` | ✅ Excellent | 7 tests covering all edge cases |
| `isUnsubscribeRequest` | ✅ Excellent | 10 tests including case insensitivity and false positives |
| `scoreLead` | ✅ Good | 8 tests for scoring logic |
| `negativeScore` | ✅ Good | 12 tests for negative keyword detection |
| `normalizeAgentPatch` | ✅ Good | 3 tests |
| `statusForScore` | ✅ Good | 5 tests |
| `buildSystemPrompt` | ✅ Good | 10 tests covering content and structure |
| `queryProductContext` | ✅ Good | 2 tests for local fallback |
| `ingestProductDoc` | ✅ Basic | 2 tests for local fallback |
| `dataStore` | ✅ Good | 9 tests covering all CRUD operations |
| `debugLog` | ✅ Excellent | 10 tests including sanitization |
| **`processInboundMessage`** | **❌ MISSING** | The core agent pipeline is **entirely untested** — no integration tests for the full message processing flow. |
| **`checkFollowUps`** | **❌ MISSING** | Follow-up scheduling logic is untested. |
| **`triggerEscalationAlert`** | **❌ MISSING** | Slack alert function is untested. |
| **`sendPhotonMessage`** | **❌ MISSING** | Photon/Spectrum message sending is untested. |
| **`createCalendarEvent`** | **❌ MISSING** | Google Calendar booking is untested. |
| **All API routes** | **❌ MISSING** | No integration tests for any API endpoints. |
| **Dashboard components** | **❌ MISSING** | No frontend tests. |

---

## 22. Missing End-of-Conversation Debrief (#24)

**Status: ❌ Not implemented.**

When a lead says "bye", "goodbye", "thanks" (closing signal), or goes cold:
- The agent continues selling or asks qualification questions.
- There is **no debrief logic** — no summary stored, no handover notes generated, no automatic "dead lead" marking for closing signals (unless they explicitly say "unsubscribe" or "not interested").
- The `isUnsubscribeRequest()` only catches explicit opt-out phrases. Casual disengagement ("thanks, I'll think about it", "bye", "talk later") is treated as a normal conversation.
- The follow-up scheduler handles cold leads, but only if `follow_up_needed` is true and the lead isn't escalated.

---

## 23. Multiple Businesses (#25)

**Status: ⚠️ Partial support — API is ready, UI is not.**

**API:** The data model supports multiple businesses (`businessId` on leads, conversations, docs). The store CRUD works for multiple businesses.

**Dashboard (`src/App.tsx`):**
- Line 100: `const business = createMemo(() => dashboard()?.businesses[0]);` — **Always selects the first business.** There's no business selector/switcher.
- Line 100+: All lead display, doc management, and settings are bound to this single business.
- The Pipeline view shows ALL leads regardless of business (no filtering by business).

**In-memory store:** Only creates one demo business. Multiple businesses can be added via API but the UI won't show them properly.

---

## 24. Additional Issues Found

### 24a. Webhook Signature Verification Bypass
`server/index.ts` lines 39-40: If `secret` is not set (no `PHOTON_WEBHOOK_SECRET`, no `PHOTON_PROJECT_SECRET`, no `PROJECT_SECRET`), verification is **skipped** and returns `true`. Any unauthenticated POST to `/webhook/inbound` will be accepted.

### 24b. Hardcoded WebSocket URL
`server/realtime.ts` line 3: `app_zi65sn0a4kmb` is hardcoded instead of using `Bun.env.BUTTERBASE_APP_ID`. This is likely a copy-paste from development.

### 24c. SSE Event Stream Format Mismatch
`server/index.ts` line 96: The SSE endpoint sends `event: message\ndata: ${data}\n\n`.
But `server/realtime.ts` line 83: `addSSEClient` sends `client.write(JSON.stringify({ type: "connected" }))` without the `event:` prefix.
This means the initial connected event from `addSSEClient` doesn't follow SSE format properly — it's just raw JSON without `data:` prefix.

### 24d. Google Calendar uses `process.env` instead of `Bun.env`
`server/calendar.ts` lines 62, 76, 197, 206: Uses `process.env.GOOGLE_SERVICE_ACCOUNT_*` and `process.env.GOOGLE_CALENDAR_ID` instead of `Bun.env.*`, which is inconsistent with the rest of the codebase and won't work with the custom `.env` loader in `env.ts` (which sets `Bun.env`).

### 24e. ButterbaseStore uses `enabled()` but never re-checks
`server/dataStore.ts` line 18: `let preferButterbase = butterbaseStore.enabled();` — Only checked at module load time. If Butterbase credentials become available after startup, the system won't use them.

### 24f. Rate limiting is superficial
The only rate limiting is the per-lead check in agent.ts (5 messages in 60 seconds). There's no global rate limiting, no IP-based rate limiting, and the per-lead check is bypassed if messages come through different providerMessageIds.

### 24g. No request timeout on API routes
All API routes use `Bun.serve` default timeouts. There's no configurable timeout on any endpoint.

### 24h. In-memory store is not persistent
`server/store.ts`: Data is stored in Maps. On server restart, ALL data is lost. The demo business is recreated from scratch each time.

### 24i. Follow-up messages are not AI-generated
`server/agent.ts` line 324: The follow-up message is a hardcoded template: `"Hey ${lead.name || "there"} - just wanted to check back in..."`. It does NOT use the LLM to generate a contextual follow-up based on the conversation history.

---

## Summary of Severity Levels

| Severity | Count | Key Items |
|----------|-------|-----------|
| **CRITICAL** | 1 | No authentication on any API |
| **HIGH** | 4 | CORS wide open, hardcoded app ID, webhook can bypass signature check, no input validation on admin API |
| **MEDIUM** | 12 | Negative scoring not wired, no debrief, multiple business UI missing, Calendar uses process.env, no pagination, etc. |
| **LOW** | 15 | Hardcoded values, unused import/field, console.log in prod, etc. |

---

## Priority Actions (in order)

1. **CRITICAL:** Add authentication to all dashboard API routes
2. **HIGH:** Fix `realtime.ts` to use `Bun.env.BUTTERBASE_APP_ID` instead of hardcoded ID
3. **HIGH:** Add webhook signature verification or IP allowlist for webhook endpoint
4. **HIGH:** Restrict CORS in production
5. **HIGH:** Wire `negativeScore()` into the agent pipeline (`agent.ts` line 220)
6. **MEDIUM:** Fix Calendar to use `Bun.env` consistently (or merge env loading approaches)
7. **MEDIUM:** Add end-of-conversation debrief logic
8. **MEDIUM:** Implement business switching in the dashboard
9. **MEDIUM:** Add pagination to lead/conversation APIs
10. **MEDIUM:** Remove unnecessary `as any` casts

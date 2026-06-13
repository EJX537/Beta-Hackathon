# Project Overview: TextRep

> **Hackathon:** Beta Super Hackathon — Agent Native Company  
> **Track:** Autonomous GTM & Operations + MVP Speed-Run  
> **Date:** June 13, 2026  
> **Prize Targets:** Audience Favorite · Best Use of Photon · Best Use of Butterbase

---

## What It Is

**TextRep** is an AI-powered sales agent that lives on a dedicated iMessage/SMS phone number. It autonomously responds to, qualifies, and escalates B2B sales leads via text message — replacing the need for a human SDR (Sales Development Representative).

The agent responds in under 3 seconds, 24/7, using RAG over company product docs, captures structured lead data (BANT framework), handles objections, books meetings, and alerts the business owner via Slack when a lead is hot.

---

## Project Structure

```
Beta-Hackathon/
├── .env.example              # Required environment variables (API keys, config)
├── .gitignore
├── README.md                 # Setup & run instructions
├── package.json              # Bun project config (name: "textrep")
├── bun.lock
├── tsconfig.json             # TypeScript config (ES2022, SolidJS JSX)
├── vite.config.ts            # Vite build config with SolidJS plugin + API proxy
├── tailwind.config.ts        # Tailwind config (custom palette: ink, mist, moss, ember, skyglass)
├── postcss.config.cjs        # PostCSS (Tailwind + Autoprefixer)
├── index.html                # SPA entrypoint
├── butterbase.schema.json    # Declarative Butterbase DB schema (4 tables)
├── docs/
│   └── plan.md               # Full design document (architecture, schema, prompts, demo runbook)
├── public/                   # Static assets
├── dist/                     # Build output
├── node_modules/
├── server/                   # Bun API backend (TypeScript)
│   ├── index.ts              # HTTP server (Bun.serve), all REST + webhook routes
│   ├── types.ts              # TypeScript types (Business, Lead, ConversationMessage, etc.)
│   ├── store.ts              # In-memory data store (for local dev / fallback)
│   ├── butterbaseStore.ts    # Butterbase DB-backed store adapter (production)
│   ├── dataStore.ts          # Store adapter pattern — auto-switches between memory & Butterbase
│   ├── agent.ts              # Core agent logic: inbound processing, scoring, follow-ups, Slack alerts
│   ├── butterbase.ts         # Butterbase AI/RAG adapter (LLM calls, RAG queries, doc ingestion)
│   ├── scoring.ts            # Lead scoring engine (BANT field points, status thresholds)
│   ├── photon.ts             # Photon SMS/iMessage outbound sender (with Spectrum fallback)
│   ├── spectrumClient.ts     # Spectrum iMessage client (connection, status, outbound send)
│   ├── spectrumListener.ts   # Spectrum listener for inbound iMessages
│   ├── phone.ts              # Phone number normalization & comparison utilities
│   ├── debugLog.ts           # Structured debug event logger (ring buffer, 200 events)
│   └── env.ts                # Env loader (loads .env file into Bun.env)
├── src/                      # SolidJS frontend dashboard
│   ├── main.tsx              # App entrypoint
│   ├── App.tsx               # Main dashboard component (pipeline, settings, debug views)
│   ├── styles.css            # Tailwind directives + base styles
│   ├── lib/
│   │   ├── api.ts            # API client functions (getState, sendReply, etc.)
│   │   └── types.ts          # Frontend TypeScript types (mirrors server types)
│   └── components/
│       ├── Conversation.tsx  # Conversation thread component (chat UI)
│       ├── LeadCard.tsx      # Lead pipeline card component
│       └── Metric.tsx        # Summary metric card component
```

---

## Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Messaging** | Photon Spectrum | iMessage + SMS — no telco complexity |
| **Backend** | Bun + TypeScript | Single runtime, fast iteration |
| **LLM** | Claude (claude-sonnet-4-6) via Butterbase Gateway | Best instruction-following |
| **Database** | Butterbase DB (Postgres) | Real-time sync, built-in auth, zero DevOps |
| **RAG** | Butterbase RAG | Document ingestion + semantic search over product docs |
| **Frontend** | SolidJS + Tailwind | Fast, reactive dashboard |
| **Alerts** | Slack Webhooks | Real-time push for hot leads |
| **Build** | Vite + TypeScript + Bun | Modern build pipeline |

---

## Architecture Overview

```
Prospect (iMessage/SMS)
        │
        ▼
Photon / Spectrum ──POST /webhook/inbound──► TextRep Backend (Bun)
                                                    │
                               ┌────────────────────┼────────────────────┐
                               │                    │                    │
                               ▼                    ▼                    ▼
                        Butterbase DB        Butterbase Gateway    Slack Webhook
                        (leads, convos,      (Claude LLM + RAG)    (hot lead alerts)
                         businesses, docs)
                               │
                               ▼
                        Dashboard (SolidJS + Tailwind)
                        - Lead pipeline (Kanban)
                        - Conversation viewer
                        - Settings (business profile, doc upload)
                        - Debug console
```

---

## Key Workflows

### 1. Inbound Message Processing
1. Photon/Spectrum receives a text from a prospect
2. Webhook POST to `server/index.ts` → `/webhook/inbound`
3. Message verified by HMAC signature
4. Business matched by destination phone number
5. Lead upserted (found by business + phone number)
6. Message saved to conversation history
7. RAG query retrieves relevant product context
8. System prompt built with business profile, history, and RAG context
9. LLM called via Butterbase Gateway (or local fallback)
10. Response parsed — reply text extracted, structured data extracted from `<AGENT_DATA>` block
11. Lead score updated (BANT fields: name +10, email +15, company +10, use case +15, budget +20, timeline +20/10)
12. Assistant reply saved and sent back via Photon/Spectrum
13. If score ≥ threshold or user asks for human → Slack alert fired
14. If conversation goes cold → follow-up scheduled (30 min)

### 2. Lead Scoring
| Signal | Points |
|---|---|
| Name captured | +10 |
| Email captured | +15 |
| Company captured | +10 |
| Role captured | +5 |
| Use case described | +15 |
| Budget range given | +20 |
| Timeline < 3 months | +20 |
| Timeline 3-12 months | +10 |

Score → Status mapping: 0=new, 1-39=qualifying, 40-69=warm, 70-100=hot

### 3. Follow-Up Scheduler
- Runs every 5 minutes (`setInterval` in `server/index.ts`)
- Checks for leads with `followUpSent=false`, `followUpAt` in the past, status `qualifying` or `warm`
- Sends re-engagement message via Photon

---

## Data Model (4 Tables)

### `businesses`
Each business using TextRep. Has a dedicated phone number, agent name, Slack/Calednly config, lead score threshold.

### `leads`
One row per prospect per business. Tracks phone, captured fields (name, email, company, role, use_case, budget, timeline), score, status, escalation state, follow-up scheduling.

### `conversations`
Every message in every thread — role (user/assistant), content, timestamps. Indexed on lead_id + timestamp.

### `docs`
Metadata for ingested product docs. Tracks filename, file type, RAG doc ID, processing status.

---

## Frontend Dashboard

**Single-page app** with three views:

| View | Purpose |
|---|---|
| **Pipeline** | Kanban board of leads by status (new→qualifying→warm→hot→converted→dead). Select a lead to see conversation thread + profile panel. Convert/Archive buttons. |
| **Settings** | Edit business profile (name, phone, agent name, Slack URL, Calendly, description). Upload product docs for RAG. |
| **Debug** | Live diagnostics (Spectrum status, Photon config, Butterbase status, store mode). Debug event log with expandable details. |

Auto-refreshes every 4 seconds.

---

## Key Design Decisions

1. **Dual-store architecture** (`dataStore.ts`): The app auto-detects if Butterbase credentials are present. If yes, it uses the Butterbase-backed store; if not (or on Butterbase failure), it falls back to the in-memory demo store. The API boundaries are identical, so the dashboard works either way.

2. **Local agent fallback**: If `BUTTERBASE_API_KEY` is not set, the agent uses a rule-based `localAgentResponse()` that does basic intent detection and qualification questions. This lets the full demo run without any external dependencies.

3. **Structured agent output**: The LLM emits a `<AGENT_DATA>` JSON block at the end of every response. This is parsed server-side and stripped before the reply reaches the prospect. It drives lead scoring, escalation decisions, and field extraction.

4. **Photon/Spectrum dual path**: Outbound messages try Spectrum first (iMessage), fall back to Photon REST API (SMS), with a dry-run mode for local testing.

5. **HMAC webhook verification**: Inbound Photon webhooks are verified using SHA-256 HMAC before processing.

---

## Server Routes

### Webhook
| Method | Path | Purpose |
|---|---|---|
| POST | `/webhook/inbound` | Receive inbound messages from Photon |

### API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/state` | Full dashboard state dump |
| GET | `/api/debug/diagnostics` | Configuration status & likely issues |
| GET | `/api/debug/events` | Recent debug events (ring buffer) |
| DELETE | `/api/debug/events` | Clear debug log |
| POST | `/api/businesses` | Create business |
| GET/PATCH | `/api/businesses/:id` | Read/update business |
| GET | `/api/businesses/:id/leads` | List leads for business |
| GET | `/api/businesses/:id/stats` | Aggregate stats |
| GET/PATCH | `/api/leads/:id` | Read/update lead |
| GET | `/api/leads/:id/conversation` | Get conversation thread |
| POST | `/api/leads/:id/conversation` | Send manual reply |
| GET/POST | `/api/businesses/:id/docs` | List/add documents |
| DELETE | `/api/docs/:id` | Delete document |
| POST | `/api/follow-ups/run` | Trigger follow-up check |
| GET | `/health` | Health check |

---

## Environment Variables

| Variable | Purpose |
|---|---|
| `BUTTERBASE_API_KEY` | Butterbase API key (LLM + RAG) |
| `BUTTERBASE_APP_ID` | Butterbase app ID (currently `app_zi65sn0a4kmb`) |
| `BUTTERBASE_MODEL` | LLM model (default: `claude-sonnet-4-6`) |
| `PHOTON_API_KEY` | Photon API key (alt auth) |
| `PHOTON_PROJECT_ID` / `PHOTON_PROJECT_SECRET` | Photon project credentials |
| `PHOTON_WEBHOOK_SECRET` | For HMAC verification |
| `PHOTON_DRY_RUN` | `true` to log instead of send |
| `SPECTRUM_LISTEN` | Enable Spectrum listener |
| `SLACK_WEBHOOK_URL` | For hot lead alerts |
| `PUBLIC_APP_URL` | Dashboard base URL |
| `PORT` / `HOST` | Server bind config (default: 3100 / 127.0.0.1) |

---

## Running Locally

```bash
bun install
cp .env.example .env
# Fill in optional API keys (runs in dry-run mode without them)
bun run dev:all    # Starts API server + Vite dashboard concurrently
```

- Dashboard: http://localhost:5173
- API: http://localhost:3100
- Demo webhook: `curl -X POST http://localhost:3100/webhook/inbound -H 'Content-Type: application/json' -d '{"id":"demo-1","from":"+15554440000","to":"+15550101010","body":"Hi, I run sales at Acme and want to automate lead follow-up","platform":"sms"}'`

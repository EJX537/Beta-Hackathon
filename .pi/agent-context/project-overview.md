# Project Overview: TextRep

> Generated: 2026-06-13
> Purpose: Comprehensive project understanding for AI agents working on this codebase

---

## 1. What Is This Project?

**TextRep** is an **AI-powered B2B sales agent** that lives on a dedicated iMessage/SMS phone number. It autonomously responds to, qualifies (using BANT methodology: Budget, Authority, Need, Timeline), and escalates leads via text message — replacing the need for a human SDR (Sales Development Representative).

It was **built for the Beta Super Hackathon 2026** (Track: Autonomous GTM & Operations).

**Prize Targets:** Audience Favorite · Best Use of Photon · Best Use of Butterbase

### Key Capabilities
- Responds to inbound prospects **in under 3 seconds, 24/7**
- **Knows the product** via RAG over uploaded company docs
- **Qualifies leads** using a structured BANT-style funnel
- **Handles objections** using pre-loaded scripts
- **Captures lead data** (name, email, company, budget, timeline)
- **Books meetings** or escalates to a human when the lead is hot
- **Follows up automatically** if a conversation goes cold
- Slack alerts for hot leads (score ≥ 70)

---

## 2. Tech Stack

| Layer | Technology | Details |
|-------|-----------|---------|
| **Backend runtime** | **Bun** (v1.3+) | TypeScript-first, fast startup, serves on port 3100 |
| **Frontend framework** | **SolidJS** + TypeScript | Vite dev server on port 5173 |
| **Styling** | **Tailwind CSS v3** | Custom theme (ink, moss, ember, mist, skyglass colors) |
| **AI / LLM** | **MiniMax M3** via **Butterbase Gateway** | OpenAI-compatible endpoint, 1M context window |
| **RAG** | **Butterbase MCP + Gateway** | Document ingestion + query for product context |
| **Database** | **Butterbase DB** (Postgres) | With in-memory fallback for local dev |
| **Messaging** | **Photon Spectrum** (iMessage) + **Photon REST** (SMS fallback) | |
| **Alerts** | Slack webhooks | For hot lead escalation |
| **Testing** | Vitest | Configuration: `vitest.config.ts` |
| **Type checking** | TypeScript v5.9 | `tsc --noEmit` |
| **Build tool** | Vite v7 | `vite build` for frontend |
| **Package manager** | Bun | `bun.lock` lockfile |

### Key Dependencies (from `package.json`)
- `solid-js` ^1.9.10 — Frontend UI
- `lucide-solid` ^0.468.0 — Icons
- `concurrently` ^9.2.1 — Running API + web dev servers together
- `googleapis` ^173.0.0 — Google Calendar API (meeting booking)
- `jsonwebtoken` ^9.0.3 — JWT auth
- `spectrum-ts` ^4.2.0 — Photon Spectrum client
- `vite-plugin-solid` ^2.11.8 — SolidJS Vite integration

---

## 3. Deployment Config

### ❌ No existing deployment config found

- **No Dockerfile** exists anywhere in the project
- **No CI/CD pipeline** — no GitHub Actions workflows, no `.github/workflows/`
- **No Vercel/Netlify/Cloudflare/Railway/Render config files** — no `vercel.json`, `netlify.toml`, `fly.toml`, `render.yaml`, `Dockerfile`, `docker-compose.yml`
- **No deploy scripts** in `scripts/` (directory is empty)
- **No `Procfile`** or serverless adapter config

### Deployment Intention (from docs/plan.md)
The design document specifies:
- **Frontend** → Vercel (free tier)
- **Backend** → Railway or Render (free tier)
- But **no actual config has been created** — this is still TODO

### .rocketride/ directory
Contains RocketRide pipeline builder docs and a large `services-catalog.json`. This is a framework/tool for building AI pipelines, but it's not currently wired into the project. The `.gitignore` excludes `.rocketride/`.

---

## 4. Project Structure

```
textrep/
├── README.md                      # Project overview + quick start
├── AGENTS.md                      # RocketRide instructions for AI agents
├── package.json                   # Dependencies, scripts (dev, build, test)
├── bun.lock                       # Bun lockfile
├── tsconfig.json                  # TypeScript config (ES2022, SolidJS JSX)
├── vite.config.ts                 # Vite config (port 5173, proxy /api -> :3100)
├── vitest.config.ts               # Vitest config (Node env, test files in server/)
├── tailwind.config.ts             # Tailwind theme (custom colors, shadows)
├── postcss.config.cjs             # PostCSS: Tailwind + Autoprefixer
├── index.html                     # SPA entry point for the dashboard
├── .env.example                   # Required environment variables
├── .gitignore                     # Ignores node_modules, dist, .env, .rocketride
├── butterbase.schema.json         # Declarative Butterbase DB schema (4 tables)
│
├── server/                        # Bun API backend
│   ├── index.ts                   # HTTP routes (Bun.serve), CORS, webhook handler, API endpoints
│   ├── agent.ts                   # Core message processing pipeline
│   ├── butterbase.ts              # LLM calls + RAG via Butterbase Gateway + MCP
│   ├── butterbaseStore.ts         # Butterbase DB persistence layer (REST CRUD)
│   ├── dataStore.ts               # Store adapter pattern (auto-switches between memory & Butterbase)
│   ├── store.ts                   # In-memory data store (local dev fallback)
│   ├── scoring.ts                 # BANT-based lead scoring engine
│   ├── photon.ts                  # Photon REST messaging (SMS fallback)
│   ├── spectrumClient.ts          # Photon Spectrum (iMessage) client
│   ├── spectrumListener.ts        # Inbound iMessage listener
│   ├── auth.ts                    # Butterbase authentication helpers
│   ├── calendar.ts                # Google Calendar integration (meeting booking)
│   ├── realtime.ts                # Butterbase Realtime WebSocket subscriptions
│   ├── phone.ts                   # Phone number utilities
│   ├── env.ts                     # Environment variable setup
│   ├── debugLog.ts                # Debug event ring buffer
│   ├── types.ts                   # Shared backend types (Business, Lead, etc.)
│   ├── test-setup.ts              # Vitest setup
│   ├── *.test.ts                  # Test files (agent, butterbase, dataStore, scoring, debugLog)
│   └── *.spec.ts                  # Spec files
│
├── src/                           # SolidJS frontend dashboard
│   ├── main.tsx                   # Entry point
│   ├── App.tsx                    # Main dashboard (pipeline view + lead detail)
│   ├── styles.css                 # Tailwind imports + custom fonts
│   ├── styles/                    # Additional styles
│   ├── lib/
│   │   ├── api.ts                 # API client (fetch wrapper)
│   │   └── types.ts               # Frontend types
│   └── components/
│       ├── Conversation.tsx       # Message thread view
│       └── LeadCard.tsx           # Lead card in pipeline columns
│
├── docs/
│   └── plan.md                    # Full design document (architecture, schema, prompts, demo runbook)
│
├── public/                        # Static assets (currently empty)
│
├── scripts/                       # Scripts directory (currently empty)
│
├── .vscode/
│   └── mcp.json                  # VS Code MCP config for Butterbase
│
├── .github/
│   └── copilot-instructions.md   # GitHub Copilot instructions (RocketRide)
│
├── .pi/
│   └── agent-context/            # Agent-generated context files
│       ├── project-overview.md   # This file
│       ├── audit.md              # Code audit findings
│       └── research-butterbase-realtime.md  # Butterbase realtime research
│
├── .rocketride/                   # RocketRide AI pipeline builder (excluded from git)
│   ├── docs/                     # RocketRide documentation
│   ├── schema/                   # Schema files
│   └── services-catalog.json     # Catalog of RocketRide services
│
├── node_modules/                  # Dependencies (gitignored)
├── dist/                         # Build output (gitignored)
└── service-account-key.json      # Google service account key (gitignored)
```

---

## 5. Architecture in Brief

### Data Flow
```
Prospect texts number (iMessage/SMS)
  → Photon Spectrum receives it
  → Photon sends webhook POST to TextRep backend
  → TextRep processes: load history → query RAG → build prompt → call LLM
  → Parse response → update lead score → save conversation
  → Send reply back via Photon
  → Trigger Slack alert if lead is "hot" (score ≥ 70)
```

### Dual-Store Pattern
- `dataStore.ts` tries **Butterbase DB** first (via `butterbaseStore.ts`)
- Falls back to **in-memory store** (`store.ts`) if Butterbase is unavailable
- Once in memory mode, restart required to retry Butterbase

### Agent Output Structure
The LLM emits a `<AGENT_DATA>` JSON block at the end of every response. This is parsed server-side and stripped before the reply reaches the prospect. It drives:
- Lead scoring (BANT field points)
- Escalation decisions
- Entity extraction (name, email, company, budget, timeline)

### LLM Configuration
- **Default model:** `minimax/minimax-m3` (1M context window)
- **Endpoint:** `https://api.butterbase.ai/v1/{app_id}/chat/completions` (app-scoped)
- **Fallback:** `https://api.butterbase.ai/v1/chat/completions` (gateway mode, no app_id)
- **Local fallback:** Rule-based `localAgentResponse()` when no API key is configured

### Database Schema (4 tables)
1. **businesses** — One per customer (name, phone_number, owner_email, settings)
2. **leads** — One per prospect per business (phone_number, captured fields, score, status)
3. **conversations** — Message history (lead_id, role, content, timestamp)
4. **docs** — Uploaded RAG document metadata (business_id, filename, rag_doc_id)

### Lead Statuses & Scoring
- Statuses: `new` → `qualifying` → `meeting_booked` → `converted` → `dead`
- Score 0–100 based on captured BANT fields (budget +20, email +15, etc.)
- Hot = score ≥ 70 → Slack alert fires

---

## 6. Butterbase References

Butterbase is deeply integrated throughout the project:

### What it provides
1. **Database** — Postgres-based, schema defined in `butterbase.schema.json`
2. **AI Gateway** — OpenAI-compatible chat completions endpoint
3. **RAG** — Document ingestion and semantic search
4. **MCP tools** — Schema management, data operations, realtime config
5. **Auth** — End-user JWT auth and API key auth
6. **Realtime** — WebSocket subscriptions for live dashboard updates

### Key files using Butterbase
- `server/butterbase.ts` — AI/RAG adapter (LLM calls, RAG queries, doc ingestion)
- `server/butterbaseStore.ts` — Database CRUD adapter (REST against Butterbase tables)
- `server/dataStore.ts` — Store abstraction layer with Butterbase → memory fallback
- `server/auth.ts` — Authentication helpers against Butterbase
- `server/realtime.ts` — WebSocket realtime subscriptions
- `butterbase.schema.json` — Declarative schema definition
- `src/lib/types.ts`, `src/App.tsx` — Frontend Butterbase connection status display
- `.vscode/mcp.json` — VS Code MCP server config pointing to `https://api.butterbase.ai/mcp`

### Butterbase App
- **App ID:** `app_zi65sn0a4kmb`
- **Name:** `textrep-hackathon`
- **API URL:** `https://api.butterbase.ai/v1/app_zi65sn0a4kmb`
- **App URL:** `https://textrep-hackathon.butterbase.dev`
- **MCP URL:** `https://api.butterbase.ai/mcp`
- **Realtime URL:** `wss://api.butterbase.ai/v1/{app_id}/realtime`

### Hardcoded values to note
- `server/realtime.ts` line 5 has the app ID hardcoded as fallback
- `server/butterbase.ts` has several hardcoded URLs and defaults
- The app has already been provisioned and is in "ready" status

---

## 7. Key Design Decisions

1. **Dual-store architecture**: Butterbase DB for production, in-memory for local dev without credentials
2. **Local agent fallback**: Rule-based responses when no API key is configured — lets full demo run offline
3. **Structured agent output**: LLM emits `<AGENT_DATA>` JSON block parsed server-side — drives scoring and extraction
4. **Rate limiting**: 5 messages per 60s per phone number — prevents runaway costs
5. **Follow-up scheduler**: Checks every 5 minutes for stale conversations needing re-engagement
6. **Photon dry-run mode**: `PHOTON_DRY_RUN=true` logs replies instead of sending — safe for testing

---

## 8. Next Steps / TODO (from docs)

1. Apply Butterbase schema via MCP (`dry_run_schema` → `apply_schema`)
2. Seed demo data (CloudSync business + leads)
3. Create RAG collection and ingest product docs
4. Deploy frontend to Vercel
5. Deploy backend to Railway/Render
6. Register Photon number and set webhook
7. Create deployment configs (Dockerfile, CI/CD, platform configs)
8. Make real-time dashboard subscriptions work with Butterbase Realtime

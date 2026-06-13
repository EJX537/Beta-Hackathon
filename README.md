# TextRep — AI Sales Agent for iMessage/SMS

**Built for the Beta Super Hackathon 2026.** An autonomous AI sales agent that responds to, qualifies (BANT), and escalates B2B leads via text message.

## Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Bun (API server on port 3100) |
| **Frontend** | SolidJS + TypeScript + Tailwind (Vite dev server on port 5173) |
| **AI** | MiniMax M3 via Butterbase Gateway (OpenAI-compatible) |
| **RAG** | Butterbase MCP + Gateway |
| **Database** | Butterbase DB (Postgres) — with in-memory fallback for local dev |
| **Messaging** | Photon Spectrum (iMessage) → Photon REST (SMS fallback) |
| **Alerts** | Slack webhooks for hot leads |

## Quick Start

```bash
bun install
cp .env.example .env
# Fill in your API keys (see "Environment Variables" below)
bun run dev:all
```

Open **http://localhost:5173** for the dashboard.  
API runs on **http://localhost:3100**.

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `BUTTERBASE_API_KEY` | ✅ | — | Butterbase API key for AI + DB |
| `BUTTERBASE_APP_ID` | ✅ | — | Butterbase app ID |
| `BUTTERBASE_MODEL` | ❌ | `minimax/minimax-m3` | LLM model for agent responses |
| `BUTTERBASE_RAG_COLLECTION` | ❌ | — | RAG collection name (auto-derived from business name) |
| `PHOTON_API_KEY` | ❌ | — | Photon bearer token for SMS/iMessage |
| `PHOTON_PROJECT_ID` | ❌ | — | Photon project ID (alt auth) |
| `PHOTON_PROJECT_SECRET` | ❌ | — | Photon project secret (alt auth) |
| `PHOTON_WEBHOOK_SECRET` | ❌ | — | HMAC secret for webhook verification |
| `PHOTON_DRY_RUN` | ❌ | `true` | Log replies instead of sending |
| `PHOTON_SPECTRUM_LISTEN` | ❌ | — | Set to `true` to enable Spectrum listener |
| `SLACK_WEBHOOK_URL` | ❌ | — | Slack webhook for hot lead alerts |
| `PUBLIC_APP_URL` | ❌ | `http://localhost:5173` | Public URL for Slack alert links |
| `PUBLIC_WEBHOOK_URL` | ❌ | — | Public webhook URL for Photon to call |
| `PORT` | ❌ | `3100` | API server port |
| `HOST` | ❌ | `127.0.0.1` | API server host |

Set `PHOTON_DRY_RUN=true` while testing locally — messages are logged instead of sent.

## Project Structure

```
server/               # Bun API server
├── index.ts          # HTTP routes (Bun serve), CORS, webhook
├── agent.ts          # Core message processing pipeline
├── butterbase.ts     # LLM calls + RAG via Butterbase Gateway + MCP
├── butterbaseStore.ts# Butterbase DB persistence layer
├── dataStore.ts      # Store abstraction (Butterbase ↔ memory swap)
├── store.ts          # In-memory store (local dev fallback)
├── scoring.ts        # BANT-based lead scoring engine
├── photon.ts         # Photon REST messaging
├── spectrumClient.ts # Photon Spectrum (iMessage) client
├── spectrumListener.ts# Inbound iMessage listener
├── types.ts          # Shared backend types
└── debugLog.ts       # Debug event ring buffer

src/                  # SolidJS dashboard
├── App.tsx           # Main dashboard (pipeline view + lead detail)
├── main.tsx          # Entry point
├── styles.css        # Tailwind imports + custom fonts
├── lib/
│   ├── api.ts        # API client
│   └── types.ts      # Frontend types
└── components/
    ├── Conversation.tsx  # Message thread view
    └── LeadCard.tsx      # Lead card in pipeline columns
```

## How It Works

1. **Inbound message** arrives via webhook or Spectrum listener
2. **Agent** (`agent.ts`) checks for duplicates, looks up/create the business and lead, performs RAG over product docs
3. **LLM** (`butterbase.ts`) generates a response using the system prompt + product context + conversation history
4. **Scoring** (`scoring.ts`) evaluates the response for BANT signals (Budget, Authority, Need, Timeline) and assigns a score (0–100)
5. **Hot leads** (score ≥ 70) trigger a Slack alert
6. **Reply** is sent via Spectrum (iMessage) → Photon REST (SMS fallback)
7. **Dashboard** at `/` shows pipeline columns (New → Qualifying → Meeting Booked → Converted → Closed)

## Demo

Send a test inbound message:

```bash
curl -X POST http://localhost:3100/webhook/inbound \
  -H 'Content-Type: application/json' \
  -d '{
    "id":"demo-1",
    "from":"+15554440000",
    "to":"+15550101010",
    "body":"Hi, I run sales at Acme and want to automate lead follow-up",
    "platform":"sms"
  }'
```

Check the dashboard or API state:

```bash
curl http://localhost:3100/api/state
```

## Architecture Notes

- **Dual-store**: `dataStore.ts` tries Butterbase first; if unavailable, falls back to in-memory. Once in memory mode, a restart is required to retry Butterbase.
- **Model**: Uses `minimax/minimax-m3` by default (1M context window). Override with `BUTTERBASE_MODEL`.
- **Dry-run**: With `PHOTON_DRY_RUN=true`, outgoing messages are logged to the debug console instead of sent.
- **Rate limiting**: 5 messages per 60s per phone number.
- **Follow-ups**: Checked every 5 minutes for leads needing follow-up.

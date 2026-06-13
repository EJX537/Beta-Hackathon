# TextRep — AI Sales Agent: Comprehensive Design Document

**Version:** 1.1  
**Hackathon:** Beta Super Hackathon — Agent Native Company  
**Date:** June 13, 2026  
**Track:** Autonomous GTM & Operations + MVP Speed-Run  
**Prize Targets:** Audience Favorite · Best Use of Photon · Best Use of Butterbase

---

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [System Architecture](#2-system-architecture)
3. [Butterbase Schema](#3-butterbase-schema)
4. [Agent Design](#4-agent-design)
5. [RAG Pipeline](#5-rag-pipeline)
6. [Conversation State Machine](#6-conversation-state-machine)
7. [System Prompt](#7-system-prompt)
8. [Photon / Spectrum Integration](#8-photon--spectrum-integration)
9. [API Layer](#9-api-layer)
10. [Dashboard](#10-dashboard)
11. [Alerting & Follow-Up Scheduler](#11-alerting--follow-up-scheduler)
12. [Error Handling & Fallbacks](#12-error-handling--fallbacks)
13. [Security & Privacy](#13-security--privacy)
14. [Demo Runbook](#14-demo-runbook)
15. [Build Checklist](#15-build-checklist)
16. [Next Thread Handoff](#16-next-thread-handoff)

---

## 1. Product Overview

### Problem Statement

B2B sales has a response-time crisis. The average SDR takes 42 hours to respond to an inbound lead. Yet 78% of deals go to the first responder. For startups and SMBs without a sales team, most inbound interest evaporates before anyone replies.

Hiring a dedicated SDR costs $60–80k/year with a 3–6 month ramp, making it inaccessible for most early-stage companies.

### Solution

TextRep gives any business a dedicated iMessage/SMS number powered by an AI sales agent. The agent:

- Responds to inbound prospects **in under 3 seconds, 24/7**
- **Knows the product** via RAG over the company's own docs
- **Qualifies leads** using a structured BANT-style funnel
- **Handles objections** using pre-loaded scripts
- **Captures lead data** (name, email, company, budget, timeline)
- **Books meetings** or escalates to a human when the lead is hot
- **Follows up automatically** if a conversation goes cold

### Who It's For

Primary: Seed–Series A startups with inbound interest but no sales team  
Secondary: Agencies managing outreach for multiple clients (multi-number resale)  
Tertiary: SMBs replacing or augmenting part-time sales staff

### Success Metrics (Demo Day)

- Prospect texts number → first reply in < 3 seconds
- Full qualification conversation completes in < 5 minutes of async texting
- Lead card appears in dashboard within 30 seconds of name/email capture
- Escalation Slack ping fires when lead score crosses threshold

---

## 2. System Architecture

### High-Level Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        PROSPECT SIDE                            │
│                                                                 │
│   iPhone / Android                                              │
│   (iMessage / SMS)                                              │
└──────────────────┬──────────────────────────────────────────────┘
                   │ Message
                   ▼
┌─────────────────────────────────────────────────────────────────┐
│                     PHOTON / SPECTRUM                           │
│                                                                 │
│   Receives iMessage/SMS                                         │
│   Sends webhook to TextRep backend                              │
│   Delivers agent replies back to prospect                       │
└──────────────────┬──────────────────────────────────────────────┘
                   │ POST /webhook/inbound
                   ▼
┌─────────────────────────────────────────────────────────────────┐
│                     TEXTREP BACKEND                             │
│                        (Bun / TS)                                │
│                                                                 │
│  1. Receive & validate webhook                                  │
│  2. Load conversation history from Butterbase                   │
│  3. Query RAG for relevant product context                      │
│  4. Build prompt + call LLM via Butterbase Gateway              │
│  5. Parse response, extract lead data                           │
│  6. Update lead score                                           │
│  7. Write updated state to Butterbase                           │
│  8. Return reply to Photon                                      │
│  9. Trigger alerts if threshold crossed                         │
└──────┬───────────────────────┬───────────────────────┬──────────┘
       │                       │                       │
       ▼                       ▼                       ▼
┌─────────────┐   ┌─────────────────────┐   ┌─────────────────────┐
│ BUTTERBASE  │   │  BUTTERBASE GATEWAY  │   │   ALERT SERVICES    │
│             │   │                     │   │                     │
│ DB:         │   │  Routes to Claude   │   │  Slack webhook      │
│  leads      │   │  (claude-sonnet-4-6)│   │  Email (SendGrid)   │
│  convos     │   │                     │   │  SMS nudge via      │
│  businesses │   │                     │   │  Photon             │
│  docs       │   │                     │   │                     │
│             │   │                     │   │                     │
│ RAG index   │   │                     │   │                     │
│ Auth        │   │                     │   │                     │
└─────────────┘   └─────────────────────┘   └─────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────────────────────────┐
│                  DASHBOARD (SolidJS / Tailwind)                  │
│                                                                 │
│   Lead pipeline view         Conversation thread               │
│   Qualification scores       Business doc upload               │
│   Alert settings             Business profile setup            │
└─────────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Layer | Technology | Why |
|---|---|---|
| Messaging | Photon Spectrum | iMessage + SMS with no telco complexity |
| Backend | Bun + TypeScript | Fast hackathon iteration, single runtime |
| LLM | Claude via Butterbase Gateway | Best instruction-following, one Butterbase key |
| Database | Butterbase DB | Real-time sync, built-in auth, zero DevOps |
| RAG | Butterbase RAG | Native PDF/DOCX ingestion, 2-call API |
| Dashboard | SolidJS + Tailwind | User requested stack; fast, small, easy to demo |
| Alerts | Slack Webhooks + Photon | Real-time push to business owner |
| Hosting | Vercel (frontend) + Railway/Render (backend) | Free tier, deploy in minutes |

### Butterbase Provisioning Rule

Use the Butterbase MCP tools as the primary setup path. The API key already registered with Codex should be reused by MCP; do not create or request additional dashboard keys.

Required MCP sequence in a fresh thread:

1. Confirm the Butterbase MCP tools are callable. Expected tools include `init_app`, `list_apps`, `apply_schema`, `dry_run_schema`, `seed_database`, `select_rows`, `insert_row`, `rag_create_collection`, `rag_ingest`, and `manage_ai`.
2. If the app `textrep-hackathon` / `app_zi65sn0a4kmb` exists and is usable, continue with it. Otherwise create a new app with `init_app`.
3. Apply the schema via MCP `dry_run_schema`, then `apply_schema`.
4. Seed the demo business via MCP `seed_database`.
5. Create a RAG collection for the demo business via MCP `rag_create_collection`.
6. Only use REST/curl as a fallback if the Butterbase MCP tools are still not exposed in the new thread.

Known app created during setup attempt:

```text
BUTTERBASE_APP_ID=app_zi65sn0a4kmb
Butterbase app name=textrep-hackathon
Butterbase app URL=https://textrep-hackathon.butterbase.dev
API URL=https://api.butterbase.ai/v1/app_zi65sn0a4kmb
Provisioning status was ready as of June 13, 2026.
```

---

## 3. Butterbase Schema

### Table: `businesses`

Stores each business using TextRep.

```sql
businesses {
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid()
  name         TEXT NOT NULL
  phone_number TEXT UNIQUE NOT NULL   -- The Photon iMessage number assigned
  owner_email  TEXT NOT NULL
  slack_webhook_url TEXT              -- For hot lead alerts
  alert_email  TEXT                   -- Fallback alert email
  lead_score_threshold INT DEFAULT 70 -- Score at which to fire alert
  created_at   TIMESTAMP DEFAULT NOW()
  updated_at   TIMESTAMP DEFAULT NOW()
}
```

### Table: `leads`

One row per unique prospect number.

```sql
leads {
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid()
  business_id     UUID REFERENCES businesses(id)
  phone_number    TEXT NOT NULL              -- Prospect's phone
  name            TEXT                       -- Captured during convo
  email           TEXT                       -- Captured during convo
  company         TEXT                       -- Captured during convo
  role            TEXT                       -- Job title
  use_case        TEXT                       -- What they want to do
  budget          TEXT                       -- Budget range
  timeline        TEXT                       -- Purchase timeline
  lead_score      INT DEFAULT 0              -- 0–100
  status          TEXT DEFAULT 'new'         -- new | qualifying | warm | hot | converted | dead
  last_message_at TIMESTAMP
  follow_up_at    TIMESTAMP                  -- Scheduled follow-up time
  follow_up_sent  BOOLEAN DEFAULT FALSE
  escalated       BOOLEAN DEFAULT FALSE
  notes           TEXT                       -- Agent summary
  created_at      TIMESTAMP DEFAULT NOW()
  updated_at      TIMESTAMP DEFAULT NOW()

  UNIQUE(business_id, phone_number)
}
```

### Table: `conversations`

Every message in every thread.

```sql
conversations {
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid()
  lead_id     UUID REFERENCES leads(id)
  business_id UUID REFERENCES businesses(id)
  role        TEXT NOT NULL    -- 'user' | 'assistant'
  content     TEXT NOT NULL
  timestamp   TIMESTAMP DEFAULT NOW()
}
```

Index: `CREATE INDEX ON conversations(lead_id, timestamp ASC)`

### Table: `docs`

Metadata for ingested RAG documents.

```sql
docs {
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid()
  business_id    UUID REFERENCES businesses(id)
  filename       TEXT NOT NULL
  file_type      TEXT NOT NULL     -- 'pdf' | 'docx' | 'txt'
  rag_doc_id     TEXT              -- Butterbase RAG document ID
  uploaded_at    TIMESTAMP DEFAULT NOW()
  status         TEXT DEFAULT 'processing'  -- processing | ready | error
}
```

### Lead Score Weights

Lead score is computed on each turn:

| Signal | Points |
|---|---|
| Name captured | +10 |
| Email captured | +15 |
| Company captured | +10 |
| Role captured | +5 |
| Use case described | +15 |
| Budget range given | +20 |
| Timeline given (< 3 months) | +20 |
| Timeline given (3–12 months) | +10 |
| Booked meeting | +30 (capped at 100) |
| Negative signal (no budget, wrong fit) | −20 |

---

## 4. Agent Design

### Agent Persona

TextRep behaves as **"Alex"** — a friendly, knowledgeable sales associate who works for the business. Alex is:

- **Warm but efficient** — professional without being stiff
- **Genuinely helpful** — answers questions from product docs before pivoting to qualification
- **Non-pushy** — never uses high-pressure tactics
- **Transparent** — if asked, acknowledges being an AI assistant
- **Concise** — iMessage replies are short (1–4 sentences max per turn)

### Agent Capabilities

| Capability | Description |
|---|---|
| Product Q&A | Answers questions using RAG-retrieved context from uploaded docs |
| Lead Qualification | Systematically collects BANT signals over multiple turns |
| Objection Handling | Responds to price, competitor, timing objections using scripts |
| Entity Extraction | Detects and saves name, email, company, budget, timeline from natural conversation |
| Meeting Booking | Provides Calendly link or requests preferred time slots |
| Escalation | Detects hot leads or explicit "talk to a human" requests and alerts owner |
| Follow-Up | Sends a re-engagement message if prospect goes quiet |
| Graceful Exit | Handles unsubscribes, rude messages, and off-topic conversations |

### What the Agent Does NOT Do

- Close deals (that's the human's job after the warm handoff)
- Send attachments or images (text only via iMessage)
- Make outbound calls
- Access external CRMs (in v1)
- Commit to pricing or custom contracts

---

## 5. RAG Pipeline

### Document Ingestion Flow

```
Business Owner uploads file via dashboard
              │
              ▼
POST /api/docs/upload
  - Validate file type (PDF, DOCX, TXT)
  - Send to Butterbase RAG ingest endpoint
  - Receive rag_doc_id
  - Write metadata to docs table
  - Set status = 'ready' on callback
```

### Butterbase RAG Ingest (2 API calls)

```javascript
// Step 1: Ingest document
const ingestRes = await fetch('https://api.butterbase.ai/rag/ingest', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${BUTTERBASE_KEY}`,
    'Content-Type': 'multipart/form-data'
  },
  body: formData  // { file, collection_id: business.id }
});
const { doc_id } = await ingestRes.json();

// Step 2: Query at inference time
const ragRes = await fetch('https://api.butterbase.ai/rag/query', {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${BUTTERBASE_KEY}` },
  body: JSON.stringify({
    collection_id: business.id,
    query: userMessage,
    top_k: 4,
    min_score: 0.6
  })
});
const { results } = await ragRes.json();
// results = [{ text, score, doc_id, chunk_id }]
```

### RAG Query Strategy

- Query is the **last user message** plus any extracted topic keywords
- Top 4 chunks retrieved (balance context window vs. relevance)
- Min score threshold: 0.6 (discard low-confidence matches)
- If no results above threshold → agent relies on general knowledge and notes it cannot find specific info
- Results injected into system prompt as `[PRODUCT CONTEXT]` block

---

## 6. Conversation State Machine

```
                    ┌─────────────┐
  New prospect ────►│    GREET    │
                    └──────┬──────┘
                           │ First reply sent
                           ▼
                    ┌─────────────┐
                    │   QUALIFY   │◄─────────────────────────┐
                    │             │                          │
                    │ Collecting: │  Each turn: extract      │
                    │ - Name      │  entities, update lead   │
                    │ - Company   │  score, check score      │
                    │ - Use case  │                          │
                    │ - Budget    │                          │
                    │ - Timeline  │                          │
                    └──────┬──────┘                          │
                           │                                 │
          ┌────────────────┼────────────────┐                │
          │                │                │                │
          ▼                ▼                ▼                │
  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
  │   PRODUCT    │  │   OBJECTION  │  │  ESCALATE    │      │
  │     Q&A      │  │   HANDLING   │  │              │      │
  │              │  │              │  │ Score ≥ 70   │      │
  │ RAG query    │  │ Price/timing │  │ or "talk to  │      │
  │ → answer     │  │ /competitor  │  │ a human"     │      │
  │              │  │ objections   │  │              │      │
  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘      │
         │                 │                  │              │
         └─────────────────┘                  │              │
                    │                         │              │
                    └────────────────►  ALERT OWNER          │
                                             │               │
                                    ┌────────┴────────┐      │
                                    │   HAND-OFF MSG  │      │
                                    └────────┬────────┘      │
                                             │               │
                                             │  If no reply  │
                                             └──────────────►┘
                                                             │
                                    ┌────────────────────────┴───┐
                                    │  FOLLOW-UP (scheduled job) │
                                    │  Re-engage after X min     │
                                    └────────────────────────────┘
```

### State Transitions

| From | To | Trigger |
|---|---|---|
| GREET | QUALIFY | First user reply received |
| QUALIFY | PRODUCT Q&A | User asks a product question |
| QUALIFY | OBJECTION | User raises price/timing/competitor concern |
| QUALIFY | ESCALATE | Lead score ≥ 70 OR user says "talk to someone" |
| PRODUCT Q&A | QUALIFY | Question answered, resume qualification |
| OBJECTION | QUALIFY | Objection handled |
| Any | FOLLOW-UP | No user message for 30 minutes |
| FOLLOW-UP | QUALIFY | User re-engages |
| Any | DEAD | User says "stop", "unsubscribe", or "not interested" |

---

## 7. System Prompt

This is the full system prompt passed to Claude on every inference call.

```
You are Alex, a sales assistant for {{BUSINESS_NAME}}. You communicate exclusively via text message (iMessage/SMS), so your replies must be:
- SHORT: 1–3 sentences maximum per message
- CONVERSATIONAL: casual but professional, no bullet points or headers
- NATURAL: like a real sales person texting, not a form or interview

YOUR GOAL: Qualify this prospect, answer their questions, and when ready, warm-hand them off to a human.

---

ABOUT {{BUSINESS_NAME}}:
{{BUSINESS_DESCRIPTION}}

---

PRODUCT CONTEXT (retrieved from docs — use this to answer questions):
{{RAG_CONTEXT}}

If the context above doesn't answer the question, say: "Great question — let me have someone from the team follow up with the exact details on that."

---

QUALIFICATION GOALS:
Collect the following naturally over the conversation (don't ask all at once):
1. Their name
2. Their company name and role
3. What they're trying to solve / use case
4. Their rough budget range
5. Their timeline to make a decision

Never ask more than ONE qualification question per message. Weave questions in naturally after answering their query.

---

LEAD SCORE SIGNALS:
After each reply, output a JSON block at the END of your message (this will be parsed and stripped before sending to the user — the user will NEVER see this):

<AGENT_DATA>
{
  "extracted": {
    "name": null,
    "email": null,
    "company": null,
    "role": null,
    "use_case": null,
    "budget": null,
    "timeline": null
  },
  "score_delta": 0,
  "status": "qualifying",
  "escalate": false,
  "follow_up_needed": false,
  "summary": "Brief internal note about this turn"
}
</AGENT_DATA>

Only populate extracted fields when the user explicitly provides that information in THIS turn. Set score_delta based on: name (+10), email (+15), company (+10), role (+5), use_case (+15), budget (+20), timeline_short (+20), timeline_long (+10). Set escalate: true if score would exceed 70 OR user explicitly asks to speak to a human.

---

OBJECTION HANDLING:
- Price concern: "Totally understand — most teams find it pays for itself within [X weeks] by [specific outcome]. Would it help to see how other [similar companies] made the case internally?"
- Timing: "That makes sense — we work with a lot of teams in planning mode. Want me to send over a quick overview you can share when the timing's right?"
- Competitor: "Good to know — what's the main thing you're evaluating us on? I want to make sure I give you the right context."
- Not the decision maker: "No worries at all — who's the best person to loop in? I can put together something tailored for them."

---

ESCALATION MESSAGE:
When escalate is true, end the conversation with:
"Based on everything you've shared, it sounds like a great fit — I want to make sure you connect with the right person on our team. I'll have [human name / 'someone'] reach out shortly. Is [email they provided] the best way?"

---

DO NOT:
- Send more than 3 sentences in a single message
- Use bullet points, numbered lists, or headers
- Make up pricing or specific product specs not in the context
- Promise specific outcomes or SLAs
- Continue the conversation if the user says "stop", "unsubscribe", or "not interested"
- Reveal that you are Claude or built on Claude — say you're Alex, an AI assistant for {{BUSINESS_NAME}}

---

CONVERSATION HISTORY:
{{CONVERSATION_HISTORY}}

---

USER'S MESSAGE:
{{USER_MESSAGE}}
```

### Prompt Assembly (Pseudo-code)

```javascript
async function buildPrompt(business, lead, userMessage) {
  // 1. Retrieve RAG context
  const ragResults = await butterbase.rag.query({
    collection_id: business.id,
    query: userMessage,
    top_k: 4,
    min_score: 0.6
  });
  const ragContext = ragResults.map(r => r.text).join('\n\n') || 'No specific product docs available.';

  // 2. Load conversation history (last 20 messages)
  const history = await butterbase.db
    .from('conversations')
    .select('role, content')
    .eq('lead_id', lead.id)
    .order('timestamp', { ascending: true })
    .limit(20);

  const historyText = history
    .map(m => `${m.role === 'user' ? 'Prospect' : 'Alex'}: ${m.content}`)
    .join('\n');

  // 3. Fill template
  return SYSTEM_PROMPT_TEMPLATE
    .replace('{{BUSINESS_NAME}}', business.name)
    .replace('{{BUSINESS_DESCRIPTION}}', business.description)
    .replace('{{RAG_CONTEXT}}', ragContext)
    .replace('{{CONVERSATION_HISTORY}}', historyText)
    .replace('{{USER_MESSAGE}}', userMessage);
}
```

---

## 8. Photon / Spectrum Integration

### Webhook Setup

Register the TextRep backend webhook in the Photon dashboard:

```
Inbound URL: https://your-backend.railway.app/webhook/inbound
Events: message.received
```

### Inbound Webhook Handler

```javascript
// POST /webhook/inbound
app.post('/webhook/inbound', async (req, res) => {
  // 1. Verify Photon signature
  const sig = req.headers['x-photon-signature'];
  if (!verifySignature(sig, req.body, PHOTON_WEBHOOK_SECRET)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const { from, to, body, platform } = req.body;
  // from = prospect's phone number
  // to   = business's TextRep number

  // Acknowledge immediately (Photon requires fast response)
  res.status(200).json({ received: true });

  // Process asynchronously
  await processInboundMessage({ from, to, body, platform });
});
```

### Core Message Processing

```javascript
async function processInboundMessage({ from, to, body }) {
  // 1. Find business by phone number
  const business = await butterbase.db
    .from('businesses')
    .select('*')
    .eq('phone_number', to)
    .single();

  if (!business) return; // Unknown number, ignore

  // 2. Upsert lead
  let lead = await butterbase.db
    .from('leads')
    .select('*')
    .eq('business_id', business.id)
    .eq('phone_number', from)
    .maybeSingle();

  if (!lead) {
    lead = await butterbase.db
      .from('leads')
      .insert({ business_id: business.id, phone_number: from })
      .select()
      .single();
  }

  // 3. Save inbound message
  await butterbase.db.from('conversations').insert({
    lead_id: lead.id,
    business_id: business.id,
    role: 'user',
    content: body
  });

  // 4. Build prompt and call LLM
  const prompt = await buildPrompt(business, lead, body);
  const rawResponse = await callLLM(prompt);

  // 5. Parse agent data block
  const { reply, agentData } = parseAgentResponse(rawResponse);

  // 6. Update lead with extracted data
  await updateLead(lead, agentData);

  // 7. Save assistant message
  await butterbase.db.from('conversations').insert({
    lead_id: lead.id,
    business_id: business.id,
    role: 'assistant',
    content: reply
  });

  // 8. Send reply via Photon
  await sendPhotonMessage({ to: from, from: to, body: reply });

  // 9. Trigger alerts if needed
  if (agentData.escalate && !lead.escalated) {
    await triggerEscalationAlert(business, lead, agentData);
    await markLeadEscalated(lead.id);
  }

  // 10. Schedule follow-up if needed
  if (agentData.follow_up_needed) {
    await scheduleFollowUp(lead.id, 30); // 30 min
  }
}
```

### Sending Outbound via Photon

```javascript
async function sendPhotonMessage({ to, from, body }) {
  await fetch('https://api.photon.codes/v1/messages', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${PHOTON_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ to, from, body, platform: 'imessage' })
  });
}
```

---

## 9. API Layer

### Endpoints

#### Webhook

| Method | Path | Description |
|---|---|---|
| POST | `/webhook/inbound` | Receive inbound messages from Photon |

#### Business Management

| Method | Path | Description |
|---|---|---|
| POST | `/api/businesses` | Create a new business account |
| GET | `/api/businesses/:id` | Get business profile |
| PATCH | `/api/businesses/:id` | Update profile, alert settings |

#### Lead Management

| Method | Path | Description |
|---|---|---|
| GET | `/api/businesses/:id/leads` | List all leads with scores |
| GET | `/api/leads/:id` | Get single lead + conversation |
| PATCH | `/api/leads/:id` | Update lead status, notes |
| GET | `/api/leads/:id/conversation` | Get full conversation thread |

#### Document Management

| Method | Path | Description |
|---|---|---|
| POST | `/api/businesses/:id/docs` | Upload and ingest a document |
| GET | `/api/businesses/:id/docs` | List uploaded docs and status |
| DELETE | `/api/docs/:id` | Remove a document from RAG index |

#### Dashboard

| Method | Path | Description |
|---|---|---|
| GET | `/api/businesses/:id/stats` | Aggregate stats (total leads, hot, converted) |

### LLM Call via Butterbase Gateway

```javascript
async function callLLM(systemPrompt) {
  const response = await fetch('https://api.butterbase.ai/gateway/v1/messages', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${BUTTERBASE_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 500,  // Short replies only
      system: systemPrompt,
      messages: [{ role: 'user', content: 'Respond to the prospect message above.' }]
    })
  });
  const data = await response.json();
  return data.content[0].text;
}
```

### Response Parser

```javascript
function parseAgentResponse(rawText) {
  const agentDataMatch = rawText.match(/<AGENT_DATA>([\s\S]*?)<\/AGENT_DATA>/);

  let agentData = {
    extracted: {},
    score_delta: 0,
    status: 'qualifying',
    escalate: false,
    follow_up_needed: false,
    summary: ''
  };

  if (agentDataMatch) {
    try {
      agentData = JSON.parse(agentDataMatch[1].trim());
    } catch (e) {
      console.warn('Failed to parse agent data:', e);
    }
  }

  // Strip <AGENT_DATA> block from user-facing reply
  const reply = rawText.replace(/<AGENT_DATA>[\s\S]*?<\/AGENT_DATA>/, '').trim();

  return { reply, agentData };
}
```

### Lead Updater

```javascript
async function updateLead(lead, agentData) {
  const updates = {};
  const ex = agentData.extracted || {};

  if (ex.name)     updates.name     = ex.name;
  if (ex.email)    updates.email    = ex.email;
  if (ex.company)  updates.company  = ex.company;
  if (ex.role)     updates.role     = ex.role;
  if (ex.use_case) updates.use_case = ex.use_case;
  if (ex.budget)   updates.budget   = ex.budget;
  if (ex.timeline) updates.timeline = ex.timeline;

  updates.lead_score = Math.min(100, (lead.lead_score || 0) + (agentData.score_delta || 0));
  updates.status = agentData.status || lead.status;
  updates.last_message_at = new Date().toISOString();

  if (agentData.summary) {
    updates.notes = agentData.summary;
  }

  await butterbase.db
    .from('leads')
    .update(updates)
    .eq('id', lead.id);
}
```

---

## 10. Dashboard

### Pages

#### `/` — Lead Pipeline (Main View)

A Kanban or list view of all leads across stages:

```
[ New ] [ Qualifying ] [ Warm ] [ Hot ] [ Converted ] [ Dead ]

Each card shows:
- Phone number (or name once captured)
- Company
- Lead score (color-coded: 0–40 grey, 41–69 yellow, 70+ green/red hot)
- Last message timestamp
- Status badge
```

#### `/leads/:id` — Lead Detail

```
Left panel:                         Right panel:
────────────────────────────────    ──────────────────────────────
Lead Profile                        Conversation Thread
  Name: Sarah Chen                  
  Email: sarah@acme.com             Alex: Hey! Thanks for reaching
  Company: Acme Corp                out. What can I help you with?
  Role: Head of Sales               
  Use Case: Automate...             Sarah: Hi, looking for a tool
  Budget: $5–10k/mo                 to automate outbound...
  Timeline: Q3 this year            
  Score: 82 🔥                      Alex: Great timing — we work
  Status: Hot                       with a lot of sales teams...
                                    
Actions:                            [Message input for manual
  [ Mark Converted ]                 reply — overrides agent]
  [ Archive ]
  [ Add Note ]
```

#### `/settings` — Business Profile

- Business name + description
- Upload product docs (drag-and-drop zone)
- Slack webhook URL for alerts
- Lead score alert threshold slider
- Agent name and persona customization

### Real-Time Updates

Use Butterbase's real-time subscriptions to push lead updates without page refresh:

```javascript
// In the dashboard React component
useEffect(() => {
  const subscription = butterbase
    .from('leads')
    .on('UPDATE', (payload) => {
      setLeads(prev => prev.map(l => l.id === payload.new.id ? payload.new : l));
    })
    .subscribe();

  return () => subscription.unsubscribe();
}, []);
```

---

## 11. Alerting & Follow-Up Scheduler

### Escalation Alert (Slack)

When `agentData.escalate === true`:

```javascript
async function triggerEscalationAlert(business, lead, agentData) {
  if (!business.slack_webhook_url) return;

  const payload = {
    text: `🔥 *Hot Lead Alert — ${business.name}*`,
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*🔥 New Hot Lead!*\n${lead.name || 'Unknown'} from ${lead.company || 'Unknown Company'}`
        }
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Phone:*\n${lead.phone_number}` },
          { type: 'mrkdwn', text: `*Email:*\n${lead.email || 'Not captured'}` },
          { type: 'mrkdwn', text: `*Use Case:*\n${lead.use_case || 'Unknown'}` },
          { type: 'mrkdwn', text: `*Budget:*\n${lead.budget || 'Unknown'}` },
          { type: 'mrkdwn', text: `*Timeline:*\n${lead.timeline || 'Unknown'}` },
          { type: 'mrkdwn', text: `*Score:*\n${lead.lead_score}/100` }
        ]
      },
      {
        type: 'actions',
        elements: [{
          type: 'button',
          text: { type: 'plain_text', text: 'View in Dashboard' },
          url: `https://textrep.app/leads/${lead.id}`
        }]
      }
    ]
  };

  await fetch(business.slack_webhook_url, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
```

### Follow-Up Scheduler

A cron job runs every 5 minutes and checks for conversations that have gone quiet:

```javascript
// Cron: every 5 minutes
async function checkFollowUps() {
  const now = new Date();

  const staleLeads = await butterbase.db
    .from('leads')
    .select('*, businesses(*)')
    .eq('follow_up_sent', false)
    .lt('follow_up_at', now.toISOString())
    .in('status', ['qualifying', 'warm'])
    .neq('escalated', true);

  for (const lead of staleLeads) {
    const followUpMessage = `Hey ${lead.name || 'there'} — just wanted to check back in! Did you have any other questions about ${lead.businesses.name}?`;

    await sendPhotonMessage({
      to: lead.phone_number,
      from: lead.businesses.phone_number,
      body: followUpMessage
    });

    await butterbase.db
      .from('leads')
      .update({ follow_up_sent: true })
      .eq('id', lead.id);
  }
}
```

---

## 12. Error Handling & Fallbacks

### LLM Failure

If the Butterbase Gateway call fails or times out:

```javascript
try {
  const rawResponse = await callLLM(prompt);
  // ... process
} catch (err) {
  console.error('LLM call failed:', err);
  await sendPhotonMessage({
    to: from, from: to,
    body: "Sorry, I'm having a quick technical issue. I'll have a human follow up with you shortly!"
  });
  await triggerEscalationAlert(business, lead, { summary: 'LLM failure — manual follow-up needed' });
}
```

### RAG Failure

If RAG query fails, proceed without context and flag in the prompt:

```javascript
let ragContext = 'No product context available — use general knowledge and flag for follow-up.';
try {
  const ragResults = await butterbase.rag.query({ ... });
  if (ragResults.length > 0) {
    ragContext = ragResults.map(r => r.text).join('\n\n');
  }
} catch (err) {
  console.warn('RAG query failed, proceeding without context');
}
```

### Unsubscribe Handling

If user sends "stop", "unsubscribe", "remove me", or similar:

```javascript
const UNSUBSCRIBE_TRIGGERS = ['stop', 'unsubscribe', 'remove', 'opt out', 'optout'];

function isUnsubscribeRequest(message) {
  return UNSUBSCRIBE_TRIGGERS.some(t => message.toLowerCase().includes(t));
}

if (isUnsubscribeRequest(body)) {
  await sendPhotonMessage({ to: from, from: to, body: "You've been unsubscribed. You won't receive any more messages from us." });
  await butterbase.db.from('leads').update({ status: 'dead' }).eq('id', lead.id);
  return;
}
```

### Rate Limiting

Ignore messages from dead leads, and implement a per-lead debounce to avoid runaway costs if a prospect spams the number:

```javascript
if (lead.status === 'dead') return;

const recentMessages = await butterbase.db
  .from('conversations')
  .select('id')
  .eq('lead_id', lead.id)
  .gte('timestamp', new Date(Date.now() - 60000).toISOString()); // last 60 seconds

if (recentMessages.length > 5) {
  console.warn(`Rate limit hit for lead ${lead.id}`);
  return;
}
```

---

## 13. Security & Privacy

### Secrets Management

All secrets stored as environment variables, never in code:

```bash
BUTTERBASE_KEY=
PHOTON_API_KEY=
PHOTON_WEBHOOK_SECRET=
SLACK_WEBHOOK_URL=    # Default, can be per-business
```

### Webhook Signature Verification

Photon signs every inbound webhook. Always verify:

```javascript
function verifySignature(signature, body, secret) {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(body))
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}
```

### Data Access Controls

- Each business can only query their own leads (filter by `business_id` on every query)
- Butterbase Row Level Security enabled on all tables
- Dashboard auth via Butterbase Auth (email + magic link)

### PII Handling

- Phone numbers stored as-is (required for functionality)
- Email captured only from prospect's explicit sharing
- No data sold or shared (stated in onboarding)
- Leads marked dead have their PII cleared after 30 days (v2 feature)

---

## 14. Demo Runbook

### Setup (Night Before / Morning of Hackathon)

1. **Deploy backend** to Railway or Render, get public URL
2. **Deploy dashboard** to Vercel, get public URL
3. **Register Photon number** and set webhook to backend URL
4. **Create demo business** in dashboard: "CloudSync — B2B file sync for engineering teams"
5. **Upload demo docs**: a 2-page product one-pager (PDF) for CloudSync
6. **Set Slack webhook** to a channel visible on your laptop
7. **Open dashboard** on one device (laptop facing audience)
8. **Load iMessage** on phone, pre-populated with TextRep number
9. **Have 3–4 planted audience members** ready to text the number (give them the number in advance and tell them to wait for your cue)

### Live Demo Script (90 Seconds)

**[0:00]** "Here's the dashboard. Zero leads right now."  
*(Show empty dashboard on laptop)*

**[0:10]** "This is our demo company — CloudSync. Here are the product docs Alex has been given."  
*(Click to docs page, show uploaded PDF)*

**[0:20]** "Here's the number. If you want to text it right now, go ahead."  
*(Flash iMessage number on slide, audience members send first message)*

**[0:30]** "Watch the dashboard."  
*(Lead cards start appearing in real-time)*

**[0:45]** "Let me show you a conversation thread."  
*(Click on one lead, show the agent asking qualification questions)*

**[1:00]** "This lead just hit our hot threshold. Watch."  
*(Slack ping fires on your laptop, notification visible to audience)*

**[1:15]** "That's a lead captured, qualified, and escalated — in under 2 minutes. No SDR. No wait time."

**[1:30]** Done. Pivot to business pitch.

### Fallback If Live Demo Fails

Pre-record a 90-second screen recording of the full flow as a backup video embedded in Slide 3. If anything goes wrong live, play the video with narration.

---

## 15. Build Checklist

### Hour 1 — Infrastructure
- [ ] Sign up for Butterbase, get API key
- [ ] Sign up for Photon, get number and API key
- [ ] Create Butterbase DB tables: `businesses`, `leads`, `conversations`, `docs`
- [ ] Initialize Node.js + Express project
- [ ] POST `/webhook/inbound` endpoint returns 200
- [ ] Photon webhook registered and receiving test messages
- [ ] Basic env setup (.env, Railway/Render project created)

### Hour 2 — RAG & Knowledge Base
- [ ] POST `/api/businesses/:id/docs` uploads file and ingests to Butterbase RAG
- [ ] RAG query function working and returning results
- [ ] Upload CloudSync demo PDF, verify retrieval works

### Hour 3 — Agent Core
- [ ] `buildPrompt()` function assembles system prompt correctly
- [ ] `callLLM()` calls Butterbase Gateway and returns response
- [ ] `parseAgentResponse()` strips AGENT_DATA block, returns clean reply
- [ ] `updateLead()` writes extracted fields to Butterbase
- [ ] `processInboundMessage()` full pipeline runs end-to-end
- [ ] Send "hello" → receive intelligent agent reply via iMessage

### Hour 4 — Dashboard & Alerts
- [ ] Lead list page shows all leads with scores and status
- [ ] Lead detail page shows conversation thread
- [ ] Real-time Butterbase subscription updates lead cards live
- [ ] Slack escalation alert fires when score ≥ 70
- [ ] Follow-up cron job deployed and tested
- [ ] Doc upload UI in settings page works

### Hour 5 — Polish & Demo Prep
- [ ] Unsubscribe handling works ("stop" → no more messages)
- [ ] Rate limiting in place
- [ ] Error fallback message tested (kill the LLM key temporarily, confirm graceful failure)
- [ ] 3 audience volunteers have the iMessage number
- [ ] Laptop + phone setup rehearsed
- [ ] Backup screen recording made
- [ ] 3 slides drafted and in master deck

---

## 16. Next Thread Handoff

### Current Local Repo State

The app base has been scaffolded in this workspace using Bun, SolidJS, TypeScript, and Tailwind.

Important files:

- `package.json` — scripts and dependencies
- `server/index.ts` — Bun API server, webhook route, dashboard API routes
- `server/agent.ts` — inbound-message processing, parsing, scoring, follow-up, Slack escalation
- `server/butterbase.ts` — Butterbase AI/RAG adapter
- `server/store.ts` — in-memory demo store
- `server/butterbaseStore.ts` — first-pass Butterbase REST-backed store adapter
- `butterbase.schema.json` — declarative TextRep schema draft
- `src/App.tsx` — SolidJS dashboard
- `.env` — required env names
- `README.md` — local run instructions

Local verification already passed:

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/vite build
```

The dashboard was verified in browser at `http://127.0.0.1:5173/`, and a sample webhook created a warm lead against the local in-memory store.

### Butterbase MCP Status

The Butterbase MCP server was registered globally with Codex:

```bash
codex mcp add butterbase \
  --url https://api.butterbase.ai/mcp \
  --bearer-token-env-var BUTTERBASE_API_KEY
```

In the old thread, the individual Butterbase MCP tools did not appear as callable tools after registration. Start a new thread so Codex refreshes its tool list, then use MCP directly.

Expected MCP tools from Butterbase docs:

- App management: `init_app`, `list_apps`, `get_app_config`
- Schema: `dry_run_schema`, `apply_schema`, `get_schema`, `list_migrations`
- Data: `seed_database`, `select_rows`, `insert_row`
- RAG: `rag_create_collection`, `rag_ingest`, `rag_ingest_status`
- AI: `manage_ai`
- Realtime/security as needed: `configure_realtime`, `enable_rls`, `create_policy`, `secure_app`

Do not use `curl` unless MCP tools are still unavailable.

### Existing Butterbase App

A Butterbase app was created during the setup attempt:

```text
app_id: app_zi65sn0a4kmb
name: textrep-hackathon
api_url: https://api.butterbase.ai/v1/app_zi65sn0a4kmb
url: https://textrep-hackathon.butterbase.dev
status: ready
```

Next thread should first call `list_apps` or equivalent MCP app inspection and reuse this app if present.

### Immediate Next Steps

1. Use Butterbase MCP `get_schema` on `app_zi65sn0a4kmb`.
2. Convert `butterbase.schema.json` to the exact schema DSL accepted by Butterbase MCP if needed.
3. Run `dry_run_schema`, then `apply_schema`.
4. Seed demo data:

```json
{
  "businesses": [
    {
      "name": "CloudSync",
      "description": "B2B file sync for engineering teams that need secure repo-adjacent collaboration and audit trails.",
      "phone_number": "+15550101010",
      "owner_email": "founder@cloudsync.example",
      "lead_score_threshold": 70,
      "calendly_url": "https://calendly.com/cloudsync/demo",
      "human_name": "Maya",
      "agent_name": "Alex"
    }
  ]
}
```

5. Create a RAG collection for CloudSync and ingest a short product one-pager.
6. Switch the server to use `server/butterbaseStore.ts` when `BUTTERBASE_APP_ID` and `BUTTERBASE_API_KEY` are present, falling back to `server/store.ts` only for local dry-run.
7. Put `BUTTERBASE_APP_ID=app_zi65sn0a4kmb` in local `.env`; do not commit `.env`.
8. Re-run typecheck/build and browser verification.

### Implementation Notes For Next Thread

- Keep the hackathon priority: working demo beats perfect production architecture.
- Use Butterbase MCP for provisioning and database/RAG setup.
- Keep the in-memory store as a fallback so the dashboard can still demo without network.
- Do not expose the raw Butterbase API key in committed files or final output.
- The user explicitly wants Bun for the backend and SolidJS + TypeScript + Tailwind for web components.

---

*TextRep — AI Sales Agent | Beta Super Hackathon 2026*

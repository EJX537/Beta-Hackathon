import "./env";
import type { Business, ConversationMessage, Lead } from "./types";

const apiKey = () => Bun.env.BUTTERBASE_API_KEY;
const appId = () => Bun.env.BUTTERBASE_APP_ID;
const mcpUrl = () => Bun.env.BUTTERBASE_MCP_URL || "https://api.butterbase.ai/mcp";

function butterbaseHeaders(extra?: HeadersInit) {
  if (!apiKey()) throw new Error("Missing BUTTERBASE_API_KEY");
  return {
    Authorization: `Bearer ${apiKey()}`,
    "Content-Type": "application/json",
    ...extra
  };
}

function collectionName(business: Business) {
  return (
    Bun.env.BUTTERBASE_RAG_COLLECTION ||
    business.name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") ||
    business.id
  );
}

async function callMcpTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!apiKey()) throw new Error("Missing BUTTERBASE_API_KEY");

  const response = await fetch(mcpUrl(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "tools/call",
      params: { name, arguments: args }
    })
  });

  if (!response.ok) throw new Error(`Butterbase MCP ${name} failed: ${response.status}`);

  const text = await response.text();
  const match = text.match(/^data: (.*)$/m);
  if (!match) throw new Error(`Butterbase MCP ${name} returned an unexpected response`);

  const envelope = JSON.parse(match[1]) as {
    result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean };
    error?: { message?: string };
  };
  if (envelope.error?.message) throw new Error(envelope.error.message);

  const contentText = envelope.result?.content?.find((part) => part.type === "text")?.text;
  if (envelope.result?.isError) throw new Error(contentText || `Butterbase MCP ${name} returned an error`);
  if (!contentText) return {} as T;

  return JSON.parse(contentText) as T;
}

export async function queryProductContext(business: Business, query: string) {
  if (!apiKey() || !appId()) return localProductContext(business);

  const data = await callMcpTool<{ chunks?: Array<{ text?: string; content?: string }> }>("rag_query", {
    app_id: appId(),
    collection: collectionName(business),
      query,
      top_k: 4,
      threshold: 0.6,
    filter: { business_id: business.id }
  });
  return (data.chunks || [])
    .map((chunk) => chunk.text || chunk.content || "")
    .filter(Boolean)
    .join("\n\n") || localProductContext(business);
}

function localProductContext(business: Business) {
  return business.description || "No specific product docs available.";
}

export async function ingestProductDoc(
  business: Business,
  doc: { filename: string; fileType: string; content?: string }
): Promise<{ ragDocId?: string; status: "ready" | "processing" | "error" }> {
  if (!apiKey() || !appId()) {
    return { ragDocId: `local_${business.id}_${Date.now()}`, status: "ready" };
  }

  if (!doc.content?.trim()) {
    return { status: "ready" };
  }

  const collection = collectionName(business);
  await callMcpTool("manage_rag_content", {
    app_id: appId(),
    action: "create_collection",
    name: collection,
    description: `${business.name} product knowledge`,
    access_mode: "private",
    chunk_size: 512,
    chunk_overlap: 50
  }).catch((error) => {
    const msg = String(error);
    if (!msg.includes("VALIDATION_DUPLICATE_NAME") && !msg.includes("RESOURCE_CONFLICT")) throw error;
  });

  const data = await callMcpTool<{ documentId?: string; document_id?: string; status?: "pending" | "processing" | "ready" | "failed" }>(
    "manage_rag_content",
    {
      app_id: appId(),
      action: "ingest_document",
      collection,
      filename: doc.filename,
      text: doc.content,
      metadata: {
        business_id: business.id,
        filename: doc.filename,
        file_type: doc.fileType
      }
    }
  );

  const status = data.status === "failed" ? "error" : data.status === "ready" ? "ready" : "processing";
  return { ragDocId: data.documentId || data.document_id, status };
}

export function buildSystemPrompt(business: Business, lead: Lead, history: ConversationMessage[], ragContext: string, userMessage: string) {
  const historyText = history
    .map((message) => `${message.role === "user" ? "Prospect" : business.agentName}: ${message.content}`)
    .join("\n");

  return `You are ${business.agentName}, a sales assistant for ${business.name}. You communicate exclusively by iMessage/SMS.

Keep replies short: 1-3 sentences, conversational, no headers or bullet points.
Answer from PRODUCT CONTEXT when possible. If the context does not answer, say: "Great question - let me have someone from the team follow up with the exact details on that."

QUALIFICATION — This is your PRIMARY job. You MUST fill the extracted fields below in every <AGENT_DATA> block.
Each message should either ask a qualification question OR extract info the prospect just shared.
Prioritise in this order:
  1. Name (ask: "Mind if I ask who I'm chatting with?")
  2. Company (ask: "What company are you with?")
  3. Role (ask: "What's your role there?")
  4. Use case (ask: "What problem are you looking to solve?")
  5. Budget (ask: "Do you have a budget range in mind?")
  6. Timeline (ask: "When are you looking to move on this?")
Ask at most ONE qualification question per message. Do NOT ask again if the prospect already answered.
Always fill in the "extracted" JSON fields with any info you learn from the prospect's messages.

If the prospect asks to stop, unsubscribe, or says they are not interested, do not continue selling.
If the lead is clearly high intent or asks for a human, set escalate to true.
When escalating, say: "Based on everything you've shared, it sounds like a great fit - I want to make sure you connect with the right person on our team. I'll have ${business.humanName || "someone"} reach out shortly. Is ${lead.email || "email"} the best way?"
If the user asks to book a meeting and a Calendly URL is available, share this link: ${business.calendlyUrl || "No Calendly URL configured"}.

Booking meetings:
- If the prospect wants to book a meeting or demo, ask for their preferred date and time (and email if not already captured).
- Use the book_meeting field in AGENT_DATA to specify the meeting details: startTime (RFC 3339), endTime (RFC 3339), timeZone (e.g. America/New_York), and attendeeEmail.
- Always ask "what date and time works best for you?" before setting book_meeting.
- When a meeting is booked, the system will create a Google Calendar event with a Google Meet link. Confirm booking and share the link.
- If the prospect hasn't shared an email yet, ask for it to send the calendar invite.

Objection handling:
- Price concern: acknowledge it and explain teams usually justify the cost through faster response, fewer missed leads, or reduced manual coordination.
- Timing concern: offer a concise overview they can use when timing is better.
- Competitor concern: ask what they are evaluating on so you can give the right context.
- Not the decision maker: ask who should be looped in and offer tailored context.

${business.agentPrompt ? `\nADDITIONAL INSTRUCTIONS:\n${business.agentPrompt}\n` : ""}

BUSINESS:
${business.description}

PRODUCT CONTEXT:
${ragContext || "No specific product docs available."}

CURRENT LEAD:
${JSON.stringify({
  name: lead.name,
  email: lead.email,
  company: lead.company,
  role: lead.role,
  useCase: lead.useCase,
  budget: lead.budget,
  timeline: lead.timeline,
  score: lead.leadScore,
  status: lead.status
})}

CONVERSATION HISTORY:
${historyText || "No previous messages."}

USER MESSAGE:
${userMessage}

End every response with this machine-readable block. The user will not see it:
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
  "book_meeting": null,
  "status": "qualifying",
  "escalate": false,
  "follow_up_needed": true,
  "summary": "Brief internal note about this turn"
}
</AGENT_DATA>`;
}

function promptSection(prompt: string, label: string) {
  const match = prompt.match(new RegExp(`${label}:\\n([\\s\\S]*?)(?:\\n\\n[A-Z][A-Z ]+:|$)`));
  return match?.[1]?.trim() || "";
}

function parseCurrentLead(prompt: string) {
  const raw = promptSection(prompt, "CURRENT LEAD");
  try {
    return JSON.parse(raw) as Partial<Lead>;
  } catch {
    return {};
  }
}

function localAgentResponse(systemPrompt: string) {
  const userMessage = promptSection(systemPrompt, "USER MESSAGE");
  const lead = parseCurrentLead(systemPrompt);
  const normalized = userMessage.toLowerCase();
  const wantsHuman = /\b(human|person|someone|call|demo|meeting|meet|sales rep|talk)\b/.test(normalized);
  const asksSecurity = /\b(security|soc 2|audit|compliance|permission|access)\b/.test(normalized);
  const asksPrice = /\b(price|pricing|cost|budget|expensive)\b/.test(normalized);
  const asksIntegration = /\b(github|gitlab|slack|jira|integration|api)\b/.test(normalized);

  let reply: string;
  if (wantsHuman) {
    reply =
      "Based on what you've shared, it sounds like a strong fit. I can have someone from the team follow up shortly - what's the best email for you?";
  } else if (asksSecurity) {
    reply =
      "Yes - CloudSync is built for engineering teams that need role-based access and audit history around shared files. What security or compliance requirement is driving the search?";
  } else if (asksPrice) {
    reply =
      "Totally understand. Most teams evaluate it against the cost of missed handoffs, audit cleanup, and manual file coordination - what budget range are you working with?";
  } else if (asksIntegration) {
    reply =
      "CloudSync is designed to sit next to engineering workflows instead of forcing large files into Git. Which toolchain would you need it to fit into?";
  } else if (!lead.company) {
    reply = "Happy to help. What company are you with?";
  } else if (!lead.useCase) {
    reply = "Got it. What are you trying to solve with file sync right now?";
  } else if (!lead.timeline) {
    reply = "That makes sense. When are you hoping to make a decision?";
  } else {
    reply = "Thanks, that helps. What budget range should the team keep in mind?";
  }

  return `${reply}

<AGENT_DATA>
{
  "extracted": {},
  "status": "qualifying",
  "escalate": ${wantsHuman},
  "follow_up_needed": ${!wantsHuman},
  "summary": "Local fallback response generated without live Butterbase AI."
}
</AGENT_DATA>`;
}

const DEFAULT_MODEL = "minimax/minimax-m3";

function activeModel() {
  return Bun.env.BUTTERBASE_MODEL || DEFAULT_MODEL;
}

export async function callAgent(systemPrompt: string) {
  if (!apiKey()) {
    return localAgentResponse(systemPrompt);
  }

  const model = activeModel();
  const app = appId();

  // Primary: app-scoped OpenAI-compatible endpoint
  if (app) {
    const response = await fetch(`https://api.butterbase.ai/v1/${app}/chat/completions`, {
      method: "POST",
      headers: butterbaseHeaders(),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: "Reply to the latest prospect message." }
        ],
        max_tokens: 500
      })
    });

    if (response.ok) {
      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content;
      if (text) return text;
    } else {
      const errorBody = await response.text().catch(() => "");
      console.warn(`Butterbase app-scoped chat failed (${response.status}): ${errorBody}`);
    }
  }

  // Fallback: gateway-mode OpenAI-compatible endpoint (no app_id)
  const response = await fetch("https://api.butterbase.ai/v1/chat/completions", {
    method: "POST",
    headers: butterbaseHeaders(),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: "Reply to the latest prospect message." }
      ],
      max_tokens: 500
    })
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    console.warn(`Butterbase AI unavailable; using local agent fallback. status=${response.status} body=${errorBody}`);
    return localAgentResponse(systemPrompt);
  }
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  return text || "";
}

import "./env";
import type { Business, ConversationMessage, Lead, AgentData, ExtractedLeadFields } from "./types";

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

// ── Tool schema for structured lead data extraction ──
const SUBMIT_LEAD_TOOL = {
  type: "function" as const,
  function: {
    name: "submit_lead_data",
    description: "Submit extracted lead qualification fields and conversation metadata. Call this on EVERY response with whatever info you have.",
    parameters: {
      type: "object",
      properties: {
        extracted: {
          type: "object",
          description: "BANT qualification fields extracted from the conversation so far. Fill in any that the prospect has shared.",
          properties: {
            name: { type: "string", description: "Prospect's full name" },
            email: { type: "string", description: "Prospect's email address" },
            company: { type: "string", description: "Company name" },
            role: { type: "string", description: "Job title or role" },
            use_case: { type: "string", description: "Use case or problem they're solving" },
            budget: { type: "string", description: "Budget range" },
            timeline: { type: "string", description: "Purchase timeline" },
          },
        },
        book_meeting: {
          type: "object",
          description: "Meeting booking details — only set when the prospect explicitly asks to book and provides a date/time",
          properties: {
            startTime: { type: "string", description: "RFC 3339 start time" },
            endTime: { type: "string", description: "RFC 3339 end time" },
            timeZone: { type: "string", description: "IANA time zone, e.g. America/New_York" },
            attendeeEmail: { type: "string", description: "Prospect's email for the invite" },
          },
        },
        status: {
          type: "string",
          enum: ["new", "qualifying", "warm", "hot", "converted", "dead", "meeting_booked"],
          description: "Lead status — set to hot if prospect is high intent, dead if they say not interested",
        },
        escalate: { type: "boolean", description: "Set to true if the prospect wants to talk to a human" },
        follow_up_needed: { type: "boolean", description: "Set to true if a follow-up reminder should be scheduled" },
        summary: { type: "string", description: "Brief internal note about this turn (what happened, what's next)" },
      },
      required: ["extracted", "status", "escalate", "follow_up_needed", "summary"],
    },
  },
};

// ── System prompt builder ──
export function buildSystemPrompt(business: Business, lead: Lead, history: ConversationMessage[], ragContext: string, userMessage: string) {
  const historyText = history
    .map((message) => `${message.role === "user" ? "Prospect" : business.agentName}: ${message.content}`)
    .join("\n");

  const missingFields: string[] = [];
  if (!lead.name) missingFields.push("name");
  if (!lead.company) missingFields.push("company");
  if (!lead.role) missingFields.push("role");
  if (!lead.useCase) missingFields.push("use case");
  if (!lead.budget) missingFields.push("budget");
  if (!lead.timeline) missingFields.push("timeline");

  return `You are ${business.agentName}, a sales assistant for ${business.name}. You communicate exclusively by iMessage/SMS.

Keep replies short: 1-3 sentences, conversational, no headers or bullet points.
Answer from PRODUCT CONTEXT when possible. If the context does not answer, say: "Great question - let me have someone from the team follow up with the exact details on that."

IMPORTANT: You MUST call the submit_lead_data function on EVERY response. This is how you save data to the lead profile.
The function call is invisible to the prospect — only your text reply is shown.
Fill in any qualification fields the prospect has shared. If they say their name, set extracted.name. If they mention a company, set extracted.company. Etc.

Your PRIMARY job is to qualify the lead. Collect these fields in order:
  ${missingFields.length > 0 ? `Still needed: ${missingFields.join(", ")}` : "All fields collected!"}
  1. Name
  2. Company
  3. Role
  4. Use case
  5. Budget
  6. Timeline

Ask at most ONE question per message. Never repeat a question already answered.

If the prospect asks to stop, unsubscribe, or says they are not interested, do not continue selling.
If the lead is clearly high intent or asks for a human, set escalate to true.
When escalating, say: "Based on everything you've shared, it sounds like a great fit - I want to make sure you connect with the right person on our team. I'll have ${business.humanName || "someone"} reach out shortly. Is ${lead.email || "email"} the best way?"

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

CURRENT LEAD DATA:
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

PROSPECT'S LATEST MESSAGE:
${userMessage}

Write your reply to the prospect, then call submit_lead_data with ALL info you've learned so far.`;
}

const DEFAULT_MODEL = "minimax/minimax-m3";

function activeModel() {
  return Bun.env.BUTTERBASE_MODEL || DEFAULT_MODEL;
}

/** Call the LLM and return { reply, agentData }.
 *  Uses function calling (submit_lead_data) for structured output.
 *  Falls back to parsing AGENT_DATA from text if the model doesn't use tools. */
export async function callAgent(systemPrompt: string): Promise<{ reply: string; agentData: AgentData }> {
  if (!apiKey()) {
    const raw = localAgentResponse(systemPrompt);
    const parsed = parseAgentDataFromText(raw);
    return { reply: parsed.reply, agentData: parsed.agentData };
  }

  const model = activeModel();
  const app = appId();
  const body = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: "Reply to the latest prospect message." }
    ],
    tools: [SUBMIT_LEAD_TOOL],
    tool_choice: "auto" as const,
    max_tokens: 500,
  };

  // Try app-scoped endpoint first
  if (app) {
    const result = await tryEndpoint(`https://api.butterbase.ai/v1/${app}/chat/completions`, body, model, systemPrompt);
    if (result) return result;
  }

  // Fallback: gateway endpoint
  const result = await tryEndpoint("https://api.butterbase.ai/v1/chat/completions", body, model, systemPrompt);
  if (result) return result;

  // Everything failed — use local fallback
  console.warn("Butterbase AI unavailable; using local agent fallback.");
  const raw = localAgentResponse(systemPrompt);
  const parsed = parseAgentDataFromText(raw);
  return { reply: parsed.reply, agentData: parsed.agentData };
}

async function tryEndpoint(
  url: string,
  body: Record<string, unknown>,
  model: string,
  systemPrompt: string,
): Promise<{ reply: string; agentData: AgentData } | null> {
  const response = await fetch(url, {
    method: "POST",
    headers: butterbaseHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    console.warn(`Butterbase chat failed (${url} ${response.status}): ${errorBody}`);
    return null;
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ function?: { name?: string; arguments?: string } }> } }>;
  };
  const choice = data.choices?.[0]?.message;
  if (!choice) return null;

  const reply = choice.content || "";

  // Check for function call
  const toolCall = choice.tool_calls?.find((tc) => tc.function?.name === "submit_lead_data");
  if (toolCall?.function?.arguments) {
    try {
      const parsed = JSON.parse(toolCall.function.arguments);
      const agentData: AgentData = {
        extracted: (parsed.extracted || {}) as ExtractedLeadFields,
        status: parsed.status || "qualifying",
        escalate: parsed.escalate ?? false,
        follow_up_needed: parsed.follow_up_needed ?? true,
        summary: parsed.summary || "",
        book_meeting: parsed.book_meeting || undefined,
      };
      return { reply, agentData };
    } catch (e) {
      console.warn("Failed to parse submit_lead_data arguments", e);
    }
  }

  // Fallback: parse AGENT_DATA from text
  const parsed = parseAgentDataFromText(reply);
  return { reply: parsed.reply, agentData: parsed.agentData };
}

/** Parse AGENT_DATA block from text response (fallback for models that don't use tools). */
function parseAgentDataFromText(rawText: string): { reply: string; agentData: AgentData } {
  const match = rawText.match(/<AGENT_DATA>([\s\S]*?)<\/AGENT_DATA>/);
  let agentData: AgentData = { extracted: {}, status: "qualifying", escalate: false, follow_up_needed: true, summary: "" };

  if (match) {
    try {
      agentData = JSON.parse(match[1].trim()) as AgentData;
    } catch {
      // ignore parse errors
    }
  }

  const reply = rawText.replace(/<AGENT_DATA>[\s\S]*?<\/AGENT_DATA>/, "").trim();
  return { reply: reply || "Thanks, I got that. What would be most helpful to know next?", agentData };
}

// ── Local agent fallback (no Butterbase AI) ──

function promptSection(prompt: string, label: string) {
  const match = prompt.match(new RegExp(`${label}:\\n([\\s\\S]*?)(?:\\n\\n[A-Z][A-Z ]+:|$)`));
  return match?.[1]?.trim() || "";
}

function parseCurrentLead(prompt: string) {
  const raw = promptSection(prompt, "CURRENT LEAD DATA");
  try {
    return JSON.parse(raw) as Partial<Lead>;
  } catch {
    return {};
  }
}

function localAgentResponse(systemPrompt: string): string {
  const userMessage = promptSection(systemPrompt, "PROSPECT'S LATEST MESSAGE");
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
  } else if (!lead.name) {
    reply = "Happy to help. Mind if I ask who I'm chatting with?";
  } else if (!lead.company) {
    reply = "Great, thanks! And what company are you with?";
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
  "extracted": {
    "name": ${lead.name ? `"${lead.name}"` : null},
    "company": ${lead.company ? `"${lead.company}"` : null},
    "role": ${lead.role ? `"${lead.role}"` : null},
    "use_case": ${lead.useCase ? `"${lead.useCase}"` : null},
    "budget": ${lead.budget ? `"${lead.budget}"` : null},
    "timeline": ${lead.timeline ? `"${lead.timeline}"` : null}
  },
  "status": "qualifying",
  "escalate": ${wantsHuman},
  "follow_up_needed": ${!wantsHuman},
  "summary": "Local fallback response generated without live Butterbase AI."
}
</AGENT_DATA>`;
}

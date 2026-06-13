import "./env";
import { buildSystemPrompt, callAgent, queryProductContext } from "./butterbase";
import { sendPhotonMessage } from "./photon";
import { normalizeAgentPatch, scoreLead, statusForScore } from "./scoring";
import { store } from "./dataStore";
import { debugLog } from "./debugLog";
import type { AgentData, Business, Lead } from "./types";

const unsubscribeTriggers = ["stop", "unsubscribe", "remove me", "opt out", "optout", "not interested"];

export function isUnsubscribeRequest(message: string) {
  const normalized = message.toLowerCase();
  return unsubscribeTriggers.some((trigger) => normalized.includes(trigger));
}

export function parseAgentResponse(rawText: string): { reply: string; agentData: AgentData } {
  const match = rawText.match(/<AGENT_DATA>([\s\S]*?)<\/AGENT_DATA>/);
  let agentData: AgentData = { extracted: {}, status: "qualifying", escalate: false, follow_up_needed: true, summary: "" };

  if (match) {
    try {
      agentData = JSON.parse(match[1].trim()) as AgentData;
    } catch (error) {
      console.warn("Failed to parse AGENT_DATA", error);
    }
  }

  const reply = rawText.replace(/<AGENT_DATA>[\s\S]*?<\/AGENT_DATA>/, "").trim();
  return { reply: reply || "Thanks, I got that. What would be most helpful to know next?", agentData };
}

function fallbackExtract(message: string): AgentData["extracted"] {
  const extracted: AgentData["extracted"] = {};
  const nameMatch = message.match(/\b(?:my name is|i am|i'm|this is)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  const companyMatch = message.match(
    /\b(?:at|from|for)\s+([A-Z][A-Za-z0-9&-]*(?:\s+[A-Z][A-Za-z0-9&-]*){0,3})(?=[.,;!?]|\s+(?:and|with|that|who|we|i)\b|$)/
  );
  const roleMatch = message.match(
    /\b(?:i am|i'm|as|role is|title is|i run|i lead|head of)\s+(?:the\s+)?([A-Za-z][A-Za-z\s-]{2,40}?)(?=[.,;!?]|\s+(?:at|from|for|and|with|we)\b|$)/i
  );
  const emailMatch = message.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const budgetMatch = message.match(/\$[\d,.]+(?:\s?[-–]\s?\$?[\d,.]+)?\s?(?:k|m|\/mo|per month|monthly)?/i);
  const timelineMatch = message.match(/\b(?:asap|this quarter|next quarter|this month|next month|q[1-4]|[0-9]+\s+(?:days|weeks|months))\b/i);

  if (nameMatch) extracted.name = nameMatch[1].trim();
  if (companyMatch) extracted.company = companyMatch[1].trim();
  if (roleMatch && !/\b(?:looking|trying|hoping|interested)\b/i.test(roleMatch[1])) extracted.role = roleMatch[1].trim();
  if (emailMatch) extracted.email = emailMatch[0];
  if (budgetMatch) extracted.budget = budgetMatch[0];
  if (timelineMatch) extracted.timeline = timelineMatch[0];
  if (/\b(?:sales|lead|follow-up|follow up|pipeline|sdr|inbound|file sync|audit|security|handoff|collaboration)\b/i.test(message)) {
    extracted.use_case = message.length > 140 ? `${message.slice(0, 137)}...` : message;
  }

  return extracted;
}

function scheduleFollowUp(lead: Lead, minutes: number) {
  return store.updateLead(lead.id, {
    followUpAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    followUpSent: false
  });
}

async function triggerEscalationAlert(business: Business, lead: Lead) {
  if (!business.slackWebhookUrl) return;

  await fetch(business.slackWebhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: `Hot Lead Alert - ${business.name}`,
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*New Hot Lead!*\n${lead.name || "Unknown"} from ${lead.company || "Unknown Company"}`
          }
        },
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Phone:*\n${lead.phoneNumber}` },
            { type: "mrkdwn", text: `*Email:*\n${lead.email || "Not captured"}` },
            { type: "mrkdwn", text: `*Use Case:*\n${lead.useCase || "Unknown"}` },
            { type: "mrkdwn", text: `*Budget:*\n${lead.budget || "Unknown"}` },
            { type: "mrkdwn", text: `*Timeline:*\n${lead.timeline || "Unknown"}` },
            { type: "mrkdwn", text: `*Score:*\n${lead.leadScore}/100` }
          ]
        },
        {
          type: "actions",
          elements: [
            {
              type: "button",
              text: { type: "plain_text", text: "View in Dashboard" },
              url: `${Bun.env.PUBLIC_APP_URL || "http://localhost:5173"}/leads/${lead.id}`
            }
          ]
        }
      ]
    })
  });
}

export async function processInboundMessage(input: {
  from: string;
  to: string;
  body: string;
  platform?: string;
  providerMessageId: string;
  sendReply?: (body: string) => Promise<unknown>;
}) {
  debugLog("info", "agent", "Processing inbound message", {
    providerMessageId: input.providerMessageId,
    from: input.from,
    to: input.to,
    platform: input.platform,
    bodyPreview: `${input.body.slice(0, 80)}${input.body.length > 80 ? "..." : ""}`
  });

  if (!(await store.markProviderMessageProcessed(input.providerMessageId))) {
    debugLog("warn", "agent", "Ignored duplicate provider message", { providerMessageId: input.providerMessageId });
    return { duplicate: true };
  }

  let business = await store.findBusinessByPhone(input.to);
  if (!business) {
    const state = await store.getState();
    if (state.businesses.length === 1) {
      business = state.businesses[0];
      debugLog("warn", "agent", "No exact business number match; using the only configured business for this inbound message", {
        to: input.to,
        businessId: business.id,
        storedBusinessPhone: business.phoneNumber
      });
      if (business.phoneNumber !== input.to) {
        business = await store.upsertBusiness({ ...business, phoneNumber: input.to });
        debugLog("info", "agent", "Updated business phone number to the routed inbound number", {
          businessId: business.id,
          phoneNumber: business.phoneNumber
        });
      }
    } else {
      debugLog("warn", "agent", "No business matched the destination phone number", { to: input.to });
      return { ignored: "unknown_business" };
    }
  }
  debugLog("info", "agent", "Matched business for inbound message", { businessId: business.id, businessName: business.name });

  const lead = await store.upsertLead(business.id, input.from, input.platform || "sms");
  debugLog("info", "agent", "Lead loaded or created", { leadId: lead.id, status: lead.status, score: lead.leadScore });

  if (lead.status === "dead") {
    debugLog("warn", "agent", "Ignored message because lead is dead", { leadId: lead.id });
    return { ignored: "dead_lead" };
  }

  await store.addConversation({
    leadId: lead.id,
    businessId: business.id,
    providerMessageId: input.providerMessageId,
    role: "user",
    content: input.body
  });

  await store.updateLead(lead.id, { lastMessageAt: new Date().toISOString() });

  const oneMinuteAgo = Date.now() - 60_000;
  const recentUserMessages = (await store.getConversationForLead(lead.id, 20)).filter((message) => {
    return message.role === "user" && new Date(message.timestamp).getTime() >= oneMinuteAgo;
  });
  if (recentUserMessages.length > 5) {
    debugLog("warn", "agent", "Rate limit hit for lead", { leadId: lead.id, recentUserMessages: recentUserMessages.length });
    return { ignored: "rate_limited" };
  }

  if (isUnsubscribeRequest(input.body)) {
    const deadLead = await store.updateLead(lead.id, { status: "dead", followUpAt: undefined });
    const unsubscribeReply = "You've been unsubscribed. You won't receive any more messages from us.";
    if (input.sendReply) {
      await input.sendReply(unsubscribeReply);
    } else {
      await sendPhotonMessage({
        to: input.from,
        from: input.to,
        body: unsubscribeReply,
        platform: input.platform
      });
    }
    debugLog("info", "agent", "Processed unsubscribe request", { leadId: lead.id });
    return { lead: deadLead, reply: "unsubscribed" };
  }

  const history = await store.getConversationForLead(lead.id, 20);
  debugLog("info", "agent", "Loaded conversation history", { leadId: lead.id, messages: history.length });
  const ragContext = await queryProductContext(business, input.body).catch((error) => {
    debugLog("warn", "agent", "RAG lookup failed; continuing without retrieved context", {
      error: error instanceof Error ? error.message : String(error)
    });
    return "";
  });
  debugLog("info", "agent", "RAG context loaded", { hasContext: ragContext.length > 0, characters: ragContext.length });
  const latestLead = (await store.getLead(lead.id)) || lead;
  const prompt = buildSystemPrompt(business, latestLead, history, ragContext, input.body);
  const rawResponse = await callAgent(prompt).catch((error) => {
    debugLog("error", "agent", "LLM call failed; using emergency fallback", { error: error instanceof Error ? error.message : String(error) });
    return `Sorry, I'm having a quick technical issue. I'll have a human follow up with you shortly.

<AGENT_DATA>
{
  "extracted": {},
  "status": "hot",
  "escalate": true,
  "follow_up_needed": false,
  "summary": "LLM failure - manual follow-up needed"
}
</AGENT_DATA>`;
  });
  const { reply, agentData } = parseAgentResponse(rawResponse);
  debugLog("info", "agent", "Agent response parsed", {
    replyPreview: `${reply.slice(0, 80)}${reply.length > 80 ? "..." : ""}`,
    agentData
  });
  agentData.extracted = { ...fallbackExtract(input.body), ...(agentData.extracted || {}) };
  const patch = normalizeAgentPatch(agentData);
  const scoredLead = (await store.getLead(lead.id)) || lead;
  const leadScore = scoreLead(scoredLead, patch);
  const status = statusForScore(leadScore, agentData.status);
  debugLog("info", "agent", "Lead score calculated", { leadId: lead.id, score: leadScore, status, patch });
  const updatedLead = await store.updateLead(lead.id, {
    ...patch,
    leadScore,
    status,
    lastMessageAt: new Date().toISOString()
  });

  await store.addConversation({
    leadId: lead.id,
    businessId: business.id,
    role: "assistant",
    content: reply
  });

  if (input.sendReply) {
    await input.sendReply(reply);
    debugLog("info", "agent", "Assistant reply sent through inbound Spectrum reply handle", { leadId: lead.id });
  } else {
    await sendPhotonMessage({ to: input.from, from: input.to, body: reply, platform: input.platform });
    debugLog("info", "agent", "Assistant reply sent or dry-run logged", { leadId: lead.id });
  }

  const shouldEscalate = Boolean(agentData.escalate) || leadScore >= business.leadScoreThreshold;
  if (updatedLead && shouldEscalate && !updatedLead.escalated) {
    const escalatedLead = await store.updateLead(updatedLead.id, { escalated: true, status: "hot" });
    if (escalatedLead) await triggerEscalationAlert(business, escalatedLead);
    debugLog("info", "agent", "Lead escalated", { leadId: updatedLead.id, score: leadScore, threshold: business.leadScoreThreshold });
  }

  if (updatedLead && agentData.follow_up_needed && !shouldEscalate) {
    await scheduleFollowUp(updatedLead, 30);
    debugLog("info", "agent", "Follow-up scheduled", { leadId: updatedLead.id, minutes: 30 });
  }

  return { lead: await store.getLead(lead.id), reply };
}

export async function checkFollowUps() {
  const state = await store.getState();
  const dueLeads = state.leads.filter((lead) => {
    return (
      !lead.followUpSent &&
      !lead.escalated &&
      lead.followUpAt &&
      new Date(lead.followUpAt).getTime() <= Date.now() &&
      ["qualifying", "warm"].includes(lead.status)
    );
  });

  for (const lead of dueLeads) {
    const business = await store.getBusiness(lead.businessId);
    if (!business) continue;
    const body = `Hey ${lead.name || "there"} - just wanted to check back in. Did you have any other questions about ${business.name}?`;
    await sendPhotonMessage({ to: lead.phoneNumber, from: business.phoneNumber, body, platform: lead.platform });
    await store.addConversation({ leadId: lead.id, businessId: business.id, role: "assistant", content: body });
    await store.updateLead(lead.id, { followUpSent: true });
  }

  return dueLeads.length;
}

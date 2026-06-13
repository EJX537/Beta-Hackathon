import { describe, it, expect, vi } from "vitest";

// Mock env so Butterbase API key is not available — forces local fallbacks
vi.mock("./env", () => ({}));

import { buildSystemPrompt } from "./butterbase";
import { queryProductContext, ingestProductDoc } from "./butterbase";
import type { Business, Lead, ConversationMessage } from "./types";

function makeBusiness(overrides: Partial<Business> = {}): Business {
  return {
    id: "biz_test",
    name: "CloudSync",
    description: "B2B file sync platform for engineering teams.",
    phoneNumber: "+15550101010",
    ownerEmail: "founder@cloudsync.example",
    leadScoreThreshold: 70,
    agentName: "Alex",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "lead_test",
    businessId: "biz_test",
    phoneNumber: "+15551234567",
    leadScore: 0,
    status: "new",
    platform: "sms",
    followUpSent: false,
    escalated: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("buildSystemPrompt", () => {
  it("includes business name and description", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const prompt = buildSystemPrompt(business, lead, [], "", "Hello");
    expect(prompt).toContain(business.agentName);
    expect(prompt).toContain(business.name);
    expect(prompt).toContain(business.description);
  });

  it("includes RAG context when provided", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const rag = "CloudSync supports role-based access.";
    const prompt = buildSystemPrompt(business, lead, [], rag, "Hello");
    expect(prompt).toContain(rag);
  });

  it("includes conversation history", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const history: ConversationMessage[] = [
      { id: "1", leadId: lead.id, businessId: business.id, role: "user", content: "Hi there", timestamp: new Date().toISOString() },
      { id: "2", leadId: lead.id, businessId: business.id, role: "assistant", content: "Hello!", timestamp: new Date().toISOString() },
    ];
    const prompt = buildSystemPrompt(business, lead, history, "", "How are you?");
    expect(prompt).toContain("Hi there");
    expect(prompt).toContain("Hello!");
  });

  it("includes the user message", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const prompt = buildSystemPrompt(business, lead, [], "", "What is your pricing?");
    expect(prompt).toContain("What is your pricing?");
  });

  it("includes CURRENT LEAD section as JSON", () => {
    const business = makeBusiness();
    const lead = makeLead({ name: "Alice", email: "alice@test.com", company: "Acme Corp" });
    const prompt = buildSystemPrompt(business, lead, [], "", "Hello");
    expect(prompt).toContain("CURRENT LEAD");
    expect(prompt).toContain("Alice");
    expect(prompt).toContain("Acme Corp");
  });

  it("includes AGENT_DATA block template in the prompt", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const prompt = buildSystemPrompt(business, lead, [], "", "Hello");
    expect(prompt).toContain("<AGENT_DATA>");
    expect(prompt).toContain("</AGENT_DATA>");
  });

  it("includes escalation instruction", () => {
    const business = makeBusiness({ humanName: "Sarah" });
    const lead = makeLead({ email: "test@test.com" });
    const prompt = buildSystemPrompt(business, lead, [], "", "I need to speak to a human");
    expect(prompt).toContain("Sarah");
    expect(prompt).toContain("escalate");
  });

  it("includes Calendly link when available", () => {
    const business = makeBusiness({ calendlyUrl: "https://calendly.com/test" });
    const lead = makeLead();
    const prompt = buildSystemPrompt(business, lead, [], "", "Book a meeting");
    expect(prompt).toContain("calendly.com/test");
  });

  it("handles empty history gracefully", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const prompt = buildSystemPrompt(business, lead, [], "", "Hello");
    expect(prompt).not.toContain("undefined");
  });

  it("includes objection handling instructions", () => {
    const business = makeBusiness();
    const lead = makeLead();
    const prompt = buildSystemPrompt(business, lead, [], "", "Too expensive");
    expect(prompt).toContain("Price concern");
    expect(prompt).toContain("Timing concern");
  });

  it("includes lead score and status in CURRENT LEAD", () => {
    const business = makeBusiness();
    const lead = makeLead({ leadScore: 85, status: "hot" });
    const prompt = buildSystemPrompt(business, lead, [], "", "Hello");
    expect(prompt).toMatch(/"score":85/);
    expect(prompt).toMatch(/"status":"hot"/);
  });
});

describe("queryProductContext (local fallback)", () => {
  it("returns CloudSync context for matching business name", async () => {
    const business = makeBusiness({ name: "CloudSync" });
    const context = await queryProductContext(business, "file sync");
    expect(context).toContain("CloudSync");
    expect(context).toContain("B2B");
  });

  it("returns description for non-CloudSync businesses", async () => {
    const business = makeBusiness({ name: "OtherApp", description: "Some other product description." });
    const context = await queryProductContext(business, "features");
    expect(context).toBe(business.description);
  });
});

describe("ingestProductDoc (local fallback)", () => {
  it("returns ready status without API keys", async () => {
    const business = makeBusiness();
    const result = await ingestProductDoc(business, { filename: "test.pdf", fileType: "pdf", content: "Some content" });
    expect(result.status).toBe("ready");
    expect(result.ragDocId).toContain(business.id);
  });

  it("returns ready status for empty content", async () => {
    const business = makeBusiness();
    const result = await ingestProductDoc(business, { filename: "empty.txt", fileType: "txt", content: "" });
    expect(result.status).toBe("ready");
    // Without API keys, local fallback always returns a ragDocId
    expect(result.ragDocId).toBeDefined();
  });
});

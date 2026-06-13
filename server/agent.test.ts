import { describe, it, expect, vi } from "vitest";

// Mock env to prevent real API calls and use in-memory store
vi.mock("./env", () => ({}));

import { parseAgentResponse, isUnsubscribeRequest } from "./agent";

describe("parseAgentResponse", () => {
  it("extracts reply and agent data from a full response", () => {
    const raw = `Thanks for your interest!

<AGENT_DATA>
{
  "extracted": {
    "name": "Alice",
    "email": "alice@test.com"
  },
  "status": "warm",
  "escalate": false,
  "follow_up_needed": true,
  "summary": "Prospect shared details"
}
</AGENT_DATA>`;

    const { reply, agentData } = parseAgentResponse(raw);
    expect(reply).toBe("Thanks for your interest!");
    expect(agentData.extracted?.name).toBe("Alice");
    expect(agentData.extracted?.email).toBe("alice@test.com");
    expect(agentData.status).toBe("warm");
    expect(agentData.escalate).toBe(false);
    expect(agentData.follow_up_needed).toBe(true);
  });

  it("returns full message as reply when no AGENT_DATA tags", () => {
    const raw = "Just a plain response without tags.";
    const { reply, agentData } = parseAgentResponse(raw);
    expect(reply).toBe("Just a plain response without tags.");
    expect(agentData.extracted).toEqual({});
    expect(agentData.status).toBe("qualifying");
  });

  it("handles malformed JSON in AGENT_DATA gracefully", () => {
    const raw = `Hello
<AGENT_DATA>
{ broken json
</AGENT_DATA>`;
    const { reply, agentData } = parseAgentResponse(raw);
    expect(reply).toBe("Hello");
    expect(agentData.extracted).toEqual({});
  });

  it("strips AGENT_DATA block from reply", () => {
    const raw = `Reply text here.
<AGENT_DATA>
{"extracted":{},"status":"hot","escalate":false,"follow_up_needed":true,"summary":""}
</AGENT_DATA>`;
    const { reply } = parseAgentResponse(raw);
    expect(reply).not.toContain("AGENT_DATA");
    expect(reply).toBe("Reply text here.");
  });

  it("provides fallback reply when response has only AGENT_DATA", () => {
    const raw = `<AGENT_DATA>
{"extracted":{},"status":"qualifying","escalate":false,"follow_up_needed":true,"summary":""}
</AGENT_DATA>`;
    const { reply } = parseAgentResponse(raw);
    expect(reply).toBeTruthy();
    expect(reply.length).toBeGreaterThan(0);
  });

  it("extracts all agent data fields", () => {
    const raw = `<AGENT_DATA>
{
  "extracted": {
    "name": "Bob",
    "email": null,
    "company": "Acme",
    "use_case": "file sync"
  },
  "status": "hot",
  "escalate": true,
  "follow_up_needed": false,
  "summary": "High intent lead"
}
</AGENT_DATA>`;
    const { agentData } = parseAgentResponse(raw);
    expect(agentData.status).toBe("hot");
    expect(agentData.escalate).toBe(true);
    expect(agentData.follow_up_needed).toBe(false);
    expect(agentData.summary).toBe("High intent lead");
  });
});

describe("isUnsubscribeRequest", () => {
  it("detects 'stop'", () => {
    expect(isUnsubscribeRequest("stop sending messages")).toBe(true);
  });

  it("detects 'unsubscribe'", () => {
    expect(isUnsubscribeRequest("please unsubscribe me")).toBe(true);
  });

  it("detects 'remove me'", () => {
    expect(isUnsubscribeRequest("remove me from your list")).toBe(true);
  });

  it("detects 'opt out'", () => {
    expect(isUnsubscribeRequest("I want to opt out")).toBe(true);
  });

  it("detects 'optout'", () => {
    expect(isUnsubscribeRequest("optout")).toBe(true);
  });

  it("detects 'not interested'", () => {
    expect(isUnsubscribeRequest("I'm not interested")).toBe(true);
  });

  it("returns false for normal messages", () => {
    expect(isUnsubscribeRequest("Tell me more about your product")).toBe(false);
    expect(isUnsubscribeRequest("What is the pricing?")).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(isUnsubscribeRequest("UNSUBSCRIBE")).toBe(true);
    expect(isUnsubscribeRequest("Stop")).toBe(true);
  });

  it("returns false for empty string", () => {
    expect(isUnsubscribeRequest("")).toBe(false);
  });

  it("does not false-positive on words containing 'stop'", () => {
    expect(isUnsubscribeRequest("What is your top feature?")).toBe(false);
  });
});

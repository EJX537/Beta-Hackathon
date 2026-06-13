import { describe, it, expect } from "vitest";
import { scoreLead, negativeScore, statusForScore, normalizeAgentPatch } from "./scoring";
import type { Lead, AgentData } from "./types";

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "test_lead",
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

describe("negativeScore", () => {
  it("returns 0 for a neutral message", () => {
    expect(negativeScore({ body: "Hi, I'm interested in your product" })).toBe(0);
  });

  it("returns -20 for 'not interested'", () => {
    expect(negativeScore({ body: "I'm not interested, thanks" })).toBe(-20);
  });

  it("returns -15 for 'too expensive'", () => {
    expect(negativeScore({ body: "It's too expensive for us" })).toBe(-15);
  });

  it("returns -25 for spam keyword 'scam'", () => {
    expect(negativeScore({ body: "This is a scam" })).toBe(-25);
  });

  it("returns -25 for spam keyword 'spam'", () => {
    expect(negativeScore({ body: "This is spam" })).toBe(-25);
  });

  it("can accumulate multiple negative signals", () => {
    const score = negativeScore({ body: "Not interested, it's too expensive" });
    // not_interested: -20, budget_too_low: -15
    expect(score).toBe(-35);
  });

  it("is case-insensitive", () => {
    expect(negativeScore({ body: "NOT INTERESTED" })).toBe(-20);
  });

  it("detects unsubscribe-like keywords", () => {
    expect(negativeScore({ body: "please unsubscribe me" })).toBe(-20);
  });

  it("detects 'leave me alone'", () => {
    expect(negativeScore({ body: "Leave me alone" })).toBe(-20);
  });

  it("detects 'no budget'", () => {
    expect(negativeScore({ body: "We have no budget for this" })).toBe(-15);
  });

  it("detects 'can't afford'", () => {
    expect(negativeScore({ body: "We can't afford it right now" })).toBe(-15);
  });

  it("detects already have a solution", () => {
    expect(negativeScore({ body: "We already have a solution" })).toBe(-10);
  });

  it("detects no authority signal", () => {
    expect(negativeScore({ body: "I'm not the decision maker" })).toBe(-10);
  });

  it("detects 'don't contact'", () => {
    expect(negativeScore({ body: "Please don't contact me" })).toBe(-20);
  });
});

describe("scoreLead", () => {
  it("returns 0 for an empty lead with no body", () => {
    const lead = makeLead();
    expect(scoreLead(lead, {})).toBe(0);
  });

  it("scores higher with field data filled in", () => {
    const lead = makeLead({ name: "Alice", company: "Acme Corp", budget: "$50k" });
    const score = scoreLead(lead, {});
    // name=10 + company=10 + budget=20 = 40
    expect(score).toBe(40);
  });

  it("scores timeline points for 'asap'", () => {
    const lead = makeLead({ timeline: "asap" });
    expect(scoreLead(lead, {})).toBe(20);
  });

  it("scores timeline points for 'this quarter'", () => {
    const lead = makeLead({ timeline: "this quarter" });
    expect(scoreLead(lead, {})).toBe(20);
  });

  it("scores timeline points for 'next month'", () => {
    const lead = makeLead({ timeline: "next month" });
    expect(scoreLead(lead, {})).toBe(20);
  });

  it("returns lower timeline points for vague timeline", () => {
    const lead = makeLead({ timeline: "sometime" });
    expect(scoreLead(lead, {})).toBe(10);
  });

  it("caps score at 100", () => {
    const lead = makeLead({
      name: "Alice",
      email: "alice@acme.com",
      company: "Acme",
      role: "CEO",
      useCase: "file sync",
      budget: "$50k",
      timeline: "asap",
    });
    const score = scoreLead(lead, {});
    // name=10 + email=15 + company=10 + role=5 + useCase=15 + budget=20 + timeline=20 = 95
    expect(score).toBeLessThanOrEqual(100);
    expect(score).toBe(95);
  });

  it("floors score at 0 even with negative signals", () => {
    const lead = makeLead();
    const score = scoreLead(lead, {}, "not interested spam leave me alone");
    // 0 + negativeScore of -20 (not interested) + -20 (leave me alone) + -25 (spam) = -65, floored to 0
    expect(score).toBe(0);
  });

  it("combines positive fields with negative body signals", () => {
    const lead = makeLead({ name: "Bob", email: "bob@test.com" });
    const score = scoreLead(lead, {}, "not interested");
    // name=10 + email=15 = 25, minus 20 = 5
    expect(score).toBe(5);
  });

  it("merges patch into lead before scoring", () => {
    const lead = makeLead({ name: "Carol" });
    const score = scoreLead(lead, { company: "Beta Corp" });
    // name=10 + company=10 = 20
    expect(score).toBe(20);
  });

  it("applies negative body scoring when body is provided", () => {
    const lead = makeLead();
    const score = scoreLead(lead, {}, "too expensive");
    // 0 - 15 = 0 (floored)
    expect(score).toBe(0);
  });
});

describe("statusForScore", () => {
  it("returns 'hot' for score >= 70", () => {
    expect(statusForScore(85)).toBe("hot");
  });

  it("returns 'warm' for score 40-69", () => {
    expect(statusForScore(55)).toBe("warm");
  });

  it("returns 'qualifying' for score 1-39", () => {
    expect(statusForScore(25)).toBe("qualifying");
  });

  it("returns 'new' for score 0", () => {
    expect(statusForScore(0)).toBe("new");
  });

  it("honors explicit 'dead' request regardless of score", () => {
    expect(statusForScore(90, "dead")).toBe("dead");
  });

  it("honors explicit 'converted' request", () => {
    expect(statusForScore(50, "converted")).toBe("converted");
  });
});

describe("normalizeAgentPatch", () => {
  it("extracts fields from agent data", () => {
    const agentData: AgentData = {
      extracted: {
        name: "Alice",
        email: "alice@test.com",
        company: "Acme",
        role: "CEO",
        use_case: "file sync",
        budget: "$50k",
        timeline: "Q2",
      },
      status: "hot",
      escalate: false,
      follow_up_needed: true,
      summary: "Good lead",
    };
    const patch = normalizeAgentPatch(agentData);
    expect(patch.name).toBe("Alice");
    expect(patch.email).toBe("alice@test.com");
    expect(patch.company).toBe("Acme");
    expect(patch.role).toBe("CEO");
    expect(patch.useCase).toBe("file sync");
    expect(patch.budget).toBe("$50k");
    expect(patch.timeline).toBe("Q2");
    expect(patch.notes).toBe("Good lead");
  });

  it("strips empty strings to undefined", () => {
    const agentData: AgentData = {
      extracted: { name: "", email: "  " },
      status: "qualifying",
      escalate: false,
      follow_up_needed: false,
    };
    const patch = normalizeAgentPatch(agentData);
    expect(patch.name).toBeUndefined();
    expect(patch.email).toBeUndefined();
  });

  it("handles missing extracted object", () => {
    const agentData: AgentData = {
      extracted: {},
      status: "new",
      escalate: false,
      follow_up_needed: false,
    };
    const patch = normalizeAgentPatch(agentData);
    expect(patch.name).toBeUndefined();
    expect(patch.email).toBeUndefined();
  });
});

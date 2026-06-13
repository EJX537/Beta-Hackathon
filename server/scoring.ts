import type { AgentData, Lead, LeadStatus } from "./types";

const NEGATIVE_POINTS: Record<string, number> = {
  not_interested: -20,
  budget_too_low: -15,
  already_solution: -10,
  no_authority: -10,
  spam: -25,
};

const FIELD_POINTS: Record<string, number> = {
  name: 10,
  email: 15,
  company: 10,
  role: 5,
  useCase: 15,
  budget: 20
};

function timelinePoints(timeline?: string) {
  if (!timeline) return 0;
  const normalized = timeline.toLowerCase();
  if (/(now|asap|week|month|quarter|q[1-4]|30|60|90|<\s*3)/.test(normalized)) return 20;
  return 10;
}

export function normalizeAgentPatch(agentData: AgentData) {
  const extracted = agentData.extracted || {};
  const text = (value: unknown) => (typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined);
  return {
    name: text(extracted.name),
    email: text(extracted.email),
    company: text(extracted.company),
    role: text(extracted.role),
    useCase: text(extracted.use_case),
    budget: text(extracted.budget),
    timeline: text(extracted.timeline),
    notes: text(agentData.summary)
  };
}

const NEGATIVE_KEYWORDS: Record<string, string[]> = {
  not_interested: ["not interested", "stop", "unsubscribe", "leave me alone", "don't contact"],
  budget_too_low: ["too expensive", "no budget", "can't afford", "over budget"],
  already_solution: ["already have", "already using", "happy with", "don't need"],
  no_authority: ["not the right person", "not the decision maker", "check with my boss", "forward to"],
  spam: ["scam", "spam", "stop calling", "report"],
};

export function negativeScore(input: { body: string }): number {
  const body = input.body.toLowerCase();
  let score = 0;
  for (const [key, keywords] of Object.entries(NEGATIVE_KEYWORDS)) {
    for (const keyword of keywords) {
      if (body.includes(keyword)) {
        score += NEGATIVE_POINTS[key as keyof typeof NEGATIVE_POINTS];
        break;
      }
    }
  }
  return score;
}

export function scoreLead(lead: Lead, patch: Partial<Lead>, body?: string) {
  const merged = { ...lead, ...patch };
  let score = 0;
  for (const [field, points] of Object.entries(FIELD_POINTS)) {
    if (merged[field as keyof Lead]) score += points;
  }
  score += timelinePoints(merged.timeline);
  if (body) score += negativeScore({ body });
  return Math.min(100, Math.max(0, score));
}

export function statusForScore(score: number, requested?: LeadStatus): LeadStatus {
  if (requested === "dead" || requested === "converted") return requested;
  if (score >= 70) return "hot";
  if (score >= 40) return "warm";
  if (score > 0) return "qualifying";
  return "new";
}

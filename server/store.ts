import "./env";
import { phonesEqual } from "./phone";
import type { Business, ConversationMessage, DashboardState, Lead, ProductDoc } from "./types";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

const demoBusiness: Business = {
  id: "biz_demo",
  name: "CloudSync",
  description: "B2B file sync for engineering teams that need secure repo-adjacent collaboration and audit trails.",
  phoneNumber: "+15550101010",
  ownerEmail: "founder@cloudsync.example",
  slackWebhookUrl: Bun.env.SLACK_WEBHOOK_URL || undefined,
  leadScoreThreshold: 70,
  calendlyUrl: "https://calendly.com/cloudsync/demo",
  humanName: "Maya",
  agentName: "Alex",
  createdAt: now(),
  updatedAt: now()
};

const businesses = new Map<string, Business>([[demoBusiness.id, demoBusiness]]);
const leads = new Map<string, Lead>();
const conversations = new Map<string, ConversationMessage>();
const docs = new Map<string, ProductDoc>();
const processedProviderMessages = new Set<string>();
const MAX_DEDUP_SET_SIZE = 1000;

function touch<T extends { updatedAt: string }>(record: T): T {
  record.updatedAt = now();
  return record;
}

export const store = {
  getState(): DashboardState {
    return {
      businesses: [...businesses.values()],
      leads: [...leads.values()].sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt)),
      conversations: [...conversations.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
      docs: [...docs.values()].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    };
  },

  findBusinessByPhone(phoneNumber: string) {
    return [...businesses.values()].find((business) => phonesEqual(business.phoneNumber, phoneNumber));
  },

  getBusiness(id: string) {
    return businesses.get(id);
  },

  upsertBusiness(input: Partial<Business> & Pick<Business, "name" | "phoneNumber" | "ownerEmail">) {
    const existing = input.id ? businesses.get(input.id) : undefined;
    const business: Business = existing
      ? touch({ ...existing, ...input })
      : {
          id: id("biz"),
          description: "",
          leadScoreThreshold: 70,
          agentName: "Alex",
          ...input,
          createdAt: now(),
          updatedAt: now()
        };
    businesses.set(business.id, business);
    return business;
  },

  findLead(businessId: string, phoneNumber: string) {
    return [...leads.values()].find((lead) => lead.businessId === businessId && phonesEqual(lead.phoneNumber, phoneNumber));
  },

  getLead(id: string) {
    return leads.get(id);
  },

  upsertLead(businessId: string, phoneNumber: string, platform: string) {
    const existing = store.findLead(businessId, phoneNumber);
    if (existing) {
      existing.platform = platform || existing.platform;
      touch(existing);
      return existing;
    }

    const lead: Lead = {
      id: id("lead"),
      businessId,
      phoneNumber,
      leadScore: 0,
      status: "new",
      platform: platform || "sms",
      followUpSent: false,
      escalated: false,
      createdAt: now(),
      updatedAt: now()
    };
    leads.set(lead.id, lead);
    return lead;
  },

  updateLead(id: string, patch: Partial<Lead>) {
    const lead = leads.get(id);
    if (!lead) return undefined;
    const updated = touch({ ...lead, ...patch });
    leads.set(id, updated);
    return updated;
  },

  addConversation(message: Omit<ConversationMessage, "id" | "timestamp"> & Partial<Pick<ConversationMessage, "id" | "timestamp">>) {
    const record: ConversationMessage = {
      id: message.id || id("msg"),
      timestamp: message.timestamp || now(),
      ...message
    };
    conversations.set(record.id, record);
    return record;
  },

  getConversationForLead(leadId: string, limit = 50) {
    return [...conversations.values()]
      .filter((message) => message.leadId === leadId)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .slice(-limit);
  },

  markProviderMessageProcessed(providerMessageId: string) {
    if (processedProviderMessages.has(providerMessageId)) return false;
    processedProviderMessages.add(providerMessageId);
    if (processedProviderMessages.size >= MAX_DEDUP_SET_SIZE) {
      const toDelete = processedProviderMessages.size - MAX_DEDUP_SET_SIZE + 1;
      let count = 0;
      for (const id of processedProviderMessages) {
        if (count >= toDelete) break;
        processedProviderMessages.delete(id);
        count++;
      }
    }
    return true;
  },

  addDoc(doc: Omit<ProductDoc, "id" | "uploadedAt"> & { content?: string }) {
    const record: ProductDoc = { id: id("doc"), uploadedAt: now(), ...doc };
    docs.set(record.id, record);
    return record;
  },

  deleteDoc(id: string) {
    return docs.delete(id);
  }
};

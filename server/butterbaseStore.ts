import "./env";
import { phonesEqual } from "./phone";
import type { Business, ConversationMessage, DashboardState, Lead, ProductDoc } from "./types";

const API_URL = "https://api.butterbase.ai";

function enabled() {
  return Boolean(Bun.env.BUTTERBASE_API_KEY && Bun.env.BUTTERBASE_APP_ID);
}

function headers() {
  if (!Bun.env.BUTTERBASE_API_KEY) throw new Error("Missing BUTTERBASE_API_KEY");
  return {
    Authorization: `Bearer ${Bun.env.BUTTERBASE_API_KEY}`,
    "Content-Type": "application/json"
  };
}

function tableUrl(table: string, query = "") {
  return `${API_URL}/v1/${Bun.env.BUTTERBASE_APP_ID}/${table}${query}`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { ...headers(), ...init?.headers } });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Butterbase request failed ${response.status}: ${body}`);
  }
  const body = await response.text();
  return (body ? JSON.parse(body) : undefined) as T;
}

function businessFromRow(row: any): Business {
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    phoneNumber: row.phone_number,
    ownerEmail: row.owner_email,
    slackWebhookUrl: row.slack_webhook_url || undefined,
    alertEmail: row.alert_email || undefined,
    leadScoreThreshold: row.lead_score_threshold ?? 70,
    calendlyUrl: row.calendly_url || undefined,
    humanName: row.human_name || undefined,
    agentName: row.agent_name || "Alex",
    agentPrompt: row.agent_prompt || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function businessToRow(input: Partial<Business>) {
  return {
    name: input.name,
    description: input.description,
    phone_number: input.phoneNumber,
    owner_email: input.ownerEmail,
    slack_webhook_url: input.slackWebhookUrl,
    alert_email: input.alertEmail,
    lead_score_threshold: input.leadScoreThreshold,
    calendly_url: input.calendlyUrl,
    human_name: input.humanName,
    agent_name: input.agentName,
    agent_prompt: input.agentPrompt
  };
}

function leadFromRow(row: any): Lead {
  return {
    id: row.id,
    businessId: row.business_id,
    phoneNumber: row.phone_number,
    name: row.name || undefined,
    email: row.email || undefined,
    company: row.company || undefined,
    role: row.role || undefined,
    useCase: row.use_case || undefined,
    budget: row.budget || undefined,
    timeline: row.timeline || undefined,
    leadScore: row.lead_score ?? 0,
    status: row.status || "new",
    platform: row.platform || "sms",
    lastMessageAt: row.last_message_at || undefined,
    followUpAt: row.follow_up_at || undefined,
    followUpSent: Boolean(row.follow_up_sent),
    escalated: Boolean(row.escalated),
    notes: row.notes || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function leadToRow(input: Partial<Lead>) {
  return {
    business_id: input.businessId,
    phone_number: input.phoneNumber,
    name: input.name,
    email: input.email,
    company: input.company,
    role: input.role,
    use_case: input.useCase,
    budget: input.budget,
    timeline: input.timeline,
    lead_score: input.leadScore,
    status: input.status,
    platform: input.platform,
    last_message_at: input.lastMessageAt,
    follow_up_at: input.followUpAt,
    follow_up_sent: input.followUpSent,
    escalated: input.escalated,
    notes: input.notes
  };
}

function messageFromRow(row: any): ConversationMessage {
  return {
    id: row.id,
    leadId: row.lead_id,
    businessId: row.business_id,
    providerMessageId: row.provider_message_id || undefined,
    role: row.role,
    content: row.content,
    timestamp: row.timestamp
  };
}

function messageToRow(input: Omit<ConversationMessage, "id" | "timestamp"> & Partial<Pick<ConversationMessage, "id" | "timestamp">>) {
  return {
    lead_id: input.leadId,
    business_id: input.businessId,
    provider_message_id: input.providerMessageId,
    role: input.role,
    content: input.content,
    timestamp: input.timestamp
  };
}

function docFromRow(row: any): ProductDoc {
  return {
    id: row.id,
    businessId: row.business_id,
    filename: row.filename,
    fileType: row.file_type,
    ragDocId: row.rag_doc_id || undefined,
    status: row.status,
    uploadedAt: row.uploaded_at
  };
}

function compact<T extends Record<string, unknown>>(input: T) {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}

export const butterbaseStore = {
  enabled,

  async getState(): Promise<DashboardState> {
    const [businessRows, leadRows, conversationRows, docRows] = await Promise.all([
      request<any[]>(tableUrl("businesses", "?order=created_at.asc")),
      request<any[]>(tableUrl("leads", "?order=last_message_at.desc")),
      request<any[]>(tableUrl("conversations", "?order=timestamp.asc")),
      request<any[]>(tableUrl("docs", "?order=uploaded_at.desc"))
    ]);

    return {
      businesses: businessRows.map(businessFromRow),
      leads: leadRows.map(leadFromRow),
      conversations: conversationRows.map(messageFromRow),
      docs: docRows.map(docFromRow)
    };
  },

  async findBusinessByPhone(phoneNumber: string) {
    const rows = await request<any[]>(tableUrl("businesses", `?phone_number=eq.${encodeURIComponent(phoneNumber)}&limit=1`));
    if (rows[0]) return businessFromRow(rows[0]);
    const allRows = await request<any[]>(tableUrl("businesses"));
    const row = allRows.find((item) => phonesEqual(item.phone_number, phoneNumber));
    return row ? businessFromRow(row) : undefined;
  },

  async getBusiness(id: string) {
    const rows = await request<any[]>(tableUrl("businesses", `?id=eq.${encodeURIComponent(id)}&limit=1`));
    return rows[0] ? businessFromRow(rows[0]) : undefined;
  },

  async upsertBusiness(input: Partial<Business> & Pick<Business, "name" | "phoneNumber" | "ownerEmail">) {
    if (input.id) {
      const row = await request<any>(tableUrl("businesses", `/${encodeURIComponent(input.id)}`), {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(compact(businessToRow(input)))
      });
      return businessFromRow(Array.isArray(row) ? row[0] : row);
    }
    const row = await request<any>(tableUrl("businesses"), {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(compact(businessToRow(input)))
    });
    return businessFromRow(Array.isArray(row) ? row[0] : row);
  },

  async findLead(businessId: string, phoneNumber: string) {
    const rows = await request<any[]>(
      tableUrl("leads", `?business_id=eq.${businessId}&phone_number=eq.${encodeURIComponent(phoneNumber)}&limit=1`)
    );
    if (rows[0]) return leadFromRow(rows[0]);
    const allRows = await request<any[]>(tableUrl("leads", `?business_id=eq.${businessId}`));
    const row = allRows.find((item) => phonesEqual(item.phone_number, phoneNumber));
    return row ? leadFromRow(row) : undefined;
  },

  async getLead(id: string) {
    const rows = await request<any[]>(tableUrl("leads", `?id=eq.${id}&limit=1`));
    return rows[0] ? leadFromRow(rows[0]) : undefined;
  },

  async upsertLead(businessId: string, phoneNumber: string, platform: string) {
    const existing = await this.findLead(businessId, phoneNumber);
    if (existing) {
      return this.updateLead(existing.id, { platform }) as Promise<Lead>;
    }
    const row = await request<any>(tableUrl("leads"), {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ business_id: businessId, phone_number: phoneNumber, platform })
    });
    return leadFromRow(Array.isArray(row) ? row[0] : row);
  },

  async updateLead(id: string, patch: Partial<Lead>) {
    const row = await request<any>(tableUrl("leads", `/${encodeURIComponent(id)}`), {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(compact(leadToRow(patch)))
    });
    return leadFromRow(Array.isArray(row) ? row[0] : row);
  },

  async addConversation(message: Omit<ConversationMessage, "id" | "timestamp"> & Partial<Pick<ConversationMessage, "id" | "timestamp">>) {
    const row = await request<any>(tableUrl("conversations"), {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(compact(messageToRow(message)))
    });
    return messageFromRow(Array.isArray(row) ? row[0] : row);
  },

  async getConversationForLead(leadId: string, limit = 50) {
    const rows = await request<any[]>(tableUrl("conversations", `?lead_id=eq.${leadId}&order=timestamp.asc&limit=${limit}`));
    return rows.map(messageFromRow);
  },

  async markProviderMessageProcessed(providerMessageId: string) {
    const rows = await request<any[]>(
      tableUrl("conversations", `?provider_message_id=eq.${encodeURIComponent(providerMessageId)}&limit=1`)
    );
    return rows.length === 0;
  },

  async addDoc(doc: Omit<ProductDoc, "id" | "uploadedAt"> & { content?: string }) {
    const row = await request<any>(tableUrl("docs"), {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        business_id: doc.businessId,
        filename: doc.filename,
        file_type: doc.fileType,
        rag_doc_id: doc.ragDocId,
        status: doc.status
      })
    });
    return docFromRow(Array.isArray(row) ? row[0] : row);
  },

  async deleteDoc(id: string) {
    await request<void>(tableUrl("docs", `/${encodeURIComponent(id)}`), {
      method: "DELETE"
    });
    return true;
  }
};

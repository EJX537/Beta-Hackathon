export type LeadStatus = "new" | "qualifying" | "warm" | "hot" | "converted" | "dead" | "meeting_booked";
export type MessageRole = "user" | "assistant";

export type Business = {
  id: string;
  name: string;
  description: string;
  phoneNumber: string;
  ownerEmail: string;
  slackWebhookUrl?: string;
  leadScoreThreshold: number;
  calendlyUrl?: string;
  humanName?: string;
  agentName: string;
  agentPrompt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type Lead = {
  id: string;
  businessId: string;
  phoneNumber: string;
  name?: string;
  email?: string;
  company?: string;
  role?: string;
  useCase?: string;
  budget?: string;
  timeline?: string;
  leadScore: number;
  status: LeadStatus;
  platform: "imessage" | "sms" | string;
  lastMessageAt?: string;
  followUpAt?: string;
  followUpSent: boolean;
  escalated: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type ConversationMessage = {
  id: string;
  leadId: string;
  businessId: string;
  role: MessageRole;
  content: string;
  timestamp: string;
  providerMessageId?: string;
};

export type ProductDoc = {
  id: string;
  businessId: string;
  filename: string;
  fileType: string;
  ragDocId?: string;
  status: "processing" | "ready" | "error";
  uploadedAt: string;
};

export type DashboardState = {
  businesses: Business[];
  leads: Lead[];
  conversations: ConversationMessage[];
  docs: ProductDoc[];
};

export type DebugEvent = {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  area: string;
  message: string;
  details?: Record<string, unknown>;
};

export type DebugDiagnostics = {
  server: {
    host: string;
    port: number;
    publicWebhookUrl: string | null;
    localInboundUrl: string;
  };
  store: string;
  photon: {
    hasApiKey: boolean;
    hasProjectId: boolean;
    hasProjectSecret: boolean;
    hasWebhookSecret: boolean;
    dryRun: boolean;
  };
  spectrum: {
    configured: boolean;
    connecting: boolean;
    connected: boolean;
    listening: boolean;
    startedAt?: string;
    lastEventAt?: string;
    lastError?: string;
    project?: {
      id?: string;
      name?: string;
      slug?: string;
    };
  };
  butterbase: {
    configured: boolean;
    appId: string | null;
  };
  businesses: Array<{
    id: string;
    name: string;
    phoneNumber?: string;
  }>;
  recentWebhookEvents: DebugEvent[];
  recentSpectrumEvents: DebugEvent[];
  likelyIssue: string | null;
};

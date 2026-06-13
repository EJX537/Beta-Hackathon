export type LeadStatus = "new" | "qualifying" | "warm" | "hot" | "converted" | "dead" | "meeting_booked";
export type MessageRole = "user" | "assistant";
export type MessagePlatform = "imessage" | "sms" | string;

export type Business = {
  id: string;
  name: string;
  description: string;
  phoneNumber: string;
  ownerEmail: string;
  slackWebhookUrl?: string;
  alertEmail?: string;
  leadScoreThreshold: number;
  calendlyUrl?: string;
  humanName?: string;
  agentName: string;
  agentPrompt?: string;
  createdAt: string;
  updatedAt: string;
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
  platform: MessagePlatform;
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
  providerMessageId?: string;
  role: MessageRole;
  content: string;
  timestamp: string;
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

export type ExtractedLeadFields = Partial<{
  name: string | null;
  email: string | null;
  company: string | null;
  role: string | null;
  use_case: string | null;
  budget: string | null;
  timeline: string | null;
}>;

export type AgentData = {
  extracted?: ExtractedLeadFields;
  score_delta?: number;
  status?: LeadStatus;
  escalate?: boolean;
  follow_up_needed?: boolean;
  summary?: string;
  book_meeting?: {
    startTime: string;
    endTime: string;
    timeZone?: string;
    attendeeEmail?: string;
  } | null;
};

export interface BookingRequest {
  startTime: string;
  endTime: string;
  timeZone?: string;
  summary?: string;
  attendeeEmail?: string;
  attendeeName?: string;
}

export interface BookingResult {
  success: boolean;
  event?: {
    id?: string;
    htmlLink?: string;
    hangoutLink?: string;
    start?: string;
    end?: string;
  };
  error?: string;
}

export type DashboardState = {
  businesses: Business[];
  leads: Lead[];
  conversations: ConversationMessage[];
  docs: ProductDoc[];
};

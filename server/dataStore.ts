import "./env";
import { butterbaseStore } from "./butterbaseStore";
import { store as memoryStore } from "./store";
import type { Business, ConversationMessage, DashboardState, Lead, ProductDoc } from "./types";

type MaybePromise<T> = T | Promise<T>;
type BusinessInput = Partial<Business> & Pick<Business, "name" | "phoneNumber" | "ownerEmail">;
type MessageInput = Omit<ConversationMessage, "id" | "timestamp"> & Partial<Pick<ConversationMessage, "id" | "timestamp">>;
type DocInput = Omit<ProductDoc, "id" | "uploadedAt"> & { content?: string };

type StoreAdapter = {
  getState(): MaybePromise<DashboardState>;
  findBusinessByPhone(phoneNumber: string): MaybePromise<Business | undefined>;
  getBusiness(id: string): MaybePromise<Business | undefined>;
  upsertBusiness(input: BusinessInput): MaybePromise<Business>;
  findLead(businessId: string, phoneNumber: string): MaybePromise<Lead | undefined>;
  getLead(id: string): MaybePromise<Lead | undefined>;
  upsertLead(businessId: string, phoneNumber: string, platform: string): MaybePromise<Lead>;
  updateLead(id: string, patch: Partial<Lead>): MaybePromise<Lead | undefined>;
  addConversation(message: MessageInput): MaybePromise<ConversationMessage>;
  getConversationForLead(leadId: string, limit?: number): MaybePromise<ConversationMessage[]>;
  markProviderMessageProcessed(providerMessageId: string): MaybePromise<boolean>;
  addDoc(doc: DocInput): MaybePromise<ProductDoc>;
  deleteDoc(id: string): MaybePromise<boolean>;
};

let preferButterbase = butterbaseStore.enabled();
let fallbackLogged = false;

function activeAdapter(): StoreAdapter {
  return preferButterbase ? butterbaseStore : memoryStore;
}

function logFallback(operation: string, error: unknown) {
  if (fallbackLogged) return;
  fallbackLogged = true;
  console.warn(
    `Butterbase store failed during ${operation}; falling back to in-memory demo store.`,
    error instanceof Error ? error.message : error
  );
}

async function call<T>(operation: keyof StoreAdapter, args: unknown[]): Promise<T> {
  const adapter = activeAdapter();
  try {
    return (await (adapter[operation] as (...values: unknown[]) => MaybePromise<T>)(...args)) as T;
  } catch (error) {
    if (!preferButterbase) throw error;
    logFallback(String(operation), error);
    preferButterbase = false;
    return (await (memoryStore[operation] as (...values: unknown[]) => MaybePromise<T>)(...args)) as T;
  }
}

export function getStoreMode() {
  return {
    mode: preferButterbase ? "butterbase" : "memory",
    butterbaseConfigured: butterbaseStore.enabled()
  };
}

export const store: StoreAdapter = {
  getState: () => call("getState", []),
  findBusinessByPhone: (phoneNumber) => call("findBusinessByPhone", [phoneNumber]),
  getBusiness: (id) => call("getBusiness", [id]),
  upsertBusiness: (input) => call("upsertBusiness", [input]),
  findLead: (businessId, phoneNumber) => call("findLead", [businessId, phoneNumber]),
  getLead: (id) => call("getLead", [id]),
  upsertLead: (businessId, phoneNumber, platform) => call("upsertLead", [businessId, phoneNumber, platform]),
  updateLead: (id, patch) => call("updateLead", [id, patch]),
  addConversation: (message) => call("addConversation", [message]),
  getConversationForLead: (leadId, limit) => call("getConversationForLead", [leadId, limit]),
  markProviderMessageProcessed: (providerMessageId) => call("markProviderMessageProcessed", [providerMessageId]),
  addDoc: (doc) => call("addDoc", [doc]),
  deleteDoc: (id) => call("deleteDoc", [id])
};

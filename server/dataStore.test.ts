import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock env so no Butterbase env vars are available — forces in-memory store
vi.mock("./env", () => ({}));

describe("DataStore", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("uses memory store when Butterbase API key is missing", async () => {
    const { store, getStoreMode } = await import("./dataStore");
    const mode = getStoreMode();
    expect(mode.mode).toBe("memory");
  });

  it("reports butterbase configured status", async () => {
    const { getStoreMode } = await import("./dataStore");
    const mode = getStoreMode();
    expect(mode).toHaveProperty("mode");
    expect(mode).toHaveProperty("butterbaseConfigured");
    expect(typeof mode.butterbaseConfigured).toBe("boolean");
  });

  it("upserts and retrieves a business", async () => {
    const { store } = await import("./dataStore");
    const biz = await store.upsertBusiness({
      name: "TestCo",
      phoneNumber: "+15550102030",
      ownerEmail: "owner@testco.com",
    });
    expect(biz.id).toBeDefined();
    expect(biz.name).toBe("TestCo");

    const found = await store.findBusinessByPhone("+15550102030");
    expect(found).toBeDefined();
    expect(found!.name).toBe("TestCo");
  });

  it("upserts and retrieves a lead", async () => {
    const { store } = await import("./dataStore");
    const biz = await store.upsertBusiness({
      name: "LeadTest",
      phoneNumber: "+15550102031",
      ownerEmail: "owner@leadt.com",
    });
    const lead = await store.upsertLead(biz.id, "+15551234567", "sms");
    expect(lead.id).toBeDefined();
    expect(lead.status).toBe("new");
    expect(lead.leadScore).toBe(0);

    const found = await store.findLead(biz.id, "+15551234567");
    expect(found).toBeDefined();
  });

  it("finds the same lead on re-upsert", async () => {
    const { store } = await import("./dataStore");
    const biz = await store.upsertBusiness({
      name: "DedupTest",
      phoneNumber: "+15550102032",
      ownerEmail: "owner@dedup.com",
    });
    const lead1 = await store.upsertLead(biz.id, "+15559876543", "sms");
    const lead2 = await store.upsertLead(biz.id, "+15559876543", "imessage");
    expect(lead1.id).toBe(lead2.id);
  });

  it("updates a lead and returns updated fields", async () => {
    const { store } = await import("./dataStore");
    const biz = await store.upsertBusiness({
      name: "UpdateTest",
      phoneNumber: "+15550102033",
      ownerEmail: "owner@upd.com",
    });
    const lead = await store.upsertLead(biz.id, "+15551111111", "sms");
    const updated = await store.updateLead(lead.id, { name: "Alice", leadScore: 75, status: "hot" });
    expect(updated).toBeDefined();
    expect(updated!.name).toBe("Alice");
    expect(updated!.leadScore).toBe(75);
    expect(updated!.status).toBe("hot");
  });

  it("adds and retrieves conversation messages", async () => {
    const { store } = await import("./dataStore");
    const biz = await store.upsertBusiness({
      name: "ConvTest",
      phoneNumber: "+15550102034",
      ownerEmail: "owner@conv.com",
    });
    const lead = await store.upsertLead(biz.id, "+15552222222", "sms");

    await store.addConversation({ leadId: lead.id, businessId: biz.id, role: "user", content: "Hello" });
    await store.addConversation({ leadId: lead.id, businessId: biz.id, role: "assistant", content: "Hi!" });

    const history = await store.getConversationForLead(lead.id);
    expect(history).toHaveLength(2);
    expect(history[0].content).toBe("Hello");
    expect(history[1].content).toBe("Hi!");
  });

  it("deduplicates provider messages", async () => {
    const { store } = await import("./dataStore");
    const first = await store.markProviderMessageProcessed("msg-1");
    expect(first).toBe(true);
    const second = await store.markProviderMessageProcessed("msg-1");
    expect(second).toBe(false);
  });

  it("gets state with businesses, leads, conversations", async () => {
    const { store } = await import("./dataStore");
    const state = await store.getState();
    expect(state).toHaveProperty("businesses");
    expect(state).toHaveProperty("leads");
    expect(state).toHaveProperty("conversations");
    expect(state).toHaveProperty("docs");
    expect(Array.isArray(state.businesses)).toBe(true);
  });

  it("adds and deletes docs", async () => {
    const { store } = await import("./dataStore");
    const biz = await store.upsertBusiness({
      name: "DocTest",
      phoneNumber: "+15550102035",
      ownerEmail: "owner@doc.com",
    });
    const doc = await store.addDoc({ businessId: biz.id, filename: "test.pdf", fileType: "pdf", status: "ready" });
    expect(doc.id).toBeDefined();
    expect(doc.status).toBeDefined();

    const deleted = await store.deleteDoc(doc.id);
    expect(deleted).toBe(true);
  });
});

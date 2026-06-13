import { describe, it, expect, beforeEach } from "vitest";
import { debugLog, getDebugEvents, clearDebugEvents, maskPhone } from "./debugLog";

describe("debugLog", () => {
  beforeEach(() => {
    clearDebugEvents();
  });

  it("adds an event and returns it", () => {
    const event = debugLog("info", "test", "Hello world");
    expect(event).toBeDefined();
    expect(event.id).toBeDefined();
    expect(event.level).toBe("info");
    expect(event.area).toBe("test");
    expect(event.message).toBe("Hello world");
    expect(event.timestamp).toBeDefined();
  });

  it("stores events in order (newest first)", () => {
    debugLog("info", "area1", "first");
    debugLog("warn", "area2", "second");
    const events = getDebugEvents();
    expect(events).toHaveLength(2);
    expect(events[0].message).toBe("second");
    expect(events[1].message).toBe("first");
  });

  it("stores details when provided", () => {
    const event = debugLog("info", "test", "with details", { label: "value", count: 42 });
    expect(event.details).toBeDefined();
    expect(event.details!.label).toBe("value");
    expect(event.details!.count).toBe(42);
  });

  it("enforces buffer size limit of 200 events", () => {
    for (let i = 0; i < 250; i++) {
      debugLog("info", "test", `event-${i}`);
    }
    const events = getDebugEvents();
    expect(events.length).toBeLessThanOrEqual(200);
    // Should have the most recent 200 events
    expect(events[0].message).toBe("event-249");
  });

  it("sanitizes sensitive keys in details", () => {
    const event = debugLog("info", "auth", "sensitive", {
      apiKey: "sk-secret-12345",
      token: "abc123",
      password: "hunter2",
      safe_field: "this is fine",
    });
    expect(event.details!.apiKey).toBe("[redacted]");
    expect(event.details!.token).toBe("[redacted]");
    expect(event.details!.password).toBe("[redacted]");
    expect(event.details!.safe_field).toBe("this is fine");
  });

  it("sanitizes long token-like strings", () => {
    const event = debugLog("info", "auth", "token check", {
      value: "abcdefghijklmnopqrstuvwxyz12345",
    });
    expect(event.details!.value).toBe("[redacted]");
  });

  it("does not sanitize app_ prefixed strings", () => {
    const event = debugLog("info", "auth", "app id", {
      value: "app_abcdefghijklmnopqrstuvwxyz123",
    });
    expect(event.details!.value).toBe("app_abcdefghijklmnopqrstuvwxyz123");
  });

  it("masks phone numbers in from/to fields", () => {
    const event = debugLog("info", "sms", "incoming", {
      from: "+15551234567",
      to: "+15559876543",
    });
    expect(event.details!.from).toContain("***");
    expect(event.details!.to).toContain("***");
  });

  it("masks phone-like keys", () => {
    const event = debugLog("info", "sms", "phone check", {
      phoneNumber: "+15551234567",
      phone: "+15551234567",
    });
    expect(event.details!.phoneNumber).toContain("***");
    expect(event.details!.phone).toContain("***");
  });
});

describe("clearDebugEvents", () => {
  it("clears all stored events", () => {
    debugLog("info", "test", "to clear");
    clearDebugEvents();
    expect(getDebugEvents()).toHaveLength(0);
  });
});

describe("maskPhone", () => {
  it("masks a full phone number", () => {
    const masked = maskPhone("+15551234567");
    expect(masked).toContain("***");
    expect(masked).toContain("4567");
    expect(masked).not.toContain("555123");
  });

  it("returns undefined for undefined input", () => {
    expect(maskPhone(undefined)).toBeUndefined();
  });

  it("returns **** for very short digit count", () => {
    expect(maskPhone("+12")).toBe("****");
  });
});

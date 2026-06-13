import type { Business, DashboardState, DebugDiagnostics, DebugEvent, Lead } from "./types";

export async function getState(): Promise<DashboardState> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("/api/state", { signal: controller.signal });
    if (!response.ok) throw new Error("Failed to load dashboard state");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function getDebugDiagnostics(): Promise<DebugDiagnostics> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("/api/debug/diagnostics", { signal: controller.signal });
    if (!response.ok) throw new Error("Failed to load debug diagnostics");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function getDebugEvents(): Promise<{ events: DebugEvent[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("/api/debug/events", { signal: controller.signal });
    if (!response.ok) throw new Error("Failed to load debug events");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function clearDebugEvents() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("/api/debug/events", { method: "DELETE", signal: controller.signal });
    if (!response.ok) throw new Error("Failed to clear debug events");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function createBusiness(data: Record<string, unknown>): Promise<Business> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch("/api/businesses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Failed to create business" }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return (await res.json()).business;
  } finally {
    clearTimeout(timeout);
  }
}

export async function updateBusiness(id: string, patch: Partial<Business>) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`/api/businesses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Failed to update business");
    return response.json() as Promise<Business>;
  } finally {
    clearTimeout(timeout);
  }
}

export async function updateLead(id: string, patch: Partial<Lead>) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Failed to update lead");
    return response.json() as Promise<Lead>;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendManualReply(leadId: string, content: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`/api/leads/${leadId}/conversation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Failed to send manual reply");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function bookMeeting(
  leadId: string,
  data: {
    startTime: string;
    endTime: string;
    timeZone?: string;
    summary?: string;
    attendeeEmail?: string;
    attendeeName?: string;
  }
): Promise<{ success: boolean; event?: any; error?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`/api/leads/${leadId}/book-meeting`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: controller.signal,
    });
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function getCalendarStatus(): Promise<{ configured: boolean; calendarId: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch("/api/calendar/status", { signal: controller.signal });
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function addDemoDoc(businessId: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`/api/businesses/${businessId}/docs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: "cloudsync-one-pager.txt",
        fileType: "txt",
        content: [
          "CloudSync is a secure B2B file sync platform for engineering teams.",
          "It keeps release assets, specs, security packets, and customer files synchronized next to developer workflows without storing bulky files in Git.",
          "Core features include role-based access, audit history, version-aware sync, and handoff workflows across engineering, product, security, and customer teams.",
          "Typical buyers are seed to Series B engineering teams preparing for security reviews, customer audits, or faster release coordination."
        ].join("\n")
      }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Failed to add doc");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

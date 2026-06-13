import type { Business, DashboardState, DebugDiagnostics, DebugEvent, Lead } from "./types";

const BASE = "";

// Auth helpers
export function getAuthToken(): string | null {
  return localStorage.getItem("textrep_token");
}

export function clearAuthToken(): void {
  localStorage.removeItem("textrep_token");
}

async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (!headers["Content-Type"] && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  return fetch(url, { ...options, headers });
}

export async function login(email: string, password: string): Promise<string> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed");
  return data.access_token || data.token;
}

export async function signup(email: string, password: string): Promise<void> {
  const res = await fetch("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Signup failed");
}

export async function verifyEmail(email: string, code: string): Promise<void> {
  const res = await fetch("/api/auth/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: "Verification failed" }));
    throw new Error(data.error || "Verification failed");
  }
}

export async function logout(): Promise<void> {
  const token = getAuthToken();
  if (token) {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
  clearAuthToken();
}

export async function checkAuth(): Promise<boolean> {
  const token = getAuthToken();
  if (!token) return false;
  try {
    const res = await authFetch("/api/auth/me");
    return res.ok;
  } catch {
    return false;
  }
}

export async function getState(): Promise<DashboardState> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await authFetch("/api/state", { signal: controller.signal });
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
    const response = await authFetch("/api/debug/diagnostics", { signal: controller.signal });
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
    const response = await authFetch("/api/debug/events", { signal: controller.signal });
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
    const response = await authFetch("/api/debug/events", { method: "DELETE", signal: controller.signal });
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
    const res = await authFetch("/api/businesses", {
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
    const response = await authFetch(`/api/businesses/${id}`, {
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
    const response = await authFetch(`/api/leads/${id}`, {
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
    const response = await authFetch(`/api/leads/${leadId}/conversation`, {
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
    const res = await authFetch(`/api/leads/${leadId}/book-meeting`, {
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
    const res = await authFetch("/api/calendar/status", { signal: controller.signal });
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function uploadDoc(businessId: string, file: File) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const form = new FormData();
    form.append("file", file);
    const response = await authFetch(`/api/businesses/${businessId}/docs`, {
      method: "POST",
      body: form,
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Failed to upload doc");
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

import "./env";

// We use raw JWT + fetch instead of googleapis/google-auth-library
// because those packages had auth compatibility issues with Bun.
// This is simpler, more reliable, and works identically.

const SCOPES = "https://www.googleapis.com/auth/calendar";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
}

function loadKey(): ServiceAccountKey | null {
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;
  if (keyPath) {
    try {
      const fs = require("fs");
      return JSON.parse(fs.readFileSync(keyPath, "utf-8"));
    } catch {
      return null;
    }
  }

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY;
  if (email && key) {
    return {
      client_email: email,
      private_key: key.replace(/\\n/g, "\n"),
    };
  }

  return null;
}

async function getAccessToken(): Promise<string | null> {
  const sa = loadKey();
  if (!sa) return null;

  const { sign } = await import("jsonwebtoken");

  const now = Math.floor(Date.now() / 1000);
  const jwt = sign(
    {
      iss: sa.client_email,
      scope: SCOPES,
      aud: TOKEN_URL,
      exp: now + 3600,
      iat: now,
    },
    sa.private_key,
    { algorithm: "RS256" }
  );

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });

  if (!res.ok) return null;

  const data = (await res.json()) as { access_token?: string };
  return data.access_token || null;
}

export function isCalendarConfigured(): boolean {
  return !!(
    process.env.GOOGLE_CALENDAR_ID &&
    (process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH ||
      (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY))
  );
}

export function getCalendarStatus() {
  return {
    configured: isCalendarConfigured(),
    calendarId: process.env.GOOGLE_CALENDAR_ID || null,
  };
}

export interface CreateEventInput {
  summary: string;
  description?: string;
  startTime: string; // RFC 3339, e.g. "2026-06-14T14:00:00"
  endTime: string; // RFC 3339
  timeZone?: string;
  attendeeEmail?: string;
}

export async function createCalendarEvent(input: CreateEventInput) {
  const token = await getAccessToken();
  if (!token) {
    return { success: false as const, error: "Google Calendar not configured or auth failed" };
  }

  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId) {
    return { success: false as const, error: "GOOGLE_CALENDAR_ID not set" };
  }

  try {
    const body: Record<string, unknown> = {
      summary: input.summary,
      description: input.description || "",
      start: {
        dateTime: input.startTime,
        timeZone: input.timeZone || "America/New_York",
      },
      end: {
        dateTime: input.endTime,
        timeZone: input.timeZone || "America/New_York",
      },
    };

    const res = await fetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );

    // Rate limit handling: if 403 with rate limit, return a clear message
    if (res.status === 403) {
      const errData = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      const msg = errData.error?.message || "Forbidden";
      if (msg.includes("rate")) {
        return { success: false as const, error: "Calendar API rate limited. Try again in a minute." };
      }
      return { success: false as const, error: msg };
    }

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      return { success: false as const, error: errData.error?.message || `HTTP ${res.status}` };
    }

    const data = (await res.json()) as {
      id?: string;
      htmlLink?: string;
      hangoutLink?: string;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
    };

    return {
      success: true as const,
      event: {
        id: data.id,
        htmlLink: data.htmlLink,
        hangoutLink: data.hangoutLink,
        start: data.start?.dateTime,
        end: data.end?.dateTime,
      },
    };
  } catch (error: any) {
    return { success: false as const, error: error?.message || "Unknown error" };
  }
}

type DebugLevel = "info" | "warn" | "error";

export type DebugEvent = {
  id: string;
  timestamp: string;
  level: DebugLevel;
  area: string;
  message: string;
  details?: Record<string, unknown>;
};

const events: DebugEvent[] = [];
const maxEvents = 200;

export function maskPhone(value?: string) {
  if (!value) return undefined;
  const digits = value.replace(/\D/g, "");
  if (digits.length <= 4) return "****";
  return `${value.startsWith("+") ? "+" : ""}***${digits.slice(-4)}`;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    if (/^[A-Za-z0-9_-]{20,}$/.test(value) && !value.startsWith("app_")) return "[redacted]";
    return value;
  }
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => {
        if (/(secret|token|key|authorization|password)/i.test(key)) return [key, "[redacted]"];
        if (/phone/i.test(key) || key === "from" || key === "to") return [key, maskPhone(String(item))];
        return [key, sanitizeValue(item)];
      })
    );
  }
  return value;
}

export function debugLog(level: DebugLevel, area: string, message: string, details?: Record<string, unknown>) {
  const event: DebugEvent = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    level,
    area,
    message,
    details: details ? (sanitizeValue(details) as Record<string, unknown>) : undefined
  };

  events.unshift(event);
  events.splice(maxEvents);

  const log = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  log(`[${event.timestamp}] [${area}] ${message}`, event.details || "");
  return event;
}

export function getDebugEvents() {
  return events;
}

export function clearDebugEvents() {
  events.length = 0;
}

import "./env";

function getWsUrl(): string {
  const key = Bun.env.BUTTERBASE_API_KEY;
  const appId = Bun.env.BUTTERBASE_APP_ID || "app_zi65sn0a4kmb";
  if (!key) throw new Error("Missing BUTTERBASE_API_KEY");
  return `wss://api.butterbase.ai/v1/${appId}/realtime?token=${encodeURIComponent(key)}`;
}
const RECONNECT_DELAY = 5000;
const SUBSCRIBED_TABLES = ["businesses", "leads", "conversations", "docs"];

interface ButterbaseChangeEvent {
  type: "change";
  table: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  record: Record<string, unknown>;
  old_record: Record<string, unknown> | null;
  timestamp: string;
}

interface SSEClient {
  id: string;
  write: (data: string) => void;
  close: () => void;
}

const sseClients = new Set<SSEClient>();
let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isConnected = false;

function connect(): void {
  if (ws) return;

  try {
    ws = new WebSocket(getWsUrl());

    ws.onopen = () => {
      isConnected = true;
      console.log("[realtime] Connected to Butterbase");

      for (const table of SUBSCRIBED_TABLES) {
        ws!.send(JSON.stringify({ type: "subscribe", table }));
        console.log(`[realtime] Subscribed to ${table}`);
      }
    };

    ws.onmessage = (event: MessageEvent) => {
      try {
        const msg = JSON.parse(event.data as string);
        if (msg.type === "change") {
          broadcast(msg as ButterbaseChangeEvent);
        }
      } catch {
        // skip malformed messages
      }
    };

    ws.onclose = () => {
      isConnected = false;
      ws = null;
      console.log("[realtime] Disconnected, reconnecting in 5s...");
      reconnectTimer = setTimeout(connect, RECONNECT_DELAY);
    };

    ws.onerror = (err: Event) => {
      console.error("[realtime] WebSocket error:", err);
      ws?.close();
    };
  } catch (err) {
    console.error("[realtime] Connection failed:", err);
    reconnectTimer = setTimeout(connect, RECONNECT_DELAY);
  }
}

function broadcast(event: ButterbaseChangeEvent): void {
  const payload = JSON.stringify(event);
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

export function addSSEClient(client: SSEClient): void {
  sseClients.add(client);
  // Send initial connected event so the frontend knows it's live
  client.write(JSON.stringify({ type: "connected" }));

  // Start the Butterbase WebSocket connection if not already running
  if (!isConnected && !ws) {
    connect();
  }
}

export function removeSSEClient(client: SSEClient): void {
  sseClients.delete(client);
}

export function getSSEClientCount(): number {
  return sseClients.size;
}

/** Directly push a change event to all connected dashboard clients.
 *  This bypasses the Butterbase real-time round-trip for immediate updates. */
export function notifyClients() {
  const count = sseClients.size;
  console.log(`[realtime] notifyClients: pushing change to ${count} connected client(s)`);
  const payload = JSON.stringify({ type: "change", table: "manual", op: "UPDATE", record: {}, old_record: null, timestamp: new Date().toISOString() });
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

export function shutdown(): void {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (ws) {
    ws.close();
    ws = null;
  }
  for (const client of sseClients) {
    try {
      client.close();
    } catch {
      // ignore close errors
    }
  }
  sseClients.clear();
}

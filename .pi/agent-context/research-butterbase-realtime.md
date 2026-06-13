# Butterbase Realtime API — Research Brief

## Overview

Butterbase provides real-time data change notifications via **WebSocket connections**. When enabled on a table, any INSERT, UPDATE, or DELETE is broadcast to connected clients. Uses PostgreSQL LISTEN/NOTIFY under the hood.

---

## 1. Enabling Realtime

Realtime must be **explicitly enabled per table**. This is done via the MCP tool `configure_realtime` (or via the `/mcp` HTTP endpoint with an API key).

**MCP Tool:**
```
configure_realtime({ app_id: "app_abc123", tables: ["messages", "notifications"] })
```

This installs database triggers that capture changes and broadcast them via pg_notify.

**REST equivalent:** The MCP surface is available over HTTP at:
- `POST /mcp` — Streamable HTTP MCP session (Authorization: Bearer {platform_api_key})
- MCP tools like `configure_realtime` and `get_realtime_config` are available there

No dedicated REST endpoint like `PATCH /v1/{app_id}/realtime` is documented — the `/mcp` proxy is the intended path.

---

## 2. WebSocket Endpoint

**Endpoint:**
```
wss://api.butterbase.ai/v1/{app_id}/realtime
```

Protocol: **WebSocket** (not SSE). Plain text JSON messages over a persistent WebSocket connection.

---

## 3. Authentication (3 methods)

| Auth method | Role | What they see |
|---|---|---|
| **End-user JWT** (as query param) | `butterbase_user` | RLS-enforced — only rows user can SELECT |
| **API key** (`bb_sk_...`) | `butterbase_service` | All changes (bypasses RLS) |
| **No auth** | `butterbase_anon` | Only public data (RLS policies still apply) |

**Browser clients (recommended):** Pass token as query parameter:
```
wss://api.butterbase.ai/v1/app_abc123/realtime?token=eyJhbG...
```

**Node.js / server-side:** Use Authorization header:
```js
const ws = new WebSocket('wss://api.butterbase.ai/v1/app_abc123/realtime', {
  headers: { Authorization: 'Bearer <jwt>' }
});
```

App access mode controls whether anonymous connections are accepted at all:
- `public` (default) — anonymous allowed
- `authenticated` — anonymous rejected with 401

---

## 4. Client Protocol (JSON messages)

### Client → Server

**Subscribe to a table:**
```json
{"type": "subscribe", "table": "messages"}
```

**Subscribe with filter (column equality):**
```json
{"type": "subscribe", "table": "messages", "filter": {"channel_id": "abc"}}
```

**Unsubscribe:**
```json
{"type": "unsubscribe", "table": "messages"}
```

**Presence tracking (opt-in):**
```json
{"type": "presence_track", "metadata": {"name": "Alice", "cursor": {"x": 10, "y": 20}}}
{"type": "presence_update", "metadata": {"cursor": {"x": 50, "y": 60}}}
```

**Custom events (for WebSocket-triggered functions):**
```json
{"type": "event", "event": "chat_message", "payload": {"text": "hello"}}
```

### Server → Client

**Connection established:**
```json
{"type": "connected", "app_id": "app_abc123", "role": "butterbase_user"}
```

**Subscription confirmed:**
```json
{"type": "subscribed", "table": "messages"}
```

**Data change (INSERT / UPDATE / DELETE):**
```json
{"type": "change", "table": "messages", "op": "INSERT", "record": {...}, "old_record": null, "timestamp": "..."}
{"type": "change", "table": "messages", "op": "UPDATE", "record": {...}, "old_record": {...}, "timestamp": "..."}
{"type": "change", "table": "messages", "op": "DELETE", "record": null, "old_record": {...}, "timestamp": "..."}
```

**Heartbeat:**
```json
{"type": "heartbeat", "timestamp": "..."}
```

**Error:**
```json
{"type": "error", "message": "..."}
```

**Presence events:**
```json
{"type": "presence_state", "clients": [{"client_id": "...", "user_id": "...", "metadata": {...}}]}
{"type": "presence_join", "client_id": "...", "user_id": "...", "metadata": {...}}
{"type": "presence_update", "client_id": "...", "metadata": {...}}
{"type": "presence_leave", "client_id": "...", "user_id": "..."}
```

**Function response (from WebSocket-triggered functions):**
```json
{"type": "event_response", "event": "chat_message", "data": {"echo": {"text": "hello"}}}
```

---

## 5. Subscription Filters

Only exact column equality is supported:
```json
{"type": "subscribe", "table": "messages", "filter": {"channel_id": "abc"}}
```

No range queries, OR conditions, or compound filters documented.

---

## 6. Browser Example

```js
const token = 'eyJhbG...'; // end-user JWT
const ws = new WebSocket(`wss://api.butterbase.ai/v1/app_abc123/realtime?token=${token}`);

ws.onopen = () => {
  ws.send(JSON.stringify({ type: 'subscribe', table: 'messages' }));
};

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.type === 'change') {
    console.log(msg.op, msg.table, msg.record);
  }
};
```

---

## 7. Row-Level Security

Realtime respects RLS:
- `butterbase_user` — only receives changes for rows they can SELECT (same policy as the Data API)
- `butterbase_service` (API key) — receives all changes, bypasses RLS
- `butterbase_anon` — receives changes based on anon policies

---

## 8. Limitations

- **Tables must exist** before enabling realtime
- **Full row sent** on each change (no column filtering yet)
- **Events during reconnection** may be lost — clients should re-fetch state on reconnect
- **Filters** are simple column equality only
- **Presence** is in-memory — resets on server restart

---

## 9. Summary for Implementation

| Aspect | Value |
|---|---|
| **Endpoint** | `wss://api.butterbase.ai/v1/{app_id}/realtime` |
| **Protocol** | WebSocket (plain JSON text frames) |
| **Auth (browser)** | Query param: `?token=<jwt>` |
| **Auth (server)** | `Authorization: Bearer <jwt-or-api-key>` header |
| **Subscribe msg** | `{"type":"subscribe","table":"<name>","filter":{...}}` |
| **Change msg** | `{"type":"change","table":"<name>","op":"INSERT|UPDATE|DELETE","record":{...},"old_record":{...},"timestamp":"..."}` |
| **Enable realtime** | MCP tool `configure_realtime({app_id, tables: [...]})` or via `/mcp` HTTP endpoint |
| **Heartbeat** | Server sends `{"type":"heartbeat","timestamp":"..."}` periodically |

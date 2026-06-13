import "./env";
import { checkFollowUps, processInboundMessage } from "./agent";
import { createCalendarEvent, getCalendarStatus } from "./calendar";
import { getStoreMode, store } from "./dataStore";
import { ingestProductDoc } from "./butterbase";
import { sendPhotonMessage } from "./photon";
import { clearDebugEvents, debugLog, getDebugEvents, maskPhone } from "./debugLog";
import { getSpectrumStatus } from "./spectrumClient";
import { startSpectrumListener } from "./spectrumListener";
import { addSSEClient, notifyClients, removeSSEClient, shutdown as realtimeShutdown } from "./realtime";
import { authGuard, handleSignup, handleLogin, handleLogout, handleVerifyEmail } from "./auth";
import { readFileSync, existsSync } from "fs";
import { join, resolve } from "path";

const port = Number(Bun.env.PORT || 3100);
const hostname = Bun.env.HOST || "127.0.0.1";

function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Photon-Signature",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      ...init?.headers
    }
  });
}

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyPhotonSignature(signature: string | null, rawBody: string) {
  const secret = Bun.env.PHOTON_WEBHOOK_SECRET || Bun.env.PHOTON_PROJECT_SECRET || Bun.env.PROJECT_SECRET;
  if (!secret) return true;
  if (!signature) return false;
  const expected = await hmacHex(secret, rawBody);
  return signature.length === expected.length && signature === expected;
}

function providerMessageId(payload: Record<string, unknown>, rawBody: string) {
  const explicit = payload.id || payload.message_id || payload.messageId || payload.event_id || payload.eventId;
  if (typeof explicit === "string" && explicit.length > 0) return explicit;
  return `hash_${new Bun.CryptoHasher("sha256").update(rawBody).digest("hex")}`;
}

Bun.serve({
  port,
  hostname,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return json({});

    // Auth routes (no auth required)
    if (url.pathname === "/api/auth/signup" && req.method === "POST") {
      try {
        const result = await handleSignup(await req.json());
        return json(result, { status: 201 });
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Signup failed" }, { status: 400 });
      }
    }

    if (url.pathname === "/api/auth/login" && req.method === "POST") {
      try {
        const result = await handleLogin(await req.json());
        return json(result);
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Login failed" }, { status: 401 });
      }
    }

    if (url.pathname === "/api/auth/logout" && req.method === "POST") {
      await handleLogout(req.headers.get("Authorization"));
      return json({ ok: true });
    }

    if (url.pathname === "/api/auth/me" && req.method === "GET") {
      const session = await authGuard(req);
      if (!session) return json({ error: "Unauthorized" }, { status: 401 });
      return json({ user: session.user });
    }

    if (url.pathname === "/api/auth/verify-email" && req.method === "POST") {
      try {
        const result = await handleVerifyEmail(await req.json());
        return json(result);
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Verification failed" }, { status: 400 });
      }
    }

    // SSE endpoint for real-time push updates
    if (url.pathname === "/api/events" && req.method === "GET") {
      const id = crypto.randomUUID();

      const stream = new ReadableStream({
        start(controller) {
          const client = {
            id,
            write(data: string) {
              try {
                controller.enqueue(new TextEncoder().encode(`event: message\ndata: ${data}\n\n`));
              } catch {
                // stream closed
              }
            },
            close() {
              try {
                controller.close();
              } catch {
                // already closed
              }
            },
          };

          // Send initial connected event
          try {
            controller.enqueue(new TextEncoder().encode(`event: connected\ndata: {"type":"connected"}\n\n`));
          } catch {
            // client already disconnected
          }

          addSSEClient(client);

          // Remove client on disconnect
          req.signal.addEventListener("abort", () => {
            removeSSEClient(client);
          });
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    if (url.pathname === "/health") {
      return json({ ok: true, service: "textrep-api", store: getStoreMode() });
    }

    // Auth guard for all remaining /api/ routes
    if (url.pathname.startsWith("/api/")) {
      const session = await authGuard(req);
      if (!session) {
        return json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    if (url.pathname === "/api/debug/events" && req.method === "GET") {
      return json({ events: getDebugEvents() });
    }

    if (url.pathname === "/api/debug/events" && req.method === "DELETE") {
      clearDebugEvents();
      debugLog("info", "debug", "Debug log cleared");
      return json({ cleared: true });
    }

    if (url.pathname === "/api/debug/diagnostics" && req.method === "GET") {
      const state = await store.getState();
      const webhookEvents = getDebugEvents().filter((event) => event.area.startsWith("webhook"));
      const spectrumEvents = getDebugEvents().filter((event) => event.area.startsWith("spectrum"));
      const spectrum = getSpectrumStatus();
      const likelyIssue = (() => {
        if (spectrum.lastError) return `Spectrum listener error: ${spectrum.lastError}`;
        if (spectrum.configured && !spectrum.listening) return "Spectrum credentials are configured, but the listener is not active yet. Restart the API server and watch the debug log.";
        if (spectrum.configured && spectrumEvents.length === 0 && webhookEvents.length === 0) {
          return "No inbound Spectrum or webhook events have reached this backend yet. For local iMessage demos, keep the API process running so the Spectrum message stream stays connected.";
        }
        if (!spectrum.configured && webhookEvents.length === 0) {
          return "No inbound events have reached this backend yet. Set PROJECT_ID/PROJECT_SECRET for local Spectrum streaming, or point Photon to a public HTTPS URL ending in /webhook/inbound.";
        }
        return null;
      })();
      return json({
        server: {
          host: hostname,
          port,
          publicWebhookUrl: Bun.env.PUBLIC_WEBHOOK_URL || Bun.env.WEBHOOK_URL || null,
          localInboundUrl: `http://${hostname}:${port}/webhook/inbound`
        },
        store: getStoreMode(),
        photon: {
          hasApiKey: Boolean(Bun.env.PHOTON_API_KEY),
          hasProjectId: Boolean(Bun.env.PHOTON_PROJECT_ID || Bun.env.PROJECT_ID),
          hasProjectSecret: Boolean(Bun.env.PHOTON_PROJECT_SECRET || Bun.env.PROJECT_SECRET),
          hasWebhookSecret: Boolean(Bun.env.PHOTON_WEBHOOK_SECRET || Bun.env.PHOTON_PROJECT_SECRET || Bun.env.PROJECT_SECRET),
          dryRun: Bun.env.PHOTON_DRY_RUN === "1" || Bun.env.PHOTON_DRY_RUN === "true"
        },
        spectrum,
        butterbase: {
          configured: Boolean(Bun.env.BUTTERBASE_API_KEY && Bun.env.BUTTERBASE_APP_ID),
          appId: Bun.env.BUTTERBASE_APP_ID || null
        },
        businesses: state.businesses.map((business) => ({
          id: business.id,
          name: business.name,
          phoneNumber: maskPhone(business.phoneNumber)
        })),
        recentWebhookEvents: webhookEvents.slice(0, 5),
        recentSpectrumEvents: spectrumEvents.slice(0, 5),
        likelyIssue
      });
    }

    if (url.pathname === "/api/state" && req.method === "GET") {
      return json(await store.getState());
    }

    if (url.pathname === "/api/businesses" && req.method === "POST") {
      try {
        const business = await store.upsertBusiness(await req.json());
        return json({ business }, { status: 201 });
      } catch (error) {
        console.error("POST /api/businesses error", error);
        return json({ error: "Internal server error" }, { status: 500 });
      }
    }

    const businessMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)$/);
    if (businessMatch && req.method === "GET") {
      const business = await store.getBusiness(businessMatch[1]);
      return business ? json(business) : json({ error: "Not found" }, { status: 404 });
    }

    if (businessMatch && req.method === "PATCH") {
      const business = await store.getBusiness(businessMatch[1]);
      if (!business) return json({ error: "Not found" }, { status: 404 });
      return json(await store.upsertBusiness({ ...business, ...(await req.json()) }));
    }

    const businessLeadsMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)\/leads$/);
    if (businessLeadsMatch && req.method === "GET") {
      const state = await store.getState();
      return json(state.leads.filter((lead) => lead.businessId === businessLeadsMatch[1]));
    }

    const leadMatch = url.pathname.match(/^\/api\/leads\/([^/]+)$/);
    if (leadMatch && req.method === "GET") {
      const lead = await store.getLead(leadMatch[1]);
      if (!lead) return json({ error: "Not found" }, { status: 404 });
      return json({ lead, conversation: await store.getConversationForLead(lead.id) });
    }

    if (leadMatch && req.method === "PATCH") {
      const lead = await store.updateLead(leadMatch[1], await req.json());
      return lead ? json(lead) : json({ error: "Not found" }, { status: 404 });
    }

    const leadConversationMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/conversation$/);
    if (leadConversationMatch && req.method === "GET") {
      const lead = await store.getLead(leadConversationMatch[1]);
      if (!lead) return json({ error: "Not found" }, { status: 404 });
      return json(await store.getConversationForLead(lead.id));
    }

    if (leadConversationMatch && req.method === "POST") {
      const lead = await store.getLead(leadConversationMatch[1]);
      if (!lead) return json({ error: "Not found" }, { status: 404 });
      const business = await store.getBusiness(lead.businessId);
      if (!business) return json({ error: "Business not found" }, { status: 404 });
      const payload = await req.json().catch(() => ({}));
      const content = String(payload.content || "").trim();
      if (!content) return json({ error: "Manual reply content is required" }, { status: 400 });

      const message = await store.addConversation({
        leadId: lead.id,
        businessId: business.id,
        role: "assistant",
        content
      });
      await store.updateLead(lead.id, { lastMessageAt: new Date().toISOString(), followUpSent: true });
      await sendPhotonMessage({ to: lead.phoneNumber, from: business.phoneNumber, body: content, platform: lead.platform });
      return json(message, { status: 201 });
    }

    const docMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)\/docs$/);
    if (docMatch && req.method === "GET") {
      const state = await store.getState();
      return json(state.docs.filter((doc) => doc.businessId === docMatch[1]));
    }

    if (docMatch && req.method === "POST") {
      const business = await store.getBusiness(docMatch[1]);
      if (!business) return json({ error: "Business not found" }, { status: 404 });

      let payload: Record<string, unknown> = {};
      if (req.headers.get("content-type")?.includes("multipart/form-data")) {
        const form = await req.formData();
        const file = form.get("file");
        payload = {
          filename: file instanceof File ? file.name : form.get("filename"),
          fileType: file instanceof File ? file.name.split(".").pop() || "txt" : form.get("fileType"),
          content: file instanceof File ? await file.text() : form.get("content")
        };
      } else {
        payload = await req.json().catch(() => ({}));
      }

      const filename = String(payload.filename || "product-docs.txt");
      const fileType = String(payload.fileType || filename.split(".").pop() || "txt").replace(/^\./, "");
      const content = String(payload.content || "");
      const ingestResult = await ingestProductDoc(business, { filename, fileType, content }).catch((error) => {
        console.warn("Doc ingest failed, recording metadata only", error);
        return { ragDocId: undefined, status: "error" as const };
      });

      return json(
        await store.addDoc({
          businessId: docMatch[1],
          filename,
          fileType,
          ragDocId: ingestResult.ragDocId,
          status: ingestResult.status,
          content
        }),
        { status: 201 }
      );
    }

    const deleteDocMatch = url.pathname.match(/^\/api\/docs\/([^/]+)$/);
    if (deleteDocMatch && req.method === "DELETE") {
      return json({ deleted: await store.deleteDoc(deleteDocMatch[1]) });
    }

    const statsMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)\/stats$/);
    if (statsMatch && req.method === "GET") {
      const state = await store.getState();
      const leads = state.leads.filter((lead) => lead.businessId === statsMatch[1]);
      return json({
        total: leads.length,
        hot: leads.filter((lead) => lead.status === "hot").length,
        converted: leads.filter((lead) => lead.status === "converted").length,
        warm: leads.filter((lead) => lead.status === "warm").length,
        avgScore: leads.length ? Math.round(leads.reduce((sum, lead) => sum + lead.leadScore, 0) / leads.length) : 0
      });
    }

    if (url.pathname === "/api/follow-ups/run" && req.method === "POST") {
      return json({ sent: await checkFollowUps() });
    }

    if (url.pathname === "/webhook/inbound" && req.method === "POST") {
      const rawBody = await req.text();
      const signature = req.headers.get("x-photon-signature");
      debugLog("info", "webhook", "Inbound webhook received", {
        contentType: req.headers.get("content-type"),
        hasSignature: Boolean(signature),
        bytes: rawBody.length
      });

      const verified = await verifyPhotonSignature(signature, rawBody);
      if (!verified) {
        debugLog("warn", "webhook", "Rejected webhook because signature verification failed", { hasSignature: Boolean(signature) });
        return json({ error: "Invalid signature" }, { status: 401 });
      }

      let payload: Record<string, string>;
      try {
        payload = JSON.parse(rawBody) as Record<string, string>;
      } catch (error) {
        debugLog("warn", "webhook", "Rejected webhook because JSON parsing failed", { error: error instanceof Error ? error.message : String(error) });
        return json({ error: "Invalid JSON" }, { status: 400 });
      }

      const from = payload.from || payload.sender || payload.phone;
      const to = payload.to || payload.recipient;
      const body = payload.body || payload.text || payload.message;
      debugLog("info", "webhook", "Parsed inbound webhook payload", {
        providerMessageId: providerMessageId(payload, rawBody),
        from,
        to,
        platform: payload.platform || "sms",
        bodyPreview: body ? `${body.slice(0, 80)}${body.length > 80 ? "..." : ""}` : undefined
      });

      if (!from || !to || !body) {
        debugLog("warn", "webhook", "Rejected webhook because required fields were missing", {
          hasFrom: Boolean(from),
          hasTo: Boolean(to),
          hasBody: Boolean(body),
          payloadKeys: Object.keys(payload)
        });
        return json({ error: "Webhook requires from, to, and body" }, { status: 400 });
      }

      const eventId = providerMessageId(payload, rawBody);
      queueMicrotask(() => {
        processInboundMessage({
          from,
          to,
          body,
          platform: payload.platform || "sms",
          providerMessageId: eventId
        }).then(() => notifyClients()).catch((error) => {
          debugLog("error", "webhook", "Webhook processing failed", {
            providerMessageId: eventId,
            error: error instanceof Error ? error.message : String(error)
          });
        });
      });

      debugLog("info", "webhook", "Webhook acknowledged and queued for processing", { providerMessageId: eventId });
      return json({ received: true });
    }

    // GET /api/calendar/status — check if Google Calendar is configured
    if (url.pathname === "/api/calendar/status" && req.method === "GET") {
      return json(getCalendarStatus());
    }

    // POST /api/leads/:id/book-meeting — book a Google Calendar meeting for a lead
    const bookMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/book-meeting$/);
    if (bookMatch && req.method === "POST") {
      const lead = await store.getLead(bookMatch[1]);
      if (!lead) return json({ error: "Lead not found" }, { status: 404 });

      const business = await store.getBusiness(lead.businessId);
      if (!business) return json({ error: "Business not found" }, { status: 404 });

      const payload = await req.json().catch(() => ({}));
      const { startTime, endTime, timeZone, summary, attendeeEmail: rawAttendeeEmail, attendeeName } = payload as Record<string, string | undefined>;

      if (!startTime || !endTime) {
        return json({ error: "startTime and endTime are required" }, { status: 400 });
      }

      const eventSummary = summary || `Meeting with ${lead.name || lead.phoneNumber} - ${business.name}`;

      const result = await createCalendarEvent({
        summary: eventSummary,
        description: `Meeting booked via TextRep AI agent.\n\nLead: ${lead.name || "Unknown"}\nCompany: ${lead.company || "N/A"}\nPhone: ${lead.phoneNumber}\n${attendeeName ? `Contact: ${attendeeName}` : ""}`,
        startTime,
        endTime,
        timeZone: timeZone || "America/New_York",
        attendeeEmail: rawAttendeeEmail || undefined,
      });

      if (result.success && result.event) {
        // Update lead status to meeting_booked and store event info in notes
        const hangoutLink = result.event.hangoutLink || "";
        const eventLink = result.event.htmlLink || "";
        const existingNotes = lead.notes || "";
        const bookingNote = `\n[Meeting booked: ${new Date(startTime).toLocaleString()} - ${new Date(endTime).toLocaleString()}]` +
          `${hangoutLink ? `\n[Google Meet: ${hangoutLink}]` : ""}` +
          `${eventLink ? `\n[Calendar: ${eventLink}]` : ""}`;
        const updatedNotes = (existingNotes + bookingNote).trim();

        await store.updateLead(lead.id, {
          status: "meeting_booked",
          notes: updatedNotes,
        });
      }

      return json(result);
    }

    // Serve static frontend in production
    const distDir = resolve(import.meta.dir, "..", "dist");
    const serveStatic = () => {
      // Map URL path to file path
      let filePath = url.pathname === "/" ? "/index.html" : url.pathname;
      const fullPath = join(distDir, filePath);
      
      // Try exact path first, fall back to index.html (SPA routing)
      const targetPath = existsSync(fullPath) ? fullPath : join(distDir, "index.html");
      
      if (existsSync(targetPath)) {
        const ext = targetPath.split(".").pop()?.toLowerCase() || "";
        const mimeTypes: Record<string, string> = {
          html: "text/html",
          js: "application/javascript",
          css: "text/css",
          json: "application/json",
          png: "image/png",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          gif: "image/gif",
          svg: "image/svg+xml",
          ico: "image/x-icon",
          webp: "image/webp",
          woff: "font/woff",
          woff2: "font/woff2",
          ttf: "font/ttf",
          map: "application/json",
        };
        const file = readFileSync(targetPath);
        return new Response(file, {
          headers: {
            "Content-Type": mimeTypes[ext] || "application/octet-stream",
            "Cache-Control": ext === "html" ? "no-cache" : "public, max-age=31536000, immutable",
          },
        });
      }
      
      return json({ error: "Not found" }, { status: 404 });
    };

    // Check if dist exists to enable static serving
    if (existsSync(distDir)) {
      return serveStatic();
    }

    return json({ error: "Not found" }, { status: 404 });
  }
});

setInterval(() => {
  checkFollowUps().catch((error) => console.error("Follow-up check failed", error));
}, 5 * 60_000);

console.log(`TextRep API running on http://${hostname}:${port}`);
startSpectrumListener();

// Graceful shutdown
process.on("SIGINT", () => {
  realtimeShutdown();
  process.exit(0);
});
process.on("SIGTERM", () => {
  realtimeShutdown();
  process.exit(0);
});

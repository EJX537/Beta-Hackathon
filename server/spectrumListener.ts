import type { Message, Space } from "spectrum-ts";
import { processInboundMessage } from "./agent";
import { debugLog } from "./debugLog";
import { notifyClients } from "./realtime";
import { getSpectrumApp, getSpectrumCredentials, markSpectrumError, markSpectrumEvent, markSpectrumListening } from "./spectrumClient";

let started = false;

function contentToText(content: Message["content"]): string {
  if (content.type === "text") return content.text;
  if (content.type === "markdown") return content.markdown;
  if (content.type === "richlink") return content.url;
  if (content.type === "group") return content.items.map((item) => contentToText(item.content)).filter(Boolean).join("\n");
  if (content.type === "contact") return `[contact: ${content.name?.formatted || content.user?.id || "shared contact"}]`;
  if (content.type === "attachment") return `[attachment: ${content.name}]`;
  if (content.type === "voice") return "[voice message]";
  if (content.type === "poll_option") return `${content.selected ? "Selected" : "Deselected"} poll option: ${content.title}`;
  if (content.type === "poll") return `[poll: ${content.title}]`;
  if (content.type === "reaction") return `[reaction: ${content.emoji}]`;
  return "";
}

function spacePhone(space: Space) {
  const phone = (space as Space & { phone?: string }).phone;
  return typeof phone === "string" ? phone : "";
}

async function handleSpectrumMessage(space: Space, message: Message) {
  markSpectrumEvent();

  if (message.direction === "outbound") {
    debugLog("info", "spectrum", "Ignored outbound Spectrum message", {
      messageId: message.id,
      platform: message.platform
    });
    return;
  }

  const from = message.sender?.id || "";
  const to = spacePhone(space);
  const body = contentToText(message.content).trim();
  const providerMessageId = `spectrum:${message.platform}:${message.id}`;

  debugLog("info", "spectrum", "Inbound Spectrum message received", {
    providerMessageId,
    from,
    to,
    contentType: message.content.type,
    bodyPreview: body ? `${body.slice(0, 80)}${body.length > 80 ? "..." : ""}` : undefined
  });

  if (!from || !to || !body) {
    debugLog("warn", "spectrum", "Ignored Spectrum message because required fields were missing", {
      providerMessageId,
      hasFrom: Boolean(from),
      hasTo: Boolean(to),
      hasBody: Boolean(body)
    });
    return;
  }

  await space.responding(async () => {
    await processInboundMessage({
      from,
      to,
      body,
      platform: message.platform || "imessage",
      providerMessageId,
      sendReply: async (replyBody) => {
        await message.reply(replyBody);
      }
    });
    // Push update to dashboard immediately instead of waiting for Butterbase real-time
    notifyClients();
  });
}

async function runSpectrumListener() {
  const app = await getSpectrumApp();
  markSpectrumListening(true);
  debugLog("info", "spectrum", "Listening for inbound Spectrum messages");

  for await (const [space, message] of app.messages) {
    void handleSpectrumMessage(space, message).catch((error) => {
      debugLog("error", "spectrum", "Failed to process inbound Spectrum message", {
        messageId: message.id,
        error: error instanceof Error ? error.message : String(error)
      });
    });
  }
}

export function startSpectrumListener() {
  if (started) return;
  started = true;

  if (Bun.env.SPECTRUM_LISTEN === "false" || Bun.env.PHOTON_SPECTRUM_LISTEN === "false") {
    debugLog("warn", "spectrum", "Spectrum listener disabled by environment");
    return;
  }

  if (!getSpectrumCredentials()) {
    debugLog("warn", "spectrum", "Spectrum listener not started because PROJECT_ID/PROJECT_SECRET are missing");
    return;
  }

  void runSpectrumListener().catch((error) => {
    markSpectrumError(error);
    debugLog("error", "spectrum", "Spectrum listener stopped", {
      error: error instanceof Error ? error.message : String(error)
    });
    debugLog("info", "spectrum", "Restarting Spectrum listener in 5s...");
    setTimeout(() => {
      started = false;
      startSpectrumListener();
    }, 5000);
  });
}

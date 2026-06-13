import "./env";
import { debugLog } from "./debugLog";
import { getSpectrumCredentials, sendSpectrumMessage } from "./spectrumClient";

function photonHeaders(): Record<string, string> | undefined {
  const projectId = Bun.env.PHOTON_PROJECT_ID || Bun.env.PROJECT_ID;
  const projectSecret = Bun.env.PHOTON_PROJECT_SECRET || Bun.env.PROJECT_SECRET;

  if (Bun.env.PHOTON_API_KEY) {
    return {
      Authorization: `Bearer ${Bun.env.PHOTON_API_KEY}`,
      "Content-Type": "application/json"
    };
  }

  if (projectId && projectSecret) {
    return {
      Authorization: `Bearer ${projectSecret}`,
      "X-Project-Id": projectId,
      "Content-Type": "application/json"
    };
  }

  return undefined;
}

function photonBasicHeaders(): Record<string, string> | undefined {
  const projectId = Bun.env.PHOTON_PROJECT_ID || Bun.env.PROJECT_ID;
  const projectSecret = Bun.env.PHOTON_PROJECT_SECRET || Bun.env.PROJECT_SECRET;
  if (!projectId || !projectSecret) return undefined;
  return {
    Authorization: `Basic ${btoa(`${projectId}:${projectSecret}`)}`,
    "Content-Type": "application/json"
  };
}

function photonPayload(input: { to: string; from: string; body: string; platform?: string }) {
  return JSON.stringify({
    to: input.to,
    from: input.from,
    body: input.body,
    platform: input.platform || "sms"
  });
}

export async function sendPhotonMessage(input: { to: string; from: string; body: string; platform?: string }) {
  if (Bun.env.PHOTON_DRY_RUN === "1" || Bun.env.PHOTON_DRY_RUN === "true") {
    debugLog("info", "photon", "Photon dry-run: outbound message not sent", {
      to: input.to,
      from: input.from,
      platform: input.platform,
      bodyPreview: `${input.body.slice(0, 80)}${input.body.length > 80 ? "..." : ""}`
    });
    return { dryRun: true };
  }

  if (getSpectrumCredentials()) {
    try {
      const sent = await sendSpectrumMessage({ to: input.to, from: input.from, body: input.body });
      return { spectrum: true, messageId: sent?.id };
    } catch (error) {
      debugLog("error", "photon", "Spectrum outbound send failed", {
        to: input.to,
        from: input.from,
        platform: input.platform,
        error: error instanceof Error ? error.message : String(error)
      });
      if (Bun.env.PHOTON_REST_FALLBACK !== "true") throw error;
      debugLog("warn", "photon", "Falling back to legacy Photon REST send because PHOTON_REST_FALLBACK=true");
    }
  }

  const headers = photonHeaders();
  if (!headers) {
    debugLog("warn", "photon", "Photon credentials missing; outbound message not sent", {
      to: input.to,
      from: input.from,
      platform: input.platform
    });
    return { dryRun: true };
  }

  debugLog("info", "photon", "Sending outbound Photon message", { to: input.to, from: input.from, platform: input.platform });
  const response = await fetch("https://api.photon.codes/v1/messages", {
    method: "POST",
    headers,
    body: photonPayload(input)
  });

  if ((response.status === 401 || response.status === 403) && !Bun.env.PHOTON_API_KEY) {
    const basicHeaders = photonBasicHeaders();
    if (basicHeaders) {
      const retry = await fetch("https://api.photon.codes/v1/messages", {
        method: "POST",
        headers: basicHeaders,
        body: photonPayload(input)
      });
      if (!retry.ok) {
        debugLog("error", "photon", "Photon Basic-auth retry failed", { status: retry.status, body: await retry.text().catch(() => "") });
        throw new Error(`Photon send failed: ${retry.status}`);
      }
      debugLog("info", "photon", "Photon send succeeded after Basic-auth retry", { status: retry.status });
      return retry.json();
    }
  }

  if (!response.ok) {
    debugLog("error", "photon", "Photon send failed", { status: response.status, body: await response.text().catch(() => "") });
    throw new Error(`Photon send failed: ${response.status}`);
  }
  debugLog("info", "photon", "Photon send succeeded", { status: response.status });
  return response.json();
}

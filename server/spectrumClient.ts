import "./env";
import { Spectrum, type SpectrumInstance } from "spectrum-ts";
import { imessage } from "spectrum-ts/providers/imessage";
import { debugLog } from "./debugLog";

type SpectrumStatus = {
  configured: boolean;
  connecting: boolean;
  connected: boolean;
  listening: boolean;
  startedAt?: string;
  lastEventAt?: string;
  lastError?: string;
  project?: {
    id?: string;
    name?: string;
    slug?: string;
  };
};

let appPromise: Promise<SpectrumInstance> | undefined;
const status: SpectrumStatus = {
  configured: Boolean(Bun.env.PROJECT_ID || Bun.env.PHOTON_PROJECT_ID) && Boolean(Bun.env.PROJECT_SECRET || Bun.env.PHOTON_PROJECT_SECRET),
  connecting: false,
  connected: false,
  listening: false
};

export function getSpectrumCredentials() {
  const projectId = Bun.env.PHOTON_PROJECT_ID || Bun.env.PROJECT_ID;
  const projectSecret = Bun.env.PHOTON_PROJECT_SECRET || Bun.env.PROJECT_SECRET;
  return projectId && projectSecret ? { projectId, projectSecret } : undefined;
}

export function getSpectrumStatus() {
  status.configured = Boolean(getSpectrumCredentials());
  return { ...status, project: status.project ? { ...status.project } : undefined };
}

export function markSpectrumListening(listening: boolean) {
  status.listening = listening;
}

export function markSpectrumEvent() {
  status.lastEventAt = new Date().toISOString();
}

export function markSpectrumError(error: unknown) {
  status.connecting = false;
  status.connected = false;
  status.listening = false;
  status.lastError = error instanceof Error ? error.message : String(error);
}

export async function getSpectrumApp() {
  const credentials = getSpectrumCredentials();
  if (!credentials) {
    throw new Error("Spectrum credentials are missing. Set PROJECT_ID and PROJECT_SECRET.");
  }

  if (!appPromise) {
    status.connecting = true;
    status.startedAt = new Date().toISOString();
    status.lastError = undefined;
    debugLog("info", "spectrum", "Connecting to Spectrum Cloud", { projectId: credentials.projectId });

    appPromise = Spectrum({
      projectId: credentials.projectId,
      projectSecret: credentials.projectSecret,
      providers: [imessage.config()],
      telemetry: false
    })
      .then((app) => {
        status.connecting = false;
        status.connected = true;
        status.project = {
          id: app.config.id,
          name: app.config.name,
          slug: app.config.slug
        };
        debugLog("info", "spectrum", "Connected to Spectrum Cloud", status.project);
        return app;
      })
      .catch((error) => {
        appPromise = undefined;
        markSpectrumError(error);
        debugLog("error", "spectrum", "Failed to connect to Spectrum Cloud", {
          error: error instanceof Error ? error.message : String(error)
        });
        throw error;
      });
  }

  return appPromise;
}

export async function sendSpectrumMessage(input: { to: string; from?: string; body: string }) {
  const app = await getSpectrumApp();
  const provider = imessage(app);
  const params = input.from ? { phone: input.from } : undefined;
  const space = await provider.space.create(input.to, params);
  const sent = await space.send(input.body);
  debugLog("info", "spectrum", "Sent outbound iMessage through Spectrum", {
    to: input.to,
    from: input.from,
    messageId: sent?.id
  });
  return sent;
}

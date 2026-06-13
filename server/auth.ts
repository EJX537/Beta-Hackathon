import "./env";

const AUTH_BASE = "https://api.butterbase.ai";
const MEMORY_TOKENS = new Set<string>();

function appId(): string | undefined {
  return Bun.env.BUTTERBASE_APP_ID;
}

function apiKey(): string | undefined {
  return Bun.env.BUTTERBASE_API_KEY;
}

function isDevMode(): boolean {
  const pwd = Bun.env.DASHBOARD_PASSWORD;
  // If no password is set, dev mode allows free login
  return !pwd || pwd === "dev";
}

// Proxy a request to the Butterbase Auth API
async function proxyToButterbase(path: string, body: Record<string, unknown>) {
  const id = appId();
  if (!id) throw new Error("Butterbase not configured");

  const res = await fetch(`${AUTH_BASE}/auth/${encodeURIComponent(id)}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Auth request failed: ${res.status}`);
  }
  return data;
}

// Fetch JWKS and verify a JWT
async function verifyButterbaseToken(token: string): Promise<{ sub: string; email?: string } | null> {
  try {
    const id = appId();
    if (!id) return null;

    // Decode the JWT header to get the kid
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const header = JSON.parse(atob(parts[0]));

    // Fetch JWKS
    const jwksRes = await fetch(`${AUTH_BASE}/auth/${encodeURIComponent(id)}/.well-known/jwks.json`);
    const jwks = await jwksRes.json();

    // Find the key
    const key = jwks.keys?.find((k: any) => k.kid === header.kid);
    if (!key) return null;

    // Use Web Crypto to verify
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      key,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const payload = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, signature, payload);
    if (!valid) return null;

    const claims = JSON.parse(atob(parts[1]));
    return { sub: claims.sub, email: claims.email };
  } catch {
    return null;
  }
}

// Create a simple session token for in-memory / dev mode
function createDevSession(): string {
  const token = `dev_${crypto.randomUUID()}`;
  MEMORY_TOKENS.add(token);
  return token;
}

// Verify a dev session token
function verifyDevSession(token: string): boolean {
  return MEMORY_TOKENS.has(token);
}

// Middleware: checks Authorization header
// Protected routes call this at the start of their handler
export async function authGuard(req: Request): Promise<{ user: { sub: string; email?: string } } | null> {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;

  const token = auth.slice(7);

  // Check dev sessions first
  if (token.startsWith("dev_") && verifyDevSession(token)) {
    return { user: { sub: "dev_user", email: "dev@local" } };
  }

  // Check Butterbase JWT
  const user = await verifyButterbaseToken(token);
  if (user) return { user };

  return null;
}

// Auth route handlers for the server to import

export async function handleSignup(body: Record<string, unknown>) {
  const id = appId();
  if (id && apiKey()) {
    // Butterbase mode: proxy signup to Butterbase Auth
    return await proxyToButterbase("signup", body);
  }
  // Dev mode: just create a session
  return { user: { id: "dev_user", email: body.email || "dev@local" }, access_token: createDevSession() };
}

export async function handleLogin(body: Record<string, unknown>) {
  const id = appId();
  if (id && apiKey()) {
    // Butterbase mode: proxy login to Butterbase Auth
    return await proxyToButterbase("login", body);
  }
  // Dev mode: check password or allow without password
  const pwd = Bun.env.DASHBOARD_PASSWORD;
  const password = String(body.password || "");
  if (pwd && password !== pwd) {
    throw new Error("Invalid password");
  }
  return { user: { id: "dev_user", email: body.email || "dev@local" }, access_token: createDevSession() };
}

export async function handleVerifyEmail(body: { email: string; code: string }) {
  const id = appId();
  if (!id || !apiKey()) throw new Error("Butterbase not configured");

  const res = await fetch(`${AUTH_BASE}/auth/${encodeURIComponent(id)}/verify-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: body.email, code: body.code }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Verification failed: ${res.status}`);
  }
  return data;
}

export async function handleLogout(auth: string | null) {
  const id = appId();
  if (id && apiKey() && auth?.startsWith("Bearer ")) {
    try {
      const token = auth.slice(7);
      if (!token.startsWith("dev_")) {
        await proxyToButterbase("logout", { refresh_token: "" });
      }
    } catch {
      // ignore logout errors
    }
  }
  // Remove dev session
  if (auth?.startsWith("Bearer dev_")) {
    MEMORY_TOKENS.delete(auth.slice(14));
  }
}

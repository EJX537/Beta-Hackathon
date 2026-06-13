// Vitest runs in Node.js, not Bun. Provide a Bun global mock.
// We always start with no Butterbase keys so tests use in-memory/local fallbacks.
(globalThis as any).Bun = {
  env: {} as Record<string, string | undefined>,
  crypto: globalThis.crypto,
};

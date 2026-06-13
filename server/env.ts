import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let loaded = false;

function stripInlineComment(value: string) {
  let quote: string | undefined;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if ((char === "'" || char === "\"") && value[index - 1] !== "\\") {
      quote = quote === char ? undefined : quote || char;
    }
    if (char === "#" && !quote) return value.slice(0, index).trim();
  }
  return value.trim();
}

function unquote(value: string) {
  const trimmed = stripInlineComment(value);
  const quote = trimmed[0];
  if ((quote === "'" || quote === "\"") && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1).replace(/\\n/g, "\n");
  }
  return trimmed;
}

export function loadLocalEnv() {
  if (loaded) return;
  loaded = true;

  const envPath = fileURLToPath(new URL("../.env", import.meta.url));
  if (!existsSync(envPath)) return;

  const text = readFileSync(envPath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const normalized = line.startsWith("export ") ? line.slice("export ".length).trim() : line;
    const separator = normalized.indexOf("=");
    if (separator === -1) continue;

    const key = normalized.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Bun.env[key] !== undefined) continue;

    Bun.env[key] = unquote(normalized.slice(separator + 1));
  }
}

loadLocalEnv();

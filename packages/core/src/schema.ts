import type { ClientFormat, TransportKind, UrlField } from "./types.js";

// Keep the preferred input fields, converted output and audit suggestions in sync.
export function endpointField(client: ClientFormat, transport: TransportKind): UrlField {
  if (client === "windsurf" || client === "antigravity") return "serverUrl";
  if (client === "gemini-cli" && transport !== "sse") return "httpUrl";
  if (client === "cherry-studio") return "baseUrl";
  return "url";
}

export function inferRemoteTransport(url: string): "sse" | "http" {
  return /\/sse\/?(?:[?#]|$)/i.test(url) ? "sse" : "http";
}

export function enabledFields(client: ClientFormat, enabled: boolean): Record<string, boolean> {
  if (client === "cherry-studio") return { isActive: enabled };
  if (enabled) return {};
  if (client === "codex-cli" || client === "opencode" || client === "zed") return { enabled: false };
  return { disabled: true };
}

export function commandFields(client: ClientFormat, command: string, args: string[], env?: Record<string, string>) {
  const hasEnv = env && Object.keys(env).length > 0;
  if (client === "opencode") return { command: [command, ...args], ...(hasEnv ? { environment: env } : {}) };
  if (client === "zed") return { command: { path: command, args, ...(hasEnv ? { env } : {}) } };
  const fields: Record<string, unknown> = { command };
  if (args.length) fields.args = args;
  if (hasEnv) fields.env = env;
  return fields;
}

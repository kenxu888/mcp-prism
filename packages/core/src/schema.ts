import type { ClientFormat, TransportKind, UrlField } from "./types.js";

export function usesTrust(client: ClientFormat): boolean {
  return client === "gemini-cli" || client === "qwen-code";
}

export function environmentField(client: ClientFormat): string {
  return client === "goose" ? "envs" : client === "opencode" ? "environment" : "env";
}

// Keep the preferred input fields, converted output and audit suggestions in sync.
export function endpointField(client: ClientFormat, transport: TransportKind): UrlField {
  if (client === "windsurf" || client === "antigravity") return "serverUrl";
  if (usesTrust(client) && transport !== "sse") return "httpUrl";
  if (client === "cherry-studio") return "baseUrl";
  if (client === "goose") return "uri";
  return "url";
}

export function inferRemoteTransport(url: string): "sse" | "http" {
  return /\/sse\/?(?:[?#]|$)/i.test(url) ? "sse" : "http";
}

export function enabledFields(client: ClientFormat, enabled: boolean): Record<string, boolean> {
  if (client === "cherry-studio") return { isActive: enabled };
  if (client === "goose") return { enabled };
  if (enabled) return {};
  if (client === "codex-cli" || client === "opencode" || client === "zed" || client === "hermes") return { enabled: false };
  return { disabled: true };
}

export function commandFields(client: ClientFormat, command: string, args: string[], env?: Record<string, string>) {
  const hasEnv = env && Object.keys(env).length > 0;
  if (client === "goose") return { cmd: command, args, ...(hasEnv ? { envs: env } : {}) };
  if (client === "opencode") return { command: [command, ...args], ...(hasEnv ? { environment: env } : {}) };
  if (client === "zed") return { command: { path: command, args, ...(hasEnv ? { env } : {}) } };
  const fields: Record<string, unknown> = { command };
  if (args.length) fields.args = args;
  if (hasEnv) fields.env = env;
  return fields;
}

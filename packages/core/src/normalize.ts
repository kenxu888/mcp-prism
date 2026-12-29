import { capabilities, packageReference, risk, unwrap } from "./command.js";
import { parseJsonc } from "./jsonc-parser.js";
import { isRecord } from "./parser.js";
import { authEnvField, isSensitiveEnvKey, sanitizeUrl, sensitiveHeader, variables } from "./security.js";
import { parseToml } from "./toml-parser.js";
import type {
  ClientFormat, ClientMetadata, ConfigSyntax, McpFileInput, NormalizedMcpServer,
  NormalizedMcpWorkspace, ParseResult, SourceLocation, TransportKind
} from "./types.js";

export const CLIENT_FORMATS: readonly ClientMetadata[] = [
  { id: "claude-desktop", label: "Claude Desktop", labelZh: "Claude 桌面版", syntax: "json", defaultPath: "claude_desktop_config.json", rootKey: "mcpServers" },
  { id: "claude-code", label: "Claude Code", labelZh: "Claude Code", syntax: "json", defaultPath: ".mcp.json", rootKey: "mcpServers" },
  { id: "codex-cli", label: "Codex CLI", labelZh: "Codex 命令行", syntax: "toml", defaultPath: "~/.codex/config.toml", rootKey: "mcp_servers" },
  { id: "cursor", label: "Cursor", labelZh: "Cursor", syntax: "json", defaultPath: ".cursor/mcp.json", rootKey: "mcpServers" },
  { id: "vscode", label: "VS Code", labelZh: "VS Code", syntax: "json", defaultPath: ".vscode/mcp.json", rootKey: "servers" },
  { id: "windsurf", label: "Windsurf", labelZh: "Windsurf", syntax: "json", defaultPath: "~/.codeium/windsurf/mcp_config.json", rootKey: "mcpServers" },
  { id: "cline", label: "Cline", labelZh: "Cline", syntax: "json", defaultPath: "cline_mcp_settings.json", rootKey: "mcpServers" }
];

export function clientInfo(format: ClientFormat): ClientMetadata {
  return CLIENT_FORMATS.find(c => c.id === format)!;
}

export function detectClientFormat(path: string, parsed: Record<string, unknown>, syntax: ConfigSyntax): ClientFormat {
  const file = path.toLowerCase().replaceAll("\\", "/");
  if (syntax === "toml" || file.endsWith(".toml")) return "codex-cli";
  if (file.includes("cline")) return "cline";
  if (file.includes("windsurf") || file.includes(".codeium")) return "windsurf";
  if (file.includes("cursor")) return "cursor";
  if (file.includes("vscode") || file.includes("vs code")) return "vscode";
  if (file.includes("claude_desktop") || file.includes("claude-desktop")) return "claude-desktop";
  if (/(^|\/)\.mcp\.jsonc?$/.test(file) || file.includes("claude")) return "claude-code";
  if (Object.hasOwn(parsed, "servers")) return "vscode";
  if (Object.hasOwn(parsed, "mcp_servers")) return "codex-cli";
  if (isRecord(parsed.mcpServers)) {
    const entries = Object.values(parsed.mcpServers).filter(isRecord);
    if (entries.some(s => "serverUrl" in s)) return "windsurf";
    if (entries.some(s => "alwaysAllow" in s || "autoApprove" in s)) return "cline";
    if (entries.some(s => "type" in s)) return "claude-code";
    if (entries.some(s => "url" in s)) return "cursor";
  }
  return "claude-desktop";
}

function string(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function entries(value: unknown): [string, unknown][] {
  return isRecord(value) ? Object.entries(value) : [];
}

function transport(raw: Record<string, unknown>, url?: string): TransportKind {
  const type = string(raw.type ?? raw.transport)?.toLowerCase();
  if (type === "http" || type === "streamable-http" || type === "streamablehttp") return "http";
  if (type === "sse" || type === "stdio") return type;
  if (url !== undefined) return /\/sse\/?(?:[?#]|$)/i.test(url) ? "sse" : "http";
  return raw.command !== undefined ? "stdio" : "unknown";
}

function normalizeServer(
  parsed: ParseResult, file: string, client: ClientFormat, root: string,
  name: string, id: string, raw: Record<string, unknown>
): NormalizedMcpServer {
  const base = root + "." + name;
  const line = parsed.lineMap.get(base) ?? 1;
  const locations: Record<string, SourceLocation> = Object.create(null);
  function locate(field: string): SourceLocation {
    return locations[field] = { file, line: parsed.lineMap.get(base + "." + field) ?? line };
  }
  for (const field of Object.keys(raw)) locate(field);
  const command = string(raw.command);
  const args = strings(raw.args);
  args.forEach((_, i) => locate("args." + i));
  const inner = unwrap(command, args);
  const urlFieldUsed = "url" in raw ? "url" : "serverUrl" in raw ? "serverUrl" : undefined;
  const url = urlFieldUsed && string(raw[urlFieldUsed]);
  const headerField = "http_headers" in raw ? "http_headers" : "headers";
  const timeout = raw.tool_timeout_sec ?? raw.timeout ?? raw.timeoutSec ?? raw.startup_timeout_sec;
  const server: NormalizedMcpServer = {
    name, id, file, client, line, locations, command, args, cwd: string(raw.cwd),
    transport: transport(raw, url), url, urlFieldUsed, usesWindowsCmdWrapper: inner.wrapped,
    packageRef: packageReference(inner.command, inner.args),
    enabled: raw.enabled !== false && raw.disabled !== true,
    autoApprove: strings(raw.autoApprove ?? raw.alwaysAllow),
    timeoutSec: typeof timeout === "number" ? timeout : undefined,
    env: entries(raw.env).map(([key, item]) => {
      const value = typeof item === "number" || typeof item === "boolean" ? String(item) : string(item);
      const interpolatedVars = variables(value ?? "");
      return {
        key, value, hasValue: !!value?.trim(), interpolatedVars, usesInterpolation: !!interpolatedVars.length,
        isSensitiveKey: isSensitiveEnvKey(key), ...locate("env." + key)
      };
    }),
    envVars: strings(raw.env_vars ?? raw.envVars),
    envFile: string(raw.envFile ?? raw.env_file),
    headers: entries(raw[headerField]).map(([key, item]) => {
      const value = string(item) ?? "";
      return {
        key, value, usesInterpolation: variables(value).length > 0,
        isSensitiveHeader: sensitiveHeader(key), ...locate(headerField + "." + key)
      };
    }),
    envHttpHeaders: Object.fromEntries(entries(raw.env_http_headers ?? raw.envHttpHeaders)
      .filter(([, v]) => typeof v === "string")) as Record<string, string>,
    bearerTokenEnvVar: string(raw[authEnvField] ?? raw.bearerTokenEnvVar),
    capabilities: [], riskLevel: "low"
  };
  server.capabilities = capabilities(server);
  server.riskLevel = risk(server);
  return server;
}

function signature(s: NormalizedMcpServer, redact: boolean): string {
  return JSON.stringify([s.transport, s.command, redact ? s.args.map(sanitizeUrl) : s.args,
    redact && s.url ? sanitizeUrl(s.url) : s.url]);
}

function relationships(workspace: NormalizedMcpWorkspace): void {
  const byName = new Map<string, NormalizedMcpServer[]>();
  for (const server of workspace.servers) {
    const group = byName.get(server.name) ?? [];
    group.push(server);
    byName.set(server.name, group);
  }
  for (const [name, group] of byName) {
    if (new Set(group.map(s => JSON.stringify([s.client, s.file]))).size < 2) continue;
    if (new Set(group.map(s => signature(s, false))).size < 2) continue;
    workspace.serverConflicts.push({
      name, reason: "Different launch commands, arguments, endpoints or transports",
      servers: group.map(({ id, client, file, line }, i) => ({
        id, client, file, line, signature: signature(group[i]!, true)
      }))
    });
  }
  for (const domain of ["shell", "filesystem", "browser", "database"] as const) {
    const group = workspace.servers.filter(s => s.enabled && s.capabilities.includes(domain));
    if (group.length > 1) {
      workspace.capabilityOverlaps.push({
        domain, serverIds: group.map(s => s.id), serverNames: group.map(s => s.name)
      });
    }
  }
}

export function normalizeMcpWorkspace(files: McpFileInput[]): NormalizedMcpWorkspace {
  const workspace: NormalizedMcpWorkspace = {
    files: [], servers: [], diagnostics: [], serverConflicts: [], capabilityOverlaps: []
  };
  const ids = new Set<string>();
  for (const { path, format, content } of files) {
    const toml = /\.toml$/i.test(path) ||
      (!/\.jsonc?$/i.test(path) && (format === "codex-cli" || /^\s*(?:#|\[|mcp_servers\.)/.test(content)));
    const parsed = toml ? parseToml(content, path) : parseJsonc(content, path);
    workspace.diagnostics.push(...parsed.diagnostics);
    const syntax = toml ? "toml" : parsed.hasJsoncFeatures || /\.jsonc$/i.test(path) ? "jsonc" : "json";
    const client = format ?? detectClientFormat(path, parsed.data, syntax);
    const rootKey = [clientInfo(client).rootKey, "mcpServers", "servers", "mcp_servers"]
      .find(key => Object.hasOwn(parsed.data, key));
    const root = rootKey && parsed.data[rootKey];
    const start = workspace.servers.length;
    if (!isRecord(root)) {
      if (!parsed.diagnostics.length) workspace.diagnostics.push({
        file: path, line: rootKey ? parsed.lineMap.get(rootKey) ?? 1 : 1,
        severity: rootKey ? "error" : "warning", message: rootKey ? "Expected a server table" : "No server table found"
      });
    } else if (rootKey) {
      for (const [name, raw] of Object.entries(root)) {
        const prefix = files.length > 1 ? client + ":" + name : name;
        let id = prefix;
        for (let n = 2; ids.has(id); n++) id = prefix + "#" + n;
        ids.add(id);
        if (!isRecord(raw)) workspace.diagnostics.push({
          file: path, line: parsed.lineMap.get(rootKey + "." + name) ?? 1,
          severity: "error", message: "Expected a server object"
        });
        workspace.servers.push(normalizeServer(parsed, path, client, rootKey, name, id, isRecord(raw) ? raw : {}));
      }
    }
    workspace.files.push({
      path, format: client, syntax, hasJsoncFeatures: parsed.hasJsoncFeatures, rootKey,
      rootLine: rootKey ? parsed.lineMap.get(rootKey) : undefined,
      serverCount: workspace.servers.length - start
    });
  }
  relationships(workspace);
  return workspace;
}

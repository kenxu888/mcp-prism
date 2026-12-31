import { capabilities, packageReference, risk, unwrap } from "./command.js";
import { parseJsonc } from "./jsonc-parser.js";
import { isRecord } from "./parser.js";
import { endpointField, inferRemoteTransport, usesTrust } from "./schema.js";
import { authEnvField, isSensitiveEnvKey, sanitizeUrl, sensitiveHeader, variables } from "./security.js";
import { parseToml } from "./toml-parser.js";
import { parseYaml } from "./yaml-parser.js";
import type {
  ClientFormat, ClientMetadata, ConfigSyntax, McpFileInput, NormalizedMcpServer,
  NormalizedMcpWorkspace, ParseResult, SourceLocation, TransportKind, UrlField
} from "./types.js";

export const CLIENT_FORMATS: readonly ClientMetadata[] = [
  { id: "claude-desktop", label: "Claude Desktop", labelZh: "Claude 桌面版", syntax: "json", defaultPath: "claude_desktop_config.json", rootKey: "mcpServers" },
  { id: "claude-code", label: "Claude Code", labelZh: "Claude Code", syntax: "json", defaultPath: ".mcp.json", rootKey: "mcpServers" },
  { id: "codex-cli", label: "Codex CLI", labelZh: "Codex 命令行", syntax: "toml", defaultPath: "~/.codex/config.toml", rootKey: "mcp_servers" },
  { id: "cursor", label: "Cursor", labelZh: "Cursor", syntax: "json", defaultPath: ".cursor/mcp.json", rootKey: "mcpServers" },
  { id: "vscode", label: "VS Code", labelZh: "VS Code", syntax: "json", defaultPath: ".vscode/mcp.json", rootKey: "servers" },
  { id: "windsurf", label: "Windsurf", labelZh: "Windsurf", syntax: "json", defaultPath: "~/.codeium/windsurf/mcp_config.json", rootKey: "mcpServers" },
  { id: "cline", label: "Cline", labelZh: "Cline", syntax: "json", defaultPath: "cline_mcp_settings.json", rootKey: "mcpServers" },
  { id: "antigravity", label: "Antigravity", labelZh: "Antigravity", syntax: "json", defaultPath: "~/.gemini/antigravity/mcp_config.json", rootKey: "mcpServers" },
  { id: "gemini-cli", label: "Gemini CLI", labelZh: "Gemini 命令行", syntax: "json", defaultPath: "~/.gemini/settings.json", rootKey: "mcpServers" },
  { id: "opencode", label: "OpenCode", labelZh: "OpenCode", syntax: "json", defaultPath: "opencode.json", rootKey: "mcp" },
  { id: "zed", label: "Zed", labelZh: "Zed", syntax: "json", defaultPath: ".zed/settings.json", rootKey: "context_servers" },
  { id: "roo-code", label: "Roo Code", labelZh: "Roo Code", syntax: "json", defaultPath: ".roo/mcp.json", rootKey: "mcpServers" },
  { id: "trae", label: "Trae", labelZh: "Trae", syntax: "json", defaultPath: ".trae/mcp.json", rootKey: "mcpServers" },
  { id: "kiro", label: "Kiro", labelZh: "Kiro", syntax: "json", defaultPath: ".kiro/settings/mcp.json", rootKey: "mcpServers" },
  { id: "cherry-studio", label: "Cherry Studio", labelZh: "Cherry Studio", syntax: "json", defaultPath: "cherry_studio_mcp.json", rootKey: "mcpServers" },
  { id: "workbuddy", label: "WorkBuddy / CodeBuddy", labelZh: "WorkBuddy / CodeBuddy", syntax: "json", defaultPath: ".codebuddy/mcp.json", rootKey: "mcpServers" },
  { id: "qwen-code", label: "Qwen Code", labelZh: "Qwen Code（通义千问）", syntax: "json", defaultPath: "~/.qwen/settings.json", rootKey: "mcpServers" },
  { id: "qoder", label: "Qoder / Lingma", labelZh: "Qoder / 通义灵码", syntax: "json", defaultPath: ".qoder/mcp.json", rootKey: "mcpServers" },
  { id: "comate", label: "Baidu Comate", labelZh: "文心快码 Comate", syntax: "json", defaultPath: ".comate/mcp.json", rootKey: "mcpServers" },
  { id: "hermes", label: "Hermes / OpenClaw", labelZh: "Hermes / OpenClaw", syntax: "yaml", defaultPath: "~/.hermes/config.yaml", rootKey: "mcp_servers" },
  { id: "goose", label: "Goose", labelZh: "Goose（Block）", syntax: "yaml", defaultPath: "~/.config/goose/config.yaml", rootKey: "extensions" },
  { id: "kilo-code", label: "Kilo Code", labelZh: "Kilo Code", syntax: "json", defaultPath: ".kilocode/mcp.json", rootKey: "mcpServers" },
  { id: "lm-studio", label: "LM Studio", labelZh: "LM Studio", syntax: "json", defaultPath: "~/.lmstudio/mcp.json", rootKey: "mcpServers" },
  { id: "jetbrains-ai", label: "JetBrains AI / Junie", labelZh: "JetBrains AI / Junie", syntax: "json", defaultPath: ".junie/mcp/mcp.json", rootKey: "mcpServers" }
];

export function clientInfo(format: ClientFormat): ClientMetadata {
  return CLIENT_FORMATS.find(c => c.id === format)!;
}

// Match complete path segments, including when a default path is relative to home.
const configPaths = CLIENT_FORMATS.map(({ id, defaultPath }) => ({
  id, suffix: "/" + defaultPath.replace(/^~\//, "")
}));
const namedExports = new Map<string, ClientFormat>([
  ...CLIENT_FORMATS.map(({ id }) => [id + ".json", id] as const),
  ["hermes.yaml", "hermes"], ["hermes.yml", "hermes"], ["goose.yaml", "goose"], ["goose.yml", "goose"],
  ["lingma_mcp.json", "qoder"], ["codebuddy_mcp.json", "workbuddy"],
  ["gemini.json", "gemini-cli"], ["cherry.json", "cherry-studio"],
  ["zed-settings.json", "zed"], ["roo_mcp_settings.json", "roo-code"]
]);

function clientKeyword(file: string): ClientFormat | undefined {
  if (/workbuddy|codebuddy/.test(file)) return "workbuddy";
  if (file.includes("qwen")) return "qwen-code";
  if (/qoder|lingma/.test(file)) return "qoder";
  if (file.includes("comate")) return "comate";
  if (/hermes|openclaw/.test(file)) return "hermes";
  if (file.includes("goose")) return "goose";
  if (/kilo-?code/.test(file)) return "kilo-code";
  if (/lm-?studio/.test(file)) return "lm-studio";
  if (/junie|jetbrains/.test(file)) return "jetbrains-ai";
  if (file.includes("antigravity")) return "antigravity";
  if (file.includes("gemini")) return "gemini-cli";
  if (/(^|[^a-z0-9])zed([^a-z0-9]|$)/.test(file)) return "zed";
  if (file.includes(".roo/") || file.includes("roo_mcp") || file.includes("roo-code")) return "roo-code";
  if (file.includes("trae")) return "trae";
  if (file.includes("kiro")) return "kiro";
  if (file.includes("cherry")) return "cherry-studio";
  if (file.includes("cline")) return "cline";
  if (file.includes("windsurf") || file.includes(".codeium")) return "windsurf";
  if (file.includes("cursor")) return "cursor";
  if (file.includes("vscode") || file.includes("vs code")) return "vscode";
  if (file.includes("claude_desktop") || file.includes("claude-desktop")) return "claude-desktop";
  if (file.includes("claude")) return "claude-code";
}

export function detectClientFormat(path: string, parsed: Record<string, unknown>, syntax: ConfigSyntax): ClientFormat {
  const file = "/" + path.toLowerCase().replaceAll("\\", "/").replace(/\.jsonc$/, ".json");
  if (syntax === "toml" || file.endsWith(".toml")) return "codex-cli";
  const name = file.slice(file.lastIndexOf("/") + 1);
  const explicit = configPaths.find(({ suffix }) => file.endsWith(suffix))?.id ?? namedExports.get(name);
  if (explicit) return explicit;
  if (syntax === "yaml" || /\.ya?ml$/.test(file)) {
    if (Object.hasOwn(parsed, "extensions")) return "goose";
    if (Object.hasOwn(parsed, "mcp_servers")) return "hermes";
    return file.includes("goose") ? "goose" : "hermes";
  }
  if (isRecord(parsed.mcp)) return "opencode";
  if (isRecord(parsed.context_servers)) return "zed";
  if (Object.hasOwn(parsed, "servers")) return "vscode";
  if (Object.hasOwn(parsed, "mcp_servers")) return "codex-cli";
  if (isRecord(parsed.extensions) && !Object.hasOwn(parsed, "mcpServers")) return "goose";
  const hint = clientKeyword(name) ?? clientKeyword(file);
  if (hint) return hint;
  if (isRecord(parsed.mcpServers)) {
    const entries = Object.values(parsed.mcpServers).filter(isRecord);
    if (entries.some(s => "isActive" in s || "baseUrl" in s)) return "cherry-studio";
    if (entries.some(s => "httpUrl" in s || "trust" in s)) return "gemini-cli";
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

function connection(client: ClientFormat, raw: Record<string, unknown>) {
  const type = string(raw.type ?? raw.transport)?.toLowerCase();
  const preferred = endpointField(client, type === "sse" ? "sse" : "http");
  const keys: UrlField[] = [preferred, "url", "serverUrl", "httpUrl", "baseUrl", "uri"];
  const urlFieldUsed = keys.find(key => string(raw[key])?.trim()) ?? keys.find(key => Object.hasOwn(raw, key));
  const url = urlFieldUsed && string(raw[urlFieldUsed]);
  let transport: TransportKind;
  if (type === "http" || type === "streamable-http" || type === "streamablehttp" || type === "streamable_http") transport = "http";
  else if (type === "sse" || type === "stdio") transport = type;
  else if (client === "opencode" && type === "local") transport = "stdio";
  else if (usesTrust(client) && urlFieldUsed === "url") transport = "sse";
  else if (urlFieldUsed === "httpUrl") transport = "http";
  else if (urlFieldUsed || (client === "opencode" && type === "remote")) transport = inferRemoteTransport(url ?? "");
  else transport = raw.command !== undefined ? "stdio" : "unknown";
  return { transport, url, urlFieldUsed };
}

function readCommand(
  raw: Record<string, unknown>, locate: (field: string, alias?: string) => SourceLocation, client: ClientFormat
) {
  // Map normalized keys back to their native paths, including the executable's
  // offset in OpenCode arrays and the extra command level in Zed.
  const vector = Array.isArray(raw.command) ? raw.command : undefined;
  const nested = isRecord(raw.command) ? raw.command : undefined;
  if (vector?.length) locate("command.0");
  if (nested) for (const key of Object.keys(nested)) locate("command." + key);
  const command = string(vector ? vector[0] : nested ? nested.path : raw.command);
  const argPath = vector ? "command" : Array.isArray(nested?.args) ? "command.args" : "args";
  const rawArgs = argPath === "command.args" ? nested?.args : vector ?? raw.args;
  const args: string[] = [];
  if (Array.isArray(rawArgs)) {
    for (let i = vector ? 1 : 0; i < rawArgs.length; i++) {
      const arg = string(rawArgs[i]);
      if (arg === undefined) continue;
      locate(argPath + "." + i, "args." + args.length);
      args.push(arg);
    }
  }
  const envPath = client === "goose" && isRecord(raw.envs) ? "envs" : isRecord(nested?.env) ? "command.env"
    : !isRecord(raw.env) && isRecord(raw.environment) ? "environment" : "env";
  const env = envPath === "command.env" ? nested?.env : raw[envPath];
  return { command, args, envPath, env };
}

function normalizeServer(
  parsed: ParseResult, file: string, client: ClientFormat, root: string,
  name: string, id: string, raw: Record<string, unknown>
): NormalizedMcpServer {
  const base = root + "." + name;
  const line = parsed.lineMap.get(base) ?? 1;
  const locations: Record<string, SourceLocation> = Object.create(null);
  function locate(field: string, alias?: string): SourceLocation {
    const location = { file, line: parsed.lineMap.get(base + "." + field) ?? line };
    locations[field] = location;
    if (alias) locations[alias] = location;
    return location;
  }
  for (const field of Object.keys(raw)) locate(field);
  if (client === "goose" && raw.cmd !== undefined) {
    locate("cmd", "command");
    raw = { ...raw, command: raw.cmd };
  }
  const { command, args, envPath, env } = readCommand(raw, locate, client);
  if (envPath === "envs") locate("envs", "env");
  const inner = unwrap(command, args);
  const headerField = "http_headers" in raw ? "http_headers" : "headers";
  const timeout = raw.tool_timeout_sec ?? raw.timeout ?? raw.timeoutSec ?? raw.startup_timeout_sec;
  const server: NormalizedMcpServer = {
    name, id, file, client, line, locations, command, args, cwd: string(raw.cwd),
    ...connection(client, raw), usesWindowsCmdWrapper: inner.wrapped,
    packageRef: packageReference(inner.command, inner.args),
    enabled: raw.enabled !== false && raw.disabled !== true && !(client === "cherry-studio" && raw.isActive === false),
    autoApprove: usesTrust(client) && raw.trust === true ? ["*"] : strings(raw.autoApprove ?? raw.alwaysAllow),
    timeoutSec: typeof timeout === "number" ? timeout : undefined,
    env: entries(env).map(([key, item]) => {
      const value = typeof item === "number" || typeof item === "boolean" ? String(item) : string(item);
      const interpolatedVars = variables(value ?? "");
      return {
        key, value, hasValue: !!value?.trim(), interpolatedVars, usesInterpolation: !!interpolatedVars.length,
        isSensitiveKey: isSensitiveEnvKey(key), ...locate(envPath + "." + key, "env." + key)
      };
    }),
    envVars: strings(raw.env_vars ?? raw.envVars ?? raw.env_keys),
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
    const yamlRoot = /^[ \t]*["']?(?:extensions|mcp_servers)["']?[ \t]*:/m;
    const yaml = /\.ya?ml$/i.test(path) || (!/\.(?:jsonc?|toml)$/i.test(path) &&
      (format === "hermes" || format === "goose" ||
        (!/^\s*[{\[]/.test(content) && yamlRoot.test(content.replace(/^\uFEFF/, "")))));
    const toml = /\.toml$/i.test(path) ||
      (!/\.jsonc?$/i.test(path) && (format === "codex-cli" || /^\s*(?:#|\[|mcp_servers\.)/.test(content)));
    const parsed = yaml ? parseYaml(content, path) : toml ? parseToml(content, path) : parseJsonc(content, path);
    workspace.diagnostics.push(...parsed.diagnostics);
    const syntax = yaml ? "yaml" : toml ? "toml" : parsed.hasJsoncFeatures || /\.jsonc$/i.test(path) ? "jsonc" : "json";
    const client = format ?? detectClientFormat(path, parsed.data, syntax);
    const rootKey = [clientInfo(client).rootKey, "mcpServers", "servers", "mcp_servers", "mcp", "context_servers", "extensions"]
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
        if (client === "goose" && isRecord(raw) && raw.type === "builtin") continue;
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

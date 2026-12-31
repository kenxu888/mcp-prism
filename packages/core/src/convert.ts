import { needsWrapper, unwrap } from "./command.js";
import { clientInfo, normalizeMcpWorkspace } from "./normalize.js";
import { commandFields, enabledFields, endpointField, environmentField, inferRemoteTransport, usesTrust } from "./schema.js";
import {
  adaptBracedReferences, authEnvField, authHeader, authScheme, isPlain, sanitizeUrl, singleVariable, variableReference
} from "./security.js";
import { serializeYaml } from "./yaml-parser.js";
import type {
  ClientFormat, ConversionNote, ConversionResult, ConvertOptions, McpFileInput,
  NormalizedMcpServer, NormalizedMcpWorkspace
} from "./types.js";

type Fields = Record<string, unknown>;
type Pairs = Record<string, string>;

function tomlString(value: string): string {
  return JSON.stringify(value).replace(/\x7f/g, "\\u007f");
}

function tomlKey(key: string): string {
  return /^[\w-]+$/.test(key) ? key : tomlString(key);
}

function tomlValue(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(tomlValue).join(", ") + "]";
  return typeof value === "string" ? tomlString(value) : String(value);
}

function serializeToml(servers: Map<string, Fields>): string {
  if (!servers.size) return "[mcp_servers]\n";
  const blocks: string[] = [];
  for (const [name, fields] of servers) {
    const table = "mcp_servers." + tomlKey(name);
    const main = ["[" + table + "]"];
    const children: string[][] = [];
    for (const [field, value] of Object.entries(fields)) {
      if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        const lines = ["[" + table + "." + field + "]"];
        for (const [key, entry] of Object.entries(value)) lines.push(tomlKey(key) + " = " + tomlValue(entry));
        children.push(lines);
      } else main.push(field + " = " + tomlValue(value));
    }
    blocks.push(...[main, ...children].map(lines => lines.join("\n")));
  }
  return blocks.join("\n\n") + "\n";
}

function envName(key: string): string {
  return key.replace(/\W/g, "_").replace(/^(?=\d)/, "_").toUpperCase() || "MCP_VALUE";
}

function sameServer(a: NormalizedMcpServer, b: NormalizedMcpServer): boolean {
  const pairs = (entries: Array<{ key: string; value?: string }>) =>
    entries.map(e => [e.key, e.value]).sort();
  const canonical = (s: NormalizedMcpServer) => [
    s.transport, s.command, s.args, s.cwd, s.url, pairs(s.headers), Object.entries(s.envHttpHeaders).sort(),
    s.bearerTokenEnvVar, pairs(s.env), [...s.envVars].sort(), s.envFile, s.enabled, [...s.autoApprove].sort(), s.timeoutSec
  ];
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function launchFields(
  s: NormalizedMcpServer, target: ClientFormat, options: ConvertOptions, env: Pairs, interpolate: (value: string) => string
): Fields {
  let { command, args } = s;
  if (options.platform === "posix") {
    ({ command, args } = unwrap(command, args));
  } else if (options.platform === "windows" && command && needsWrapper(command)) {
    args = ["/c", command, ...args];
    command = "cmd";
  }
  const fields: Fields = command !== undefined
    ? commandFields(target, interpolate(command), args.map(interpolate), env)
    : {};
  if (command === undefined) setPairs(fields, environmentField(target), env);
  if (s.cwd !== undefined) fields.cwd = interpolate(s.cwd);
  return fields;
}

function setPairs(fields: Fields, key: string, entries: Pairs): void {
  if (Object.keys(entries).length) fields[key] = entries;
}

export function convertMcpWorkspace(
  workspace: NormalizedMcpWorkspace, target: ClientFormat, options: ConvertOptions = {}
): ConversionResult {
  const { syntax, rootKey } = clientInfo(target);
  const codex = target === "codex-cli";
  const vscode = target === "vscode";
  const notes: ConversionNote[] = [];
  const inputs = new Map<string, Fields>();
  const selected = new Map<string, NormalizedMcpServer>();
  const converted = new Map<string, Fields>();

  for (const d of workspace.diagnostics) {
    notes.push({ severity: "warning", message: "Check the input at line " + d.line + ".",
      messageZh: "请检查输入文件的第 " + d.line + " 行。" });
  }
  for (const s of workspace.servers) {
    const existing = selected.get(s.name);
    if (existing && !sameServer(existing, s)) {
      notes.push({ severity: "warning", server: s.name, message: "Conflicting definitions. The last one was used.",
        messageZh: "同名服务器配置冲突，已采用最后一项。" });
    }
    selected.set(s.name, s);
  }

  function input(id: string): string {
    inputs.set(id, { id, type: "promptString", description: id, password: true });
    return "$" + "{input:" + id + "}";
  }

  // Reserve explicit input IDs before assigning prompts to independent plaintext fields.
  if (vscode) {
    for (const s of selected.values()) {
      if (!s.enabled && options.includeDisabled === false) continue;
      const values = [s.url, s.command, ...s.args, ...s.env.map(e => e.value), ...s.headers.map(h => h.value)];
      for (const value of values) {
        for (const match of value?.matchAll(/\$\{input:([\w.-]+)\}/g) ?? []) input(match[1]!);
      }
    }
  }
  function substitute(key: string): string {
    if (!vscode) return variableReference(key, target);
    const base = "mcp_" + key.replace(/\W/g, "_");
    let id = base;
    for (let i = 2; inputs.has(id); i++) id = base + "_" + i;
    return input(id);
  }

  for (const s of selected.values()) {
    if (!s.enabled && options.includeDisabled === false) continue;
    function note(message: string, messageZh: string, severity: ConversionNote["severity"] = "warning") {
      notes.push({ server: s.name, severity, message, messageZh });
    }
    function interpolate(value: string): string {
      const native = (client: ClientFormat) => client === "opencode" || client === "cursor" || client === "vscode";
      return native(target) || native(s.client) ? adaptBracedReferences(value, target) : value;
    }
    function adaptReference(value: string): string {
      if ((s.client === target && target !== "opencode") || (vscode && value.includes("{input:"))) return value;
      const name = singleVariable(value);
      if (!name) return adaptBracedReferences(value, target);
      const prefix = value.startsWith(authScheme + " ") ? authScheme + " " : "";
      return prefix + variableReference(name, target);
    }
    const remote = s.transport === "http" || s.transport === "sse";
    const fields: Fields = {};
    if (target === "opencode") {
      fields.type = remote ? "remote" : "local";
    } else if (target === "zed") {
      fields.source = "custom";
    } else if (target === "cherry-studio") {
      fields.type = s.transport === "http" ? "streamableHttp" : remote ? "sse" : "stdio";
    } else if (target === "goose") {
      fields.type = s.transport === "http" ? "streamable_http" : s.transport;
    } else if (vscode || target === "claude-code" || target === "kilo-code" ||
        ((target === "workbuddy" || target === "comate") && (remote || s.locations?.type)) ||
        (remote && (target === "cursor" || target === "cline"))) {
      if (s.transport !== "unknown") fields.type = s.transport;
    }
    if (s.url !== undefined) {
      const url = options.redactSecrets ? sanitizeUrl(s.url) : s.url;
      if (url !== s.url) note("Replace masked URL fields before use.", "使用前请替换网址中已遮盖的字段。");
      fields[endpointField(target, s.transport)] = interpolate(url);
      const inferred = target === "opencode" || (!fields.type && !usesTrust(target));
      if (remote && inferred && inferRemoteTransport(url) !== s.transport && !(codex && s.transport === "sse")) {
        note("The target infers transport from the URL. Verify the endpoint's HTTP or SSE support.",
          "目标格式根据网址推断传输方式，请核实端点支持的 HTTP 或 SSE 协议。");
      }
    }
    if (remote && target === "claude-desktop") {
      note("Claude Desktop may require a stdio bridge for remote servers.", "Claude 桌面版连接远程服务器可能需要 stdio 桥接。");
    }
    if (codex && s.transport === "sse") {
      note("Codex expects streamable HTTP. Verify the endpoint.", "Codex 需要流式 HTTP，请检查端点。");
    }
    Object.assign(fields, enabledFields(target, s.enabled));
    if (!s.enabled && (vscode || target === "claude-desktop" || target === "claude-code" || usesTrust(target))) {
      note("Verify the disabled state in the target client.", "请在目标客户端核实禁用状态。");
    }
    if (s.autoApprove.length) {
      if (target === "cline" || target === "roo-code" || target === "kilo-code") fields.alwaysAllow = s.autoApprove;
      else if (target === "windsurf" || target === "kiro" || target === "qoder") fields.autoApprove = s.autoApprove;
      else if (usesTrust(target)) {
        if (s.autoApprove.includes("*")) fields.trust = true;
        else note("The trust setting cannot express a partial allowlist. Review tool approvals separately.",
          "trust 无法表达部分放行列表，请单独检查工具审批。");
      } else note("Configure tool approvals separately in this client.", "请在该客户端单独配置工具审批。");
    } else if (usesTrust(target) && s.client === target && s.locations?.trust) fields.trust = false;
    if (s.timeoutSec !== undefined && Number.isFinite(s.timeoutSec)) {
      if (codex) fields.tool_timeout_sec = s.timeoutSec;
      else if (["cline", "windsurf", "gemini-cli", "opencode", "roo-code", "cherry-studio",
        "qwen-code", "qoder", "kilo-code", "hermes", "goose"].includes(target)) {
        fields.timeout = s.timeoutSec;
      } else note("This client may need a separate timeout setting.", "该客户端可能需要单独配置超时。", "info");
    }
    if (s.envFile) {
      if (vscode || target === "cursor") fields.envFile = s.envFile;
      else note("Load the environment file externally.", "请在外部加载环境文件。");
    }

    const env: Pairs = Object.create(null);
    const envVars = new Set(s.envVars);
    const headers: Pairs = Object.create(null);
    const envHeaders: Pairs = Object.assign(Object.create(null), s.envHttpHeaders);
    let replaced = false;
    for (const e of s.env) {
      const redact = options.redactSecrets && e.isSensitiveKey && isPlain(e.value);
      if (redact) replaced = true;
      const reference = singleVariable(e.value ?? "");
      if (codex && (redact || !e.hasValue || reference === e.key)) {
        envVars.add(e.key);
      } else {
        if (codex && e.usesInterpolation) {
          note("Codex forwards only matching variable names. Resolve the retained environment expression before launching.",
            "Codex 仅支持同名变量转发，请在启动前解析保留的环境变量表达式。");
        }
        env[e.key] = redact ? substitute(e.key) : adaptReference(e.value ?? "");
        envVars.delete(e.key);
      }
    }
    if (codex && envVars.size) fields.env_vars = [...envVars];
    if (!codex) for (const key of envVars) env[key] = variableReference(key, target);
    Object.assign(fields, launchFields(s, target, options, env, interpolate));

    if (s.bearerTokenEnvVar) {
      if (codex) fields[authEnvField] = s.bearerTokenEnvVar;
      else headers[authHeader] = authScheme + " " + variableReference(s.bearerTokenEnvVar, target);
    }
    for (const h of s.headers) {
      const redact = options.redactSecrets && h.isSensitiveHeader && isPlain(h.value);
      const varName = redact ? envName(h.key) : singleVariable(h.value);
      if (redact) replaced = true;
      if (codex && varName) {
        if (h.key.toLowerCase() === authHeader.toLowerCase() && h.value.startsWith(authScheme + " ")) {
          fields[authEnvField] = varName;
        } else envHeaders[h.key] = varName;
      } else {
        const prefix = h.value.startsWith(authScheme + " ") ? authScheme + " " : "";
        headers[h.key] = redact ? prefix + substitute(vscode ? h.key : envName(h.key)) : adaptReference(h.value);
      }
    }
    if (codex) setPairs(fields, "env_http_headers", envHeaders);
    else for (const [key, variable] of Object.entries(envHeaders)) headers[key] = variableReference(variable, target);
    setPairs(fields, codex ? "http_headers" : "headers", headers);
    if (replaced) note("Supply the referenced values at runtime.", "请在运行时提供引用的值。", "info");
    converted.set(s.name, fields);
  }

  const json: Fields = { [rootKey]: Object.fromEntries(converted) };
  if (inputs.size) json.inputs = [...inputs.values()];
  const output = codex ? serializeToml(converted)
    : syntax === "yaml" ? serializeYaml(rootKey, converted) : JSON.stringify(json, null, 2) + "\n";
  return { target, syntax, output, serverCount: converted.size, notes };
}

export function convertMcpConfigs(files: McpFileInput[], target: ClientFormat, options?: ConvertOptions): ConversionResult {
  return convertMcpWorkspace(normalizeMcpWorkspace(files), target, options);
}

export function mergeMcpConfigs(files: McpFileInput[], target: ClientFormat, options?: ConvertOptions): ConversionResult {
  return convertMcpConfigs(files, target, options);
}

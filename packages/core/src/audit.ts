import { needsWrapper, unwrap } from "./command.js";
import { buildTopologyGraph } from "./graph.js";
import { clientInfo, normalizeMcpWorkspace } from "./normalize.js";
import { RULE_CATALOG, severityRank, visibleFindings } from "./rules.js";
import { commandFields, enabledFields, endpointField, environmentField, usesTrust } from "./schema.js";
import { hasPrivilegedArgs, hasRootScope, isPlain, rootArgument, sanitizeUrl, variableReference } from "./security.js";
import { yamlFields } from "./yaml-parser.js";
import type {
  AnalysisReport, AnalyzeOptions, AuditCategory, AuditFinding, AuditSummary, ClientFormat,
  McpFileInput, NormalizedMcpServer, NormalizedMcpWorkspace, SourceLocation
} from "./types.js";

export const CORE_VERSION = "0.3.0";
const definitions = new Map(RULE_CATALOG.map(rule => [rule.ruleId, rule]));
const categories: AuditCategory[] = ["security", "compatibility", "reliability", "conflicts", "hygiene"];

function compare(a = "", b = ""): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function order(a: AuditFinding, b: AuditFinding): number {
  return severityRank[b.severity] - severityRank[a.severity] || compare(a.ruleId, b.ruleId) ||
    compare(a.location.file, b.location.file) || a.location.line - b.location.line || compare(a.serverId, b.serverId);
}

function summary(workspace: NormalizedMcpWorkspace, findings: AuditFinding[]): AuditSummary {
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(f.ruleId, (counts.get(f.ruleId) ?? 0) + 1);
  let total = 0;
  const categoryScores = categories.map(category => {
    let penalty = 0;
    let findingCount = 0;
    for (const rule of RULE_CATALOG) {
      if (rule.category !== category) continue;
      const count = counts.get(rule.ruleId) ?? 0;
      findingCount += count;
      penalty += Math.min(rule.cap, count * rule.penalty);
    }
    total += penalty;
    return { category, score: Math.max(0, 100 - penalty), findingCount };
  });
  const score = Math.max(0, 100 - total);
  return {
    score, grade: score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 55 ? "D" : "F",
    fileCount: workspace.files.length, clientCount: new Set(workspace.files.map(f => f.format)).size,
    serverCount: workspace.servers.length, enabledServerCount: workspace.servers.filter(s => s.enabled).length,
    highRiskCount: workspace.servers.filter(s => s.riskLevel === "high").length,
    conflictCount: workspace.serverConflicts.length, categoryScores,
    errorCount: findings.filter(f => f.severity === "error").length,
    warningCount: findings.filter(f => f.severity === "warning").length,
    infoCount: findings.filter(f => f.severity === "info").length
  };
}

function endpointIssue(value: string): string | undefined {
  try {
    if (!/^https?:\/\/[^/\s]/i.test(value)) return "MP-REL-003";
    const { protocol, hostname } = new URL(value);
    if (protocol === "http:" && !/^(?:localhost|127(?:\.\d+){3}|\[::1\])$/i.test(hostname)) return "MP-SEC-007";
  } catch {
    return "MP-REL-003";
  }
}

function rootFix(client: ClientFormat = "claude-desktop"): string {
  const { rootKey, syntax } = clientInfo(client);
  if (syntax === "yaml") return yamlFields({ [rootKey]: {} });
  return syntax === "toml" ? "[" + rootKey + "]" : JSON.stringify({ [rootKey]: {} });
}

function disableFix(client: ClientFormat): string {
  if (clientInfo(client).syntax === "yaml") return yamlFields(enabledFields(client, false));
  return client === "codex-cli" ? "enabled = false" : JSON.stringify(enabledFields(client, false));
}

function audit(workspace: NormalizedMcpWorkspace, options: AnalyzeOptions): AuditFinding[] {
  const ignored = new Set(options.ignoreRules);
  const platform = options.targetPlatform ?? "auto";
  const result: AuditFinding[] = [];

  function emit(ruleId: string, location: SourceLocation, fixSnippet: string, s?: NormalizedMcpServer, client?: ClientFormat) {
    const { penalty, cap, ...definition } = definitions.get(ruleId)!;
    if (ignored.has(ruleId)) return;
    result.push({
      ...definition, location: { file: location.file, line: location.line }, fixSnippet,
      serverId: s?.id, serverName: s?.name, client: s?.client ?? client
    });
  }

  for (const file of workspace.files) {
    const expected = clientInfo(file.format).rootKey;
    if (file.rootKey && file.rootKey !== expected) {
      emit("MP-COMPAT-003", { file: file.path, line: file.rootLine ?? 1 },
        rootFix(file.format), undefined, file.format);
    }
  }
  for (const d of workspace.diagnostics) {
    if (d.severity !== "error") continue;
    const client = workspace.files.find(f => f.path === d.file)?.format;
    emit("MP-REL-005", d, rootFix(client), undefined, client);
  }

  for (const s of workspace.servers) {
    const codex = s.client === "codex-cli";
    const yaml = clientInfo(s.client).syntax === "yaml";
    const loc = s.locations ?? {};
    const field = (key: string, value: unknown) =>
      yaml ? yamlFields({ [key]: value }) : codex ? key + " = " + JSON.stringify(value) : JSON.stringify({ [key]: value });
    const customCommand = s.client === "opencode" || s.client === "zed";
    const launch = (command: string, args: string[]) => codex
      ? field("command", command) + "\n" + field("args", args)
      : yaml ? yamlFields(commandFields(s.client, command, args))
      : JSON.stringify(customCommand ? commandFields(s.client, command, args) : { command, args });
    const argsFix = (args: string[]) => s.command && customCommand
      ? launch(sanitizeUrl(s.command), args) : field("args", args);
    const at = (id: string, key: string, fix: string) => emit(id, loc[key] ?? s, fix, s);
    const commandKey = loc["command.path"] ? "command.path" : loc["command.0"] ? "command.0" : "command";
    const urlKey = s.urlFieldUsed ?? "url";
    const targetUrlKey = endpointField(s.client, s.transport);
    const urlFix = field(targetUrlKey, s.transport === "sse" ? "https://example.org/sse" : "https://example.org/mcp");
    const disabled = disableFix(s.client);
    const argsAt = (fn: (arg: string) => boolean) => loc["args." + s.args.findIndex(fn)] ?? loc.args ?? s;
    for (const e of s.env) {
      if (e.hasValue && (!e.isSensitiveKey || !isPlain(e.value))) continue;
      const env = { [e.key]: variableReference(e.key, s.client) };
      const fix = codex ? field("env_vars", [e.key]) : s.client === "zed" ? field("command", { env })
        : field(environmentField(s.client), env);
      emit(e.hasValue ? "MP-SEC-001" : "MP-HYG-002", e, fix, s);
    }
    for (const h of s.headers) {
      if (h.isSensitiveHeader && isPlain(h.value)) {
        emit("MP-SEC-002", h, codex ? field("env_http_headers." + JSON.stringify(h.key), "MCP_HEADER")
          : field("headers", { [h.key]: variableReference("MCP_HEADER", s.client) }), s);
      }
    }
    if (s.autoApprove.includes("*")) {
      if (usesTrust(s.client) && loc.trust) at("MP-SEC-003", "trust", field("trust", false));
      else {
        const key = loc.alwaysAllow ? "alwaysAllow" : "autoApprove";
        at("MP-SEC-003", key, field(key, []));
      }
    }
    if (hasRootScope(s)) {
      const args = customCommand ? s.args.map(arg => rootArgument(arg)
        ? arg.replace(/^(--[\w-]+=)?.*$/, "$1./workspace") : sanitizeUrl(arg)) : ["./workspace"];
      emit("MP-SEC-004", argsAt(rootArgument), argsFix(args), s);
    }
    if (hasPrivilegedArgs(s.args)) {
      emit("MP-SEC-005", argsAt(a => hasPrivilegedArgs([a])), argsFix(["run", "--rm", "-i", "image:1.0"]), s);
    }
    if (s.url) {
      if (sanitizeUrl(s.url) !== s.url) at("MP-SEC-006", urlKey, urlFix);
      const issue = endpointIssue(s.url);
      if (issue) at(issue, urlKey, urlFix);
    }
    if (s.capabilities.includes("shell")) at("MP-SEC-008", commandKey, disabled);
    if (platform !== "posix" && needsWrapper(s.command)) {
      at("MP-COMPAT-001", commandKey, launch("cmd", ["/c", s.command!, ...s.args.map(sanitizeUrl)]));
    }
    if (platform !== "windows" && s.usesWindowsCmdWrapper) {
      const inner = unwrap(s.command, s.args);
      at("MP-COMPAT-002", commandKey, launch(sanitizeUrl(inner.command!), inner.args.map(sanitizeUrl)));
    }
    if (s.urlFieldUsed && urlKey !== targetUrlKey && !(s.client === "cherry-studio" && urlKey === "url")) {
      at("MP-COMPAT-004", urlKey, urlFix);
    }
    const remote = s.transport === "http" || s.transport === "sse";
    if (remote && s.client === "claude-desktop") at("MP-COMPAT-005", urlKey, launch("stdio-bridge", ["https://example.org/mcp"]));
    const pkg = s.packageRef;
    if (pkg?.isUnpinned) {
      const sep = pkg.manager === "docker" ? ":" : pkg.manager === "uvx" ? "==" : "@";
      const pinned = sanitizeUrl(pkg.name) + sep + "1.0.0";
      emit("MP-REL-001", argsAt(arg => arg.includes(pkg.raw)), argsFix(
        s.args.map(arg => sanitizeUrl(arg.replace(pkg.raw, () => pinned)))), s);
    }
    if (remote ? !s.url?.trim() || !!s.command : !s.command?.trim() || !!s.url) {
      at("MP-REL-002", remote ? urlKey : commandKey, remote ? urlFix : launch("node", ["server.js"]));
    }
    const timeoutKey = ["tool_timeout_sec", "timeout", "timeoutSec", "startup_timeout_sec"].find(k => loc[k]);
    if (timeoutKey && (!Number.isFinite(s.timeoutSec) || s.timeoutSec! <= 0)) {
      at("MP-REL-004", timeoutKey, field(timeoutKey, 60));
    }
    if (!s.enabled) at("MP-HYG-001", loc.isActive ? "isActive" : loc.disabled ? "disabled" : "enabled", disabled);
  }

  const byId = new Map(workspace.servers.map(s => [s.id, s]));
  for (const conflict of workspace.serverConflicts) {
    for (const entry of conflict.servers) {
      const s = byId.get(entry.id)!;
      const name = s.name + "-" + s.client;
      emit("MP-CONF-001", s, s.client === "codex-cli" ? "[mcp_servers." + JSON.stringify(name) + "]" :
        clientInfo(s.client).syntax === "yaml" ? yamlFields({ [name]: {} }) : JSON.stringify({ [name]: {} }), s);
    }
  }
  for (const overlap of workspace.capabilityOverlaps) {
    for (const id of overlap.serverIds) {
      const s = byId.get(id)!;
      emit("MP-CONF-002", s, disableFix(s.client), s);
    }
  }
  return result.sort(order);
}

export function analyzeMcp(files: McpFileInput[], options: AnalyzeOptions = {}): AnalysisReport {
  const workspace = normalizeMcpWorkspace(files);
  const allFindings = audit(workspace, options);
  const auditSummary = summary(workspace, allFindings);
  const topology = buildTopologyGraph(workspace, allFindings);
  return {
    version: CORE_VERSION, workspace, findings: visibleFindings(allFindings, options.minSeverity),
    summary: auditSummary, topology
  };
}

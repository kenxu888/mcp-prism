import { analyzeMcp } from "./audit.js";
import { masked, sanitizeUrl } from "./security.js";
import type { AnalysisReport, AnalyzeOptions, AuditFinding, DiffReport, FieldChange, McpFileInput, NormalizedMcpServer } from "./types.js";

function compareServers(base: NormalizedMcpServer, head: NormalizedMcpServer): FieldChange[] {
  const changes: FieldChange[] = [];
  function compare(field: string, a: unknown, b: unknown, sensitive = false) {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    function display(value: unknown): string | undefined {
      if (value === undefined) return undefined;
      if (sensitive) return masked;
      if (typeof value === "string") return sanitizeUrl(value);
      if (Array.isArray(value)) return JSON.stringify(value.map(v => sanitizeUrl(String(v))));
      return JSON.stringify(value);
    }
    changes.push({ field, before: display(a), after: display(b) });
  }
  for (const key of ["client", "transport", "command", "args", "cwd", "url", "urlFieldUsed", "enabled",
    "autoApprove", "timeoutSec", "envFile", "envVars", "bearerTokenEnvVar"] as const) {
    compare(key, base[key], head[key]);
  }
  for (const group of ["env", "headers"] as const) {
    const left = new Map(base[group].map(e => [e.key, e] as const));
    const right = new Map(head[group].map(e => [e.key, e] as const));
    for (const key of [...new Set([...left.keys(), ...right.keys()])].sort()) {
      const a = left.get(key);
      const b = right.get(key);
      const sensitive = [a, b].some(e => e && ("isSensitiveKey" in e ? e.isSensitiveKey : e.isSensitiveHeader));
      compare(group + "." + key, a?.value, b?.value, sensitive);
    }
  }
  const headerKeys = new Set([...Object.keys(base.envHttpHeaders), ...Object.keys(head.envHttpHeaders)]);
  for (const key of [...headerKeys].sort()) {
    compare("envHttpHeaders." + key, base.envHttpHeaders[key], head.envHttpHeaders[key]);
  }
  return changes;
}

function identity(server: NormalizedMcpServer): string {
  return JSON.stringify([server.client, server.file, server.name]);
}

function alignServers(base: NormalizedMcpServer[], head: NormalizedMcpServer[]) {
  const pairs = new Map<NormalizedMcpServer, NormalizedMcpServer>();
  const unmatched = new Set(base);
  // Exact file matches take precedence over IDs, which can change when adding a second file.
  for (const key of [identity, (s: NormalizedMcpServer) => s.id, (s: NormalizedMcpServer) => JSON.stringify([s.client, s.name])]) {
    const available = new Map([...unmatched].map(s => [key(s), s]));
    for (const current of head) {
      if (pairs.has(current)) continue;
      const previous = available.get(key(current));
      if (!previous) continue;
      pairs.set(current, previous);
      unmatched.delete(previous);
      available.delete(key(current));
    }
  }
  return { pairs, unmatched };
}

function findingKey(finding: AuditFinding, ids: Map<string, string>): string {
  const server = finding.serverId;
  const scope = server === undefined ? finding.location.file : ids.get(server) ?? server;
  // Keyed fixes identify individual environment and header fields even when their lines move.
  const field = ["MP-SEC-001", "MP-SEC-002", "MP-HYG-002"].includes(finding.ruleId) ? finding.fixSnippet : undefined;
  return JSON.stringify([finding.ruleId, scope, field]);
}

function subtract(left: AuditFinding[], right: AuditFinding[], leftIds: Map<string, string>, rightIds: Map<string, string>) {
  const counts = new Map<string, number>();
  for (const f of right) {
    const key = findingKey(f, rightIds);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return left.filter(f => {
    const key = findingKey(f, leftIds);
    const count = counts.get(key) ?? 0;
    if (!count) return true;
    counts.set(key, count - 1);
    return false;
  });
}

export function diffReports(base: AnalysisReport, head: AnalysisReport): DiffReport {
  const { pairs, unmatched } = alignServers(base.workspace.servers, head.workspace.servers);
  const addedServers: string[] = [];
  const changedServers: DiffReport["changedServers"] = [];
  const newlyAddedHighRisk: string[] = [];
  const previousIds = new Map<string, string>();
  const currentIds = new Map<string, string>();
  for (const server of head.workspace.servers) {
    const old = pairs.get(server);
    if (server.riskLevel === "high" && old?.riskLevel !== "high") newlyAddedHighRisk.push(server.id);
    if (!old) {
      addedServers.push(server.id);
      continue;
    }
    previousIds.set(old.id, server.id);
    const changes = compareServers(old, server);
    if (changes.length) changedServers.push({ serverId: server.id, changes });
  }
  return {
    addedServers: addedServers.sort(), removedServers: [...unmatched].map(s => s.id).sort(),
    changedServers, newlyAddedHighRisk: newlyAddedHighRisk.sort(),
    beforeScore: base.summary.score, afterScore: head.summary.score, scoreDelta: head.summary.score - base.summary.score,
    newFindings: subtract(head.findings, base.findings, currentIds, previousIds),
    resolvedFindings: subtract(base.findings, head.findings, previousIds, currentIds)
  };
}

export function diffMcpConfigs(baseFiles: McpFileInput[], headFiles: McpFileInput[], options?: AnalyzeOptions): DiffReport {
  return diffReports(analyzeMcp(baseFiles, options), analyzeMcp(headFiles, options));
}

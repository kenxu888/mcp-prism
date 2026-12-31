import { clientInfo } from "./normalize.js";
import { formatTopologyMermaid } from "./graph.js";
import { visibleFindings } from "./rules.js";
import { masked, sanitizeUrl } from "./security.js";
import type {
  AnalysisReport, AuditFinding, DiffReport, FormatAuditMarkdownOptions, FormatAuditTextOptions,
  FormatOptions, Locale, NormalizedMcpServer
} from "./types.js";

const labels = {
  en: {
    audit: "MCP audit", diff: "MCP configuration diff", score: "Score", grade: "Grade", files: "Files",
    clients: "Clients", servers: "Servers", enabled: "Enabled", risk: "High risk", conflicts: "Conflicts",
    error: "Errors", warning: "Warnings", info: "Info", security: "Security", compatibility: "Compatibility",
    reliability: "Reliability", hygiene: "Hygiene", findings: "Findings", empty: "No findings.",
    added: "Added servers", removed: "Removed servers", changed: "Changed servers", newRisk: "New high-risk servers",
    newIssues: "New findings", resolved: "Resolved findings", none: "None", fix: "Suggested fix"
  },
  zh: {
    audit: "MCP 审计报告", diff: "MCP 配置差异", score: "评分", grade: "等级", files: "文件",
    clients: "客户端", servers: "服务器", enabled: "已启用", risk: "高风险", conflicts: "冲突",
    error: "错误", warning: "警告", info: "提示", security: "安全性", compatibility: "兼容性",
    reliability: "可靠性", hygiene: "整洁度", findings: "审计发现", empty: "未发现问题。",
    added: "新增服务器", removed: "移除服务器", changed: "变更服务器", newRisk: "新增高风险服务器",
    newIssues: "新增问题", resolved: "已解决问题", none: "无", fix: "修复建议"
  }
};

function safeServer(server: NormalizedMcpServer): NormalizedMcpServer {
  return {
    ...server, url: server.url && sanitizeUrl(server.url),
    args: server.args.map(sanitizeUrl),
    packageRef: server.packageRef && {
      ...server.packageRef, raw: sanitizeUrl(server.packageRef.raw), name: sanitizeUrl(server.packageRef.name)
    },
    env: server.env.map(entry => entry.isSensitiveKey ? { ...entry, value: masked } : entry),
    headers: server.headers.map(entry => entry.isSensitiveHeader ? { ...entry, value: masked } : entry)
  };
}

export function formatAuditJson(report: AnalysisReport): string {
  const workspace = { ...report.workspace, servers: report.workspace.servers.map(safeServer) };
  return JSON.stringify({ ...report, workspace }, null, 2) + "\n";
}

const severityColors = { error: 31, warning: 33, info: 36 };

function renderer(locale: Locale, markdown: boolean, color = false) {
  const t = labels[locale];
  const lines: string[] = [];
  const title = (text: string) => lines.push((markdown ? "# " : "") + text, "");
  const section = (text: string) => lines.push("", (markdown ? "## " : "") + text, "");
  function escape(text: string): string {
    const singleLine = text.replace(/[\r\n]+/g, " ");
    return markdown ? singleLine.replace(/[\\`*_{}\[\]()<>#|~]/g, "\\$&") : singleLine;
  }
  function issues(items: AuditFinding[]) {
    if (!items.length) lines.push(t.empty);
    for (const f of items) {
      const zh = locale === "zh";
      const name = f.serverName ? " · " + escape(f.serverName) : "";
      const location = escape(f.location.file) + ":" + f.location.line;
      const severity = "[" + (zh ? t[f.severity] : f.severity.toUpperCase()) + "]";
      const badge = color ? "\x1b[" + severityColors[f.severity] + "m" + severity + "\x1b[0m" : severity;
      lines.push((markdown ? "### " : "") + badge + " " + f.ruleId + " " + (zh ? f.titleZh : f.title),
        "", location + name, "", zh ? f.messageZh : f.message, "",
        t.fix + " · " + (zh ? f.recommendationZh : f.recommendation));
      if (f.fixSnippet) {
        if (markdown) {
          const fence = "`".repeat(Math.max(3, ...(f.fixSnippet.match(/`+/g) ?? []).map(run => run.length + 1)));
          lines.push("", fence + (f.client ? clientInfo(f.client).syntax : "json"), f.fixSnippet, fence);
        } else lines.push("  " + f.fixSnippet.replaceAll("\n", "\n  "));
      }
      lines.push("");
    }
  }
  return { t, lines, title, section, issues, escape, finish: () => lines.join("\n").trimEnd() + "\n" };
}

function auditReport(
  report: AnalysisReport, options: Locale | (FormatAuditTextOptions & FormatAuditMarkdownOptions), markdown: boolean
): string {
  const settings = typeof options === "string" ? { locale: options } : options;
  const { locale = "en", minSeverity, maxFindings, includeMermaid } = settings;
  const { t, lines, title, section, issues, finish } = renderer(locale, markdown, !markdown && settings.color);
  const s = report.summary;
  title(t.audit);
  lines.push(
    [t.score + " " + s.score + "/100", t.grade + " " + s.grade].join(" · "), "",
    [t.files + " " + s.fileCount, t.clients + " " + s.clientCount, t.servers + " " + s.serverCount,
      t.enabled + " " + s.enabledServerCount, t.risk + " " + s.highRiskCount, t.conflicts + " " + s.conflictCount].join(" · "), "",
    [t.error + " " + s.errorCount, t.warning + " " + s.warningCount, t.info + " " + s.infoCount].join(" · "), "",
    s.categoryScores.map(c => t[c.category] + " " + c.score).join(" · ")
  );
  section(t.findings);
  const total = s.errorCount + s.warningCount + s.infoCount;
  const displayed = markdown && maxFindings !== undefined
    ? report.findings.slice(0, Math.max(0, maxFindings))
    : visibleFindings(report.findings, minSeverity);
  if (displayed.length < total) {
    lines.push(locale === "zh" ? "共 " + total + " 项，显示 " + displayed.length + " 项。" :
      "Showing " + displayed.length + " of " + total + " findings.", "");
  }
  if (displayed.length || !total) issues(displayed);
  if (markdown && includeMermaid) {
    lines.push("", "```mermaid", formatTopologyMermaid(report.topology).trimEnd(), "```");
  }
  return finish();
}

function diffReport(report: DiffReport, options: Locale | FormatOptions, markdown: boolean): string {
  const locale = typeof options === "string" ? options : options.locale ?? "en";
  const { t, lines, title, section, issues, escape, finish } = renderer(locale, markdown);
  title(t.diff);
  const sign = report.scoreDelta > 0 ? "+" : "";
  lines.push(t.score + " " + report.beforeScore + " → " + report.afterScore + " (" + sign + report.scoreDelta + ")");
  for (const [label, items] of [[t.added, report.addedServers], [t.removed, report.removedServers],
    [t.newRisk, report.newlyAddedHighRisk]] as const) {
    section(label);
    lines.push(items.length ? items.map(escape).join(", ") : t.none);
  }
  section(t.changed);
  if (!report.changedServers.length) lines.push(t.none);
  for (const server of report.changedServers) {
    lines.push((markdown ? "### " : "") + escape(server.serverId));
    for (const change of server.changes) {
      const display = (value?: string) => value === "[REDACTED]" ? value : escape(value ?? "—");
      lines.push("- " + escape(change.field) + " · " + display(change.before) + " → " + display(change.after));
    }
  }
  section(t.newIssues);
  issues(report.newFindings);
  section(t.resolved);
  issues(report.resolvedFindings);
  return finish();
}

export function formatAuditText(report: AnalysisReport, options: Locale | FormatAuditTextOptions = "en"): string {
  return auditReport(report, options, false);
}

export function formatAuditMarkdown(report: AnalysisReport, options: Locale | FormatAuditMarkdownOptions = "en"): string {
  return auditReport(report, options, true);
}

export function formatDiffText(report: DiffReport, options: Locale | FormatOptions = "en"): string {
  return diffReport(report, options, false);
}

export function formatDiffMarkdown(report: DiffReport, options: Locale | FormatOptions = "en"): string {
  return diffReport(report, options, true);
}

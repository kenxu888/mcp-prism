import { describe, expect, it } from "vitest";
import {
  analyzeMcp, convertMcpWorkspace, diffMcpConfigs, formatAuditJson, formatAuditMarkdown,
  formatAuditText, formatDiffMarkdown, formatDiffText, formatTopologyMermaid
} from "../src/index.js";
import { config, headerKey, one, otherValue, placeholder, withQuery } from "./fixtures.js";

const files = [config({
  local: { command: "tool", env: { SERVICE_TOKEN: placeholder, LABEL: "visible" } },
  web: { url: withQuery(), headers: { [headerKey]: otherValue, Accept: "text/plain" } }
})];
const report = analyzeMcp(files);

describe("report formatters", () => {
  it("keeps Codex environment variable names in JSON even for sensitive header keys", () => {
    const content = ["[mcp_servers.web]", "url = 'https://example.org/mcp'",
      "env_http_headers = { " + headerKey + " = 'SERVICE_LABEL' }"].join("\n");
    const audit = analyzeMcp([{ path: "config.toml", content }]);
    const copy = JSON.parse(formatAuditJson(audit));
    expect(copy.workspace.servers[0].envHttpHeaders[headerKey]).toBe("SERVICE_LABEL");
  });

  it("accepts both locale forms and defaults to English for empty options", () => {
    for (const format of [formatAuditText, formatAuditMarkdown]) {
      expect(format(report, { locale: "zh" })).toBe(format(report, "zh"));
      expect(format(report, {})).toBe(format(report));
    }
    const diff = diffMcpConfigs([], files);
    for (const format of [formatDiffText, formatDiffMarkdown]) {
      expect(format(diff, { locale: "zh" })).toBe(format(diff, "zh"));
      expect(format(diff, {})).toBe(format(diff));
    }
  });

  it("filters text findings without changing the summary or the report", () => {
    const audit = analyzeMcp([one({ command: "bash", autoApprove: ["*"], disabled: true })]);
    const text = formatAuditText(audit, { minSeverity: "warning", color: false });
    expect(text).toContain("MP-SEC-003");
    expect(text).toContain("MP-SEC-008");
    expect(text).not.toContain("MP-HYG-001");
    expect(text).toContain("Info 1");
    expect(text).not.toContain("\x1b[");
    expect(formatAuditText(audit, { minSeverity: "error" })).not.toContain("MP-SEC-008");
    expect(formatAuditText(audit)).toContain("MP-HYG-001");
  });

  it("applies ANSI severity colors only when requested", () => {
    const plain = formatAuditText(report, "zh");
    const colored = formatAuditText(report, { locale: "zh", color: true });
    expect(colored).toContain("\x1b[");
    expect(colored.replace(/\x1b\[\d+m/g, "")).toBe(plain);
    expect(plain).not.toContain("\x1b[");
  });

  it("limits Markdown details and ends with the complete optional topology", () => {
    const fence = String.fromCharCode(96).repeat(3);
    const full = formatAuditMarkdown(report);
    const markdown = formatAuditMarkdown(report, { locale: "zh", maxFindings: 1, includeMermaid: true });
    expect(markdown).toContain(report.findings[0]!.ruleId);
    expect(markdown.match(/^### /gm)).toHaveLength(1);
    expect(markdown).toContain("评分 " + report.summary.score);
    expect(markdown.endsWith(fence + "mermaid\n" + formatTopologyMermaid(report.topology) + fence + "\n")).toBe(true);
    expect(full).not.toContain(fence + "mermaid");
    expect(formatAuditMarkdown(report, { includeMermaid: false, maxFindings: 99 })).toBe(full);
    expect(formatAuditMarkdown(report)).toBe(full);
  });

  it("honors a zero Markdown limit without claiming the report is clean", () => {
    const markdown = formatAuditMarkdown(report, { maxFindings: 0 });
    expect(markdown).not.toContain("MP-SEC-");
    expect(markdown).not.toContain("No findings.");
    expect(markdown).toContain("Errors " + report.summary.errorCount);
  });

  it("redacts structured JSON without mutating the normalized input", () => {
    const output = formatAuditJson(report);
    const copy = JSON.parse(output);
    expect(copy.workspace.servers[0].env[0].value).toBe("[REDACTED]");
    expect(copy.workspace.servers[0].env[1].value).toBe("visible");
    expect(copy.workspace.servers[1].headers[0].value).toBe("[REDACTED]");
    expect(copy.workspace.servers[1].headers[1].value).toBe("text/plain");
    expect(output.includes(placeholder)).toBe(false);
    expect(output.includes(otherValue)).toBe(false);
    expect(convertMcpWorkspace(report.workspace, "cursor").output.includes(placeholder)).toBe(true);
    expect(formatAuditJson(report)).toBe(output);
  });

  it("masks URL values in conflict signatures and output", () => {
    const a = config({ web: { url: withQuery() } }, "a.json");
    const b = config({ web: { url: withQuery(otherValue) } }, "b.json");
    const data = analyzeMcp([a, b]);
    expect(data.workspace.serverConflicts).toHaveLength(1);
    expect(formatAuditJson(data).includes(placeholder)).toBe(false);
    expect(formatAuditJson(data).includes(otherValue)).toBe(false);
  });

  it.each([formatAuditText, formatAuditMarkdown])("localizes audit output with file, line and fix (%#)", format => {
    const en = format(report, "en");
    const zh = format(report, "zh");
    expect(en).toContain("MP-SEC-001");
    expect(en).toContain("Score");
    expect(en).toContain(":6");
    expect(zh).toContain("修复建议");
    expect(zh).toContain(report.findings[0]!.titleZh);
    expect(en.includes(placeholder) || zh.includes(otherValue)).toBe(false);
    expect(en).toBe(format(report));
  });

  it.each([formatDiffText, formatDiffMarkdown])("formats score deltas, value changes and findings (%#)", format => {
    const diff = diffMcpConfigs([one({ command: "tool" }, "local")], files);
    const zh = format(diff, "zh");
    expect(zh).toContain("新增服务器");
    expect(zh).toContain("新增问题");
    expect(zh).toContain("[REDACTED]");
    expect(zh).toContain(String(diff.scoreDelta));
    expect(zh.includes(placeholder) || zh.includes(otherValue)).toBe(false);
    expect(format(diff)).toContain("New findings");
    expect(format(diff)).toBe(format(diff, "en"));
  });

  it("keeps Markdown headings and code blocks separate from configuration names", () => {
    const data = analyzeMcp([one({ command: "bash" }, "x\n# injected <b>")]);
    const output = formatAuditMarkdown(data);
    expect(output).toMatch(/^# MCP audit/);
    expect(output).not.toContain("\n# injected");
    expect(output).not.toContain("<b>");
    expect(output).toContain(String.fromCharCode(96).repeat(3) + "json");
  });

  it("renders empty reports in both languages", () => {
    expect(formatAuditText(analyzeMcp([]))).toContain("No findings");
    expect(formatDiffMarkdown(diffMcpConfigs([], []), "zh")).toContain("未发现问题");
  });
});

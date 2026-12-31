import {
  analyzeMcp, buildFromTemplates, convertMcpWorkspace, diffMcpConfigs, formatAuditJson, formatAuditMarkdown, formatAuditText,
  formatDiffMarkdown, formatDiffText, formatTopologyMermaid, MCP_TEMPLATES, normalizeMcpWorkspace, RULE_CATALOG,
  type AuditSummary, type ConversionResult, type Locale, type Severity
} from "@mcp-prism/core";
import { help, parseArgs } from "./args.js";
import { discoverFiles } from "./discovery.js";
import { createIO, type CliIO, type RuntimeIO } from "./io.js";
import { runUi } from "./ui.js";

export type { CliIO } from "./io.js";
export const CLI_VERSION = "0.3.0";

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function rules(locale: Locale): string {
  const zh = locale === "zh";
  return RULE_CATALOG.map(rule =>
    rule.ruleId + " [" + rule.severity + "] " + (zh ? rule.titleZh : rule.title) + "\n  " +
    (zh ? rule.recommendationZh : rule.recommendation)
  ).join("\n") + "\n";
}

function templates(locale: Locale): string {
  const zh = locale === "zh";
  return MCP_TEMPLATES.map(t => {
    const fields = t.configurableFields?.map(f =>
      f.key + " (" + (zh ? f.labelZh : f.label) + ") = " + f.defaultValue
    );
    const pin = t.id === "fetch" || t.id === "sqlite" ? "==" : "@";
    return [
      t.id + "  " + (zh ? t.nameZh : t.name),
      zh ? t.descriptionZh : t.description,
      t.packageName + pin + t.pinnedVersion,
      (zh ? "能力  " : "Capabilities  ") + t.capabilities.join(", "),
      (zh ? "必需环境变量  " : "Required environment variables  ") + (t.requiredEnvVars.join(", ") || "-"),
      (zh ? "可配置字段  " : "Configurable fields  ") + (fields?.join(", ") || "-")
    ].join("\n  ");
  }).join("\n\n") + "\n";
}

function writeConversion(io: RuntimeIO, result: ConversionResult, args: { locale: Locale; out?: string }) {
  for (const note of result.notes) {
    const server = note.server ? " " + note.server : "";
    io.stderr("[" + note.severity + "]" + server + " " + (args.locale === "zh" ? note.messageZh : note.message) + "\n");
  }
  return io.output(result.output, args.out);
}

// The display filter can hide findings that still count towards the exit policy.
function auditFails(summary: AuditSummary, threshold: Severity | "none"): boolean {
  if (threshold === "none") return false;
  return summary.errorCount > 0 || (threshold !== "error" && summary.warningCount > 0) ||
    (threshold === "info" && summary.infoCount > 0);
}

export async function runCli(argv: readonly string[], overrides: CliIO = {}): Promise<number> {
  const io = createIO(overrides);
  try {
    const args = parseArgs(argv);
    switch (args.command) {
      case "help":
        io.stdout(help(args.locale));
        return 0;
      case "version":
        io.stdout(CLI_VERSION + "\n");
        return 0;
      case "templates":
        await io.output(args.format === "json" ? json(MCP_TEMPLATES) : templates(args.locale), args.out);
        return 0;
      case "init": {
        const result = buildFromTemplates(args.templateIds, args.to, {
          platform: args.platform, redactSecrets: true, allowedDir: args.dir, dbPath: args.dbPath
        });
        await writeConversion(io, result, args);
        return 0;
      }
      case "rules":
        io.stdout(args.format === "json" ? json(RULE_CATALOG) : rules(args.locale));
        return 0;
      case "ui": {
        const files = await discoverFiles(args.paths, { cwd: io.cwd, allowEmpty: !args.paths.length });
        await runUi(args, files, io);
        return 0;
      }
      case "diff": {
        const base = await discoverFiles(args.base, { cwd: io.cwd });
        const head = await discoverFiles(args.head, { cwd: io.cwd });
        const diff = diffMcpConfigs(base, head, { targetPlatform: args.platform, ignoreRules: args.ignoreRules });
        const output = args.format === "json" ? json(diff) :
          args.format === "markdown" ? formatDiffMarkdown(diff, args.locale) : formatDiffText(diff, args.locale);
        await io.output(output, args.out);
        const regression = diff.scoreDelta < 0 || diff.newFindings.some(f => f.severity === "error") ||
          diff.newlyAddedHighRisk.length > 0;
        return args.failOnRegression && regression ? 2 : 0;
      }
    }

    const files = await discoverFiles(args.paths, { cwd: io.cwd, readStdin: io.readStdin, client: args.client });
    if (args.command === "audit" || args.command === "graph") {
      const report = analyzeMcp(files, {
        targetPlatform: args.platform, ignoreRules: args.ignoreRules,
        minSeverity: args.command === "audit" ? args.minSeverity : undefined
      });
      if (args.command === "graph") {
        await io.output(args.format === "json" ? json(report.topology) : formatTopologyMermaid(report.topology), args.out);
        return 0;
      }
      let output: string;
      if (args.format === "json") {
        output = formatAuditJson(report);
      } else if (args.format === "markdown") {
        output = formatAuditMarkdown(report, { locale: args.locale, includeMermaid: args.mermaid });
      } else {
        output = formatAuditText(report, { locale: args.locale, color: io.color && !args.noColor && !args.out });
        if (args.mermaid) output += "\n" + formatTopologyMermaid(report.topology);
      }
      await io.output(output, args.out);
      return auditFails(report.summary, args.failOn) ? 2 : 0;
    }

    const workspace = normalizeMcpWorkspace(files);
    const result = convertMcpWorkspace(workspace, args.to, {
      platform: args.platform, includeDisabled: args.includeDisabled, redactSecrets: args.redactSecrets
    });
    await writeConversion(io, result, args);
    return args.failOnConflict && workspace.serverConflicts.length ? 2 : 0;
  } catch (error) {
    io.stderr("mcp-prism: " + (error instanceof Error ? error.message : String(error)) + "\n");
    return 1;
  }
}

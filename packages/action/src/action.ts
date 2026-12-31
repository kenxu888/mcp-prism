import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, realpathSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  analyzeMcp, diffReports, formatAuditJson, formatAuditMarkdown, formatDiffMarkdown, parseJsonc, parseToml, parseYaml,
  type AnalysisReport, type DiffReport, type McpFileInput
} from "@mcp-prism/core";
import { InputError, parseInputs, type ActionInputs } from "./inputs.js";
import { updatePullRequestComment, writeAnnotations, writeOutputs, writeStepSummary, type ActionOutputs } from "./github.js";

export interface ActionResult {
  inputs: ActionInputs;
  report: AnalysisReport;
  diff?: DiffReport;
  markdown: string;
  jsonPath: string;
  markdownPath: string;
  outputs: ActionOutputs;
}

function workspacePath(env: Record<string, string | undefined>): string {
  const candidate = env.GITHUB_WORKSPACE?.trim() || process.cwd();
  try { return realpathSync(candidate); }
  catch { throw new InputError("The workspace directory does not exist"); }
}

function isWithin(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel));
}

export function resolveWorkspacePath(input: string, base: string, workspace: string): string {
  const requested = isAbsolute(input) ? input : resolve(base, input);
  let resolved: string;
  try { resolved = realpathSync(requested); }
  catch { throw new InputError(`Path does not exist: ${input}`); }
  if (!isWithin(workspace, resolved)) throw new InputError(`Path is outside the workspace: ${input}`);
  return resolved;
}

function displayPath(file: string, workspace: string): string {
  const value = relative(workspace, file).split(sep).join("/");
  return value || basename(file);
}

const dedicatedNames = new Set([
  "mcp.json", "mcp.jsonc", ".mcp.json", ".mcp.jsonc", "claude_desktop_config.json",
  "mcp_config.json", "cline_mcp_settings.json", "opencode.json", "opencode.jsonc",
  "cherry_studio_mcp.json", "mcp_config.toml", "codex.toml",
  "codebuddy_mcp.json", "lingma_mcp.json", "hermes.yaml", "hermes.yml", "goose.yaml", "goose.yml"
]);
const settingsKeys = ["mcpServers", "context_servers", "servers"];
const exportKeys = ["mcpServers", "context_servers", "mcp_servers", "mcp"];
const skipDirectories = new Set([".git", "node_modules", ".mcp-prism", "dist", "coverage"]);

function isConfigCandidate(file: string): boolean {
  const name = basename(file).toLowerCase();
  if (dedicatedNames.has(name)) return true;
  const yaml = name === "config.yaml" || name === "config.yml";
  if (!yaml && !/\.(?:jsonc?|toml)$/u.test(name)) return false;
  try {
    const content = readFileSync(file, "utf8");
    if (yaml) {
      const { data } = parseYaml(content);
      return Object.hasOwn(data, "mcp_servers") || Object.hasOwn(data, "extensions");
    }
    if (name.endsWith(".toml")) {
      return content.includes("mcp_servers") && Object.hasOwn(parseToml(content).data, "mcp_servers");
    }
    const settings = name === "settings.json" || name === "settings.jsonc";
    if (!settings && !/mcpServers|mcp_servers|context_servers|"mcp"\s*:/u.test(content)) return false;
    const keys = settings ? settingsKeys : exportKeys;
    const { data, diagnostics, lineMap } = parseJsonc(content);
    // A syntax error can leave only the root key's location available for auditing.
    if (diagnostics.some(d => d.severity === "error")) return keys.some(key => lineMap.has(key));
    return keys.some(key => {
      const value = data[key];
      return typeof value === "object" && value !== null && !Array.isArray(value);
    });
  } catch {
    return false;
  }
}

function collectDirectory(directory: string, workspace: string, result: string[]): void {
  let entries;
  try { entries = readdirSync(directory, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirectories.has(entry.name.toLowerCase())) collectDirectory(path, workspace, result);
    } else if (entry.isFile() && isConfigCandidate(path)) {
      try { result.push(resolveWorkspacePath(path, workspace, workspace)); } catch { /* a disappearing file is ignored during discovery */ }
    }
  }
}

export function discoverConfigPaths(root: string, workspace = root): string[] {
  const result: string[] = [];
  collectDirectory(root, workspace, result);
  return [...new Set(result)].sort();
}

function expandInputs(items: string[], base: string, workspace: string, defaults: boolean): string[] {
  const paths = items.length ? items : defaults ? discoverConfigPaths(base, workspace) : [];
  const files: string[] = [];
  for (const item of paths) {
    const target = resolveWorkspacePath(item, base, workspace);
    let info;
    try { info = statSync(target); } catch { throw new InputError(`Path does not exist: ${item}`); }
    if (info.isDirectory()) collectDirectory(target, workspace, files);
    else if (info.isFile()) files.push(target);
  }
  return [...new Set(files)].sort();
}

export function readConfigFiles(items: string[], base: string, workspace: string, defaults = true): McpFileInput[] {
  return expandInputs(items, base, workspace, defaults).map(path => ({
    path: displayPath(path, workspace), content: readFileSync(path, "utf8")
  }));
}

export function createReportDirectory(workspace: string): string {
  const parent = join(workspace, ".mcp-prism");
  mkdirSync(parent, { recursive: true });
  return mkdtempSync(join(parent, "run-"));
}

function passedFor(report: AnalysisReport, failOn: ActionInputs["failOn"]): boolean {
  if (failOn === "none") return true;
  if (failOn === "error") return report.summary.errorCount === 0;
  if (failOn === "warning") return report.summary.errorCount + report.summary.warningCount === 0;
  return report.summary.errorCount + report.summary.warningCount + report.summary.infoCount === 0;
}

function outputValues(report: AnalysisReport, diff: DiffReport | undefined, passed: boolean, jsonPath: string, markdownPath: string): ActionOutputs {
  return {
    score: report.summary.score, grade: report.summary.grade, "server-count": report.summary.serverCount,
    "high-risk-count": report.summary.highRiskCount, "conflict-count": report.summary.conflictCount,
    "error-count": report.summary.errorCount, "warning-count": report.summary.warningCount,
    "info-count": report.summary.infoCount, passed, "score-delta": diff?.scoreDelta ?? 0,
    "report-json-path": jsonPath, "report-markdown-path": markdownPath
  };
}

export async function runAction(env: Record<string, string | undefined> = process.env): Promise<ActionResult> {
  const inputs = parseInputs(env);
  const workspace = workspacePath(env);
  let base = workspace;
  if (inputs.workingDirectory) {
    base = resolveWorkspacePath(inputs.workingDirectory, workspace, workspace);
    if (!statSync(base).isDirectory()) throw new InputError("working-directory must be a directory");
  }
  const files = readConfigFiles(inputs.files, base, workspace, true);
  const report = analyzeMcp(files, {
    ignoreRules: inputs.ignoreRules, minSeverity: inputs.minSeverity, targetPlatform: inputs.platform
  });
  let diff: DiffReport | undefined;
  if (inputs.baseFiles.length) {
    const baseline = readConfigFiles(inputs.baseFiles, base, workspace, false);
    const before = analyzeMcp(baseline, {
      ignoreRules: inputs.ignoreRules, minSeverity: inputs.minSeverity, targetPlatform: inputs.platform
    });
    diff = diffReports(before, report);
  }
  const markdown = formatAuditMarkdown(report, {
    locale: inputs.locale, includeMermaid: inputs.includeMermaid, maxFindings: inputs.maxFindings
  }) + (diff ? "\n" + formatDiffMarkdown(diff, inputs.locale) : "");
  const json = formatAuditJson(report);
  const directory = createReportDirectory(workspace);
  const jsonPath = join(directory, "report.json");
  const markdownPath = join(directory, "report.md");
  writeFileSync(jsonPath, json, "utf8");
  writeFileSync(markdownPath, markdown, "utf8");
  const passed = passedFor(report, inputs.failOn);
  const outputs = outputValues(report, diff, passed, jsonPath, markdownPath);
  writeOutputs(outputs, env);
  if (inputs.writeSummary) writeStepSummary(markdown, env);
  writeAnnotations(report.findings, inputs.annotate);
  if (inputs.commentPr) await updatePullRequestComment(markdown, inputs.githubToken, env);
  return { inputs, report, diff, markdown, jsonPath, markdownPath, outputs };
}

export const resolveWorkspace = workspacePath;
export const scanWorkspace = discoverConfigPaths;
export const loadConfigFiles = readConfigFiles;
export const executeAction = runAction;
export { InputError };

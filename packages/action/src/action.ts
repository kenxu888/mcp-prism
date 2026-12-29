import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, realpathSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  analyzeMcp, diffReports, formatAuditJson, formatAuditMarkdown, formatDiffMarkdown, type AnalysisReport,
  type DiffReport, type McpFileInput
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

function isConfigName(file: string): boolean {
  const lower = file.toLowerCase().replaceAll("\\", "/");
  const name = basename(lower);
  return name === "claude_desktop_config.json" || name === ".mcp.json" || name === ".mcp.jsonc" ||
    name === "mcp.json" || name === "mcp.jsonc" || name === "cline_mcp_settings.json" ||
    lower.endsWith("/.cursor/mcp.json") || lower.endsWith("/.cursor/mcp.jsonc") ||
    lower.endsWith("/.vscode/mcp.json") || lower.endsWith("/.vscode/mcp.jsonc") ||
    lower.endsWith("/.codeium/windsurf/mcp_config.json") ||
    lower.endsWith("/.codex/config.toml") || name === "mcp_config.toml" || name === "codex.toml";
}

function isConfigCandidate(file: string): boolean {
  if (isConfigName(file)) return true;
  const lower = file.toLowerCase();
  if (!lower.endsWith(".json") && !lower.endsWith(".jsonc") && !lower.endsWith(".toml")) return false;
  try {
    const content = readFileSync(file, "utf8");
    if (lower.endsWith(".toml")) return /mcp_servers/u.test(content);
    return /mcpServers|mcp_servers|\[\s*mcp_servers/u.test(content);
  } catch {
    return false;
  }
}

function collectDirectory(directory: string, workspace: string, result: string[]): void {
  let entries;
  try { entries = readdirSync(directory, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === ".mcp-prism") continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collectDirectory(path, workspace, result);
    else if (entry.isFile() && isConfigCandidate(path)) {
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

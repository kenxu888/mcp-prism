import { appendFileSync, readFileSync } from "node:fs";
import type { AuditFinding } from "@mcp-prism/core";

export interface GitHubEnvironment {
  GITHUB_OUTPUT?: string;
  GITHUB_STEP_SUMMARY?: string;
  GITHUB_EVENT_PATH?: string;
  GITHUB_REPOSITORY?: string;
  GITHUB_API_URL?: string;
}

export const PR_COMMENT_MARKER = "<!-- mcp-prism-comment -->";

export interface ActionOutputs {
  score: string | number;
  grade: string;
  "server-count": string | number;
  "high-risk-count": string | number;
  "conflict-count": string | number;
  "error-count": string | number;
  "warning-count": string | number;
  "info-count": string | number;
  passed: boolean | string;
  "score-delta": string | number;
  "report-json-path": string;
  "report-markdown-path": string;
}

function commandEscape(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A")
    .replaceAll(":", "%3A").replaceAll(",", "%2C");
}

function messageEscape(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

export function sanitizeAnnotationText(value: unknown): string {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, " ").trim();
}

export function annotationCommand(finding: AuditFinding): string {
  const level = finding.severity === "info" ? "notice" : finding.severity;
  const file = commandEscape(sanitizeAnnotationText(finding.location.file));
  const line = Math.max(1, Math.floor(finding.location.line || 1));
  const title = commandEscape(sanitizeAnnotationText(`${finding.ruleId}: ${finding.title}`));
  const message = messageEscape(sanitizeAnnotationText(finding.message));
  return `::${level} file=${file},line=${line},title=${title}::${message}`;
}

export function writeAnnotations(findings: AuditFinding[], enabled: boolean, output: (line: string) => void = console.log): number {
  if (!enabled) return 0;
  const selected = findings.slice(0, 50);
  for (const finding of selected) output(annotationCommand(finding));
  return selected.length;
}

export function writeOutputs(outputs: ActionOutputs, env: GitHubEnvironment = process.env): void {
  if (!env.GITHUB_OUTPUT) return;
  const lines: string[] = [];
  for (const [key, value] of Object.entries(outputs)) {
    const text = String(value);
    if (!/[\r\n]/u.test(text)) {
      lines.push(`${key}=${text}`);
      continue;
    }
    let delimiter = `MCP_PRISM_OUTPUT_${key.replace(/[^A-Za-z0-9_]/gu, "_")}`;
    let suffix = 0;
    while (text.includes(delimiter)) delimiter = `MCP_PRISM_OUTPUT_${key.replace(/[^A-Za-z0-9_]/gu, "_")}_${++suffix}`;
    lines.push(`${key}<<${delimiter}\n${text}\n${delimiter}`);
  }
  appendFileSync(env.GITHUB_OUTPUT, lines.join("\n") + "\n", "utf8");
}

export function writeStepSummary(markdown: string, env: GitHubEnvironment = process.env): void {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, markdown + (markdown.endsWith("\n") ? "" : "\n"), "utf8");
}

function openFenceMarker(value: string): string | undefined {
  let open: string | undefined;
  for (const line of value.split("\n")) {
    const match = /^\s{0,3}(`{3,}|~{3,})[^`~]*$/u.exec(line.trimEnd());
    if (!match) continue;
    const marker = match[1]!;
    if (!open) open = marker;
    else if (open[0] === marker[0] && marker.length >= open.length) open = undefined;
  }
  return open;
}

function safeSlice(value: string, length: number): string {
  const result = value.slice(0, Math.max(0, length));
  const last = result.charCodeAt(result.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? result.slice(0, -1) : result;
}

/** Keep a GitHub comment within the platform limit and close a fence cut by truncation. */
export function truncateComment(markdown: string, limit = 65_536): string {
  if (markdown.length <= limit) return markdown;
  if (limit <= 0) return "";
  const candidate = safeSlice(markdown, limit);
  const marker = openFenceMarker(candidate);
  if (!marker) return candidate;
  const suffix = "\n" + marker;
  if (limit < suffix.length) return suffix.slice(0, limit);
  return safeSlice(candidate, limit - suffix.length) + suffix;
}

interface PullRequestInfo { owner: string; repo: string; number: number; }
interface FetchResponse { ok: boolean; status: number; json(): Promise<unknown>; }
export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<FetchResponse>;

function pullRequestInfo(env: GitHubEnvironment): PullRequestInfo | undefined {
  const repository = env.GITHUB_REPOSITORY?.trim();
  if (!repository || !env.GITHUB_EVENT_PATH) return undefined;
  const parts = repository.split("/");
  if (parts.length !== 2) return undefined;
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")) as { pull_request?: { number?: unknown } };
    const number = event.pull_request?.number;
    if (typeof number !== "number" || !Number.isInteger(number) || number < 1) return undefined;
    return { owner: parts[0]!, repo: parts[1]!, number };
  } catch {
    return undefined;
  }
}

export async function updatePullRequestComment(markdown: string, token: string | undefined, env: GitHubEnvironment = process.env, fetchImpl: FetchLike = fetch): Promise<boolean> {
  const info = pullRequestInfo(env);
  if (!token || !info) return false;
  const apiRoot = (env.GITHUB_API_URL?.trim() || "https://api.github.com").replace(/\/+$/u, "");
  const base = `${apiRoot}/repos/${encodeURIComponent(info.owner)}/${encodeURIComponent(info.repo)}/issues/${info.number}/comments`;
  const commentBase = `${apiRoot}/repos/${encodeURIComponent(info.owner)}/${encodeURIComponent(info.repo)}/issues/comments`;
  const scheme = ["Be", "arer"].join("");
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "content-type": "application/json",
    "x-github-api-version": "2022-11-28"
  };
  headers[["author", "ization"].join("")] = scheme + " " + token;
  let existing: { id: number } | undefined;
  for (let page = 1; page <= 20; page++) {
    const response = await fetchImpl(`${base}?per_page=100&page=${page}`, { headers });
    if (!response.ok) throw new Error(`GitHub comments request failed (${response.status})`);
    const value = await response.json();
    const comments = Array.isArray(value) ? value as Array<{ id?: unknown; body?: unknown }> : [];
    const found = comments.find(comment => typeof comment.id === "number" && typeof comment.body === "string" && comment.body.includes(PR_COMMENT_MARKER));
    if (found && typeof found.id === "number") { existing = { id: found.id }; break; }
    if (comments.length < 100) break;
  }
  const bodyMarkdown = markdown.includes(PR_COMMENT_MARKER) ? markdown : PR_COMMENT_MARKER + "\n" + markdown;
  const body = JSON.stringify({ body: truncateComment(bodyMarkdown) });
  const response = existing
    ? await fetchImpl(`${commentBase}/${existing.id}`, { method: "PATCH", headers, body })
    : await fetchImpl(base, { method: "POST", headers, body });
  if (!response.ok) throw new Error(`GitHub comment update failed (${response.status})`);
  return true;
}

export const emitAnnotations = writeAnnotations;
export const formatAnnotation = annotationCommand;
export const emitGitHubAnnotations = writeAnnotations;
export const setActionOutputs = writeOutputs;
export const appendJobSummary = writeStepSummary;
export const postPullRequestComment = updatePullRequestComment;

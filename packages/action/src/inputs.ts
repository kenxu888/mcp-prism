import type { TargetPlatform, Severity, Locale } from "@mcp-prism/core";

export type FailOn = Severity | "none";

export interface ActionInputs {
  files: string[];
  baseFiles: string[];
  platform: TargetPlatform;
  locale: Locale;
  minSeverity: Severity;
  failOn: FailOn;
  ignoreRules: string[];
  includeMermaid: boolean;
  maxFindings: number;
  writeSummary: boolean;
  annotate: boolean;
  commentPr: boolean;
  githubToken?: string;
  workingDirectory?: string;
}

export class InputError extends Error {
  readonly code = "INPUT_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

type Environment = Record<string, string | undefined>;

function inputName(name: string): string {
  return "INPUT_" + name.replaceAll(" ", "_").toUpperCase();
}

function legacyInputName(name: string): string {
  return "INPUT_" + name.replace(/[\s-]+/gu, "_").toUpperCase();
}

export function getInput(name: string, env: Environment = process.env): string | undefined {
  const standard = env[inputName(name)];
  const value = standard === undefined ? env[legacyInputName(name)] : standard;
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
}

export function parseList(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(/[\r\n,]+/u).map(item => item.trim()).filter(Boolean);
}

export function parseBoolean(name: string, value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new InputError(`${name} must be true or false`);
}

function oneOf<T extends string>(name: string, value: string | undefined, fallback: T, values: readonly T[]): T {
  const selected = value ?? fallback;
  if ((values as readonly string[]).includes(selected)) return selected as T;
  throw new InputError(`${name} has an unsupported value`);
}

export function parseInputs(env: Environment = process.env): ActionInputs {
  const platform = oneOf("platform", getInput("platform", env), "auto", ["auto", "windows", "posix"] as const);
  const locale = oneOf("locale", getInput("locale", env), "en", ["en", "zh"] as const);
  const minSeverity = oneOf("min-severity", getInput("min-severity", env), "info", ["info", "warning", "error"] as const);
  const failOn = oneOf("fail-on", getInput("fail-on", env), "error", ["error", "warning", "info", "none"] as const);
  const maxRaw = getInput("max-findings", env) ?? "40";
  if (!/^\d+$/u.test(maxRaw) || Number(maxRaw) < 1) {
    throw new InputError("max-findings must be a positive integer");
  }
  const token = getInput("github-token", env) ?? (env.GITHUB_TOKEN?.trim() || undefined);
  return {
    files: parseList(getInput("files", env)),
    baseFiles: parseList(getInput("base-files", env)),
    platform, locale, minSeverity, failOn,
    ignoreRules: parseList(getInput("ignore-rules", env)),
    includeMermaid: parseBoolean("include-mermaid", getInput("include-mermaid", env), true),
    maxFindings: Number(maxRaw),
    writeSummary: parseBoolean("write-summary", getInput("write-summary", env), true),
    annotate: parseBoolean("annotate", getInput("annotate", env), true),
    commentPr: parseBoolean("comment-pr", getInput("comment-pr", env), false),
    githubToken: token,
    workingDirectory: getInput("working-directory", env)
  };
}

export const parseActionInputs = parseInputs;

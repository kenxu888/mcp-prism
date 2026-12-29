export const ACTION_MANIFEST = {
  name: "MCP Prism",
  description: "Audit MCP client configs (Claude, Codex TOML, Cursor, VS Code, Windsurf, Cline) for security risks, Windows npx compatibility, and conflicts.",
  main: "packages/action/dist/action.cjs",
  using: "node20"
} as const;

export const ACTION_INPUT_NAMES = [
  "files", "base-files", "platform", "locale", "min-severity", "fail-on", "ignore-rules",
  "include-mermaid", "max-findings", "write-summary", "annotate", "comment-pr", "github-token", "working-directory"
] as const;

export const ACTION_OUTPUT_NAMES = [
  "score", "grade", "server-count", "high-risk-count", "conflict-count", "error-count", "warning-count",
  "info-count", "passed", "score-delta", "report-json-path", "report-markdown-path"
] as const;

export const INPUTS = ACTION_INPUT_NAMES;
export const OUTPUTS = ACTION_OUTPUT_NAMES;

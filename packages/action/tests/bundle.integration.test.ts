import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { clientWorkspace, testDirectory, writeConfig } from "./support.js";

describe("standalone action bundle", () => {
  it("runs with only Node.js and the bundled core", () => {
    const root = testDirectory();
    const result = spawnBundle(root, { GITHUB_STEP_SUMMARY: join(root, "summary.md"),
      INPUT_FAIL_ON: "none", INPUT_ANNOTATE: "false", INPUT_WRITE_SUMMARY: "true" });
    expect(result.status).toBe(0);
    expect(result.output).toContain("score=");
    expect(readFileSync(join(root, "summary.md"), "utf8")).toContain("MCP");
  });

  it("scans OpenCode, Zed and Gemini CLI and fails on the annotated trust setting", () => {
    const result = spawnBundle(clientWorkspace(), { "INPUT_FAIL-ON": "error", INPUT_ANNOTATE: "true" });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("::error file=.gemini/settings.json,line=5,title=MP-SEC-003");
    expect(result.output).toContain("server-count=3");
    expect(result.output).toContain("error-count=1");
    expect(result.output).toContain("passed=false");
    const reportPath = result.output.match(/^report-json-path=(.+)$/m)![1]!;
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    expect(report.workspace.files).toMatchObject([
      { path: ".gemini/settings.json", format: "gemini-cli" },
      { path: ".zed/settings.json", format: "zed" },
      { path: "opencode.jsonc", format: "opencode" }
    ]);
  });

  it("auto-discovers mixed JSON, TOML and YAML in the standalone bundle", () => {
    const root = testDirectory();
    writeConfig(root, ".codebuddy/mcp.json", '{"mcpServers":{"buddy":{"command":"node"}}}');
    writeConfig(root, ".codex/config.toml", '[mcp_servers.tools]\ncommand = "node"');
    writeConfig(root, "config.yml", "mcp_servers:\n  local:\n    command: node");
    writeConfig(root, "app/config.yaml", "app: demo");
    const result = spawnBundle(root, { INPUT_ANNOTATE: "false" });
    expect(result.status).toBe(0);
    expect(result.output).toContain("server-count=3");
    const reportPath = result.output.match(/^report-json-path=(.+)$/m)![1]!;
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    expect(report.workspace.files).toMatchObject([
      { path: ".codebuddy/mcp.json", format: "workbuddy" },
      { path: ".codex/config.toml", format: "codex-cli" },
      { path: "config.yml", format: "hermes" }
    ]);
  });

  it("contains every declared output and no package runtime require", () => {
    const bundle = readFileSync(resolveBundle(), "utf8");
    for (const output of ["score", "grade", "server-count", "high-risk-count", "conflict-count", "error-count",
      "warning-count", "info-count", "passed", "score-delta", "report-json-path", "report-markdown-path"]) {
      expect(bundle).toContain(output);
    }
    expect(bundle).not.toMatch(/require\(["'](?!node:)/u);
  });

  it("accepts the real hyphenated runner variable in the bundled entrypoint", () => {
    const root = testDirectory();
    writeFileSync(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { local: {} } }));
    const result = spawnBundle(root, { "INPUT_FAIL-ON": "none", INPUT_ANNOTATE: "false", "INPUT_WRITE-SUMMARY": "false" });
    expect(result.status).toBe(0);
    expect(result.output).toContain("error-count=1");
    expect(result.output).toContain("passed=true");
  });
});

function resolveBundle(): string {
  return join(process.cwd(), "dist", "action.cjs");
}

function spawnBundle(cwd: string, inputs: NodeJS.ProcessEnv) {
  const output = join(cwd, "output.txt");
  const env = { GITHUB_WORKSPACE: cwd, GITHUB_OUTPUT: output, ...inputs };
  // File descriptors keep the annotation stream available on Windows without anonymous pipes.
  const stdout = join(cwd, "stdout.txt");
  const stderr = join(cwd, "stderr.txt");
  const outFd = openSync(stdout, "w");
  const errFd = openSync(stderr, "w");
  try {
    const result = spawnSync(process.execPath, [resolveBundle()], {
      cwd, env, windowsHide: true, timeout: 10000, stdio: ["ignore", outFd, errFd]
    });
    if (result.error) throw result.error;
    return { status: result.status, stdout: readFileSync(stdout, "utf8"),
      stderr: readFileSync(stderr, "utf8"), output: readFileSync(output, "utf8") };
  } finally {
    closeSync(outFd);
    closeSync(errFd);
  }
}

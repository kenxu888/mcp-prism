import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("standalone action bundle", () => {
  it("runs with only Node.js and the bundled core", () => {
    const root = mkdtempSync(join(tmpdir(), "mcp-prism-bundle-"));
    try {
      const output = join(root, "output.txt");
      const summary = join(root, "summary.md");
      const env = { ...process.env, GITHUB_WORKSPACE: root, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
        INPUT_FAIL_ON: "none", INPUT_ANNOTATE: "false", INPUT_WRITE_SUMMARY: "true" };
      const bundle = resolveBundle();
      const result = spawnBundle(bundle, root, env);
      expect(result.status).toBe(0);
      expect(readFileSync(output, "utf8")).toContain("score=");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
    const root = mkdtempSync(join(tmpdir(), "mcp-prism-bundle-input-"));
    try {
      const config = join(root, ".mcp.json");
      writeFileSync(config, JSON.stringify({ mcpServers: { local: { command: "node", args: ["server.js"] } } }));
      const output = join(root, "output.txt");
      const env = { ...process.env, GITHUB_WORKSPACE: root, GITHUB_OUTPUT: output, "INPUT_FAIL-ON": "none",
        "INPUT_ANNOTATE": "false", "INPUT_WRITE-SUMMARY": "false" };
      const result = spawnBundle(resolveBundle(), root, env);
      expect(result.status).toBe(0);
      expect(readFileSync(output, "utf8")).toContain("passed=true");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

function resolveBundle(): string {
  return join(process.cwd(), "dist", "action.cjs");
}

function spawnBundle(bundle: string, cwd: string, env: NodeJS.ProcessEnv) {
  let result = spawnSync(process.execPath, [bundle], { cwd, env, encoding: "utf8" });
  if (process.platform === "win32" && (result.error?.code === "EPERM" || result.error?.message.includes("EPERM"))) {
    const outFd = openSync(join(cwd, "stdout.txt"), "w");
    const errFd = openSync(join(cwd, "stderr.txt"), "w");
    try {
      result = spawnSync(process.execPath, [bundle], { cwd, env, stdio: ["ignore", outFd, errFd] });
    } finally {
      closeSync(outFd);
      closeSync(errFd);
    }
  }
  return result;
}

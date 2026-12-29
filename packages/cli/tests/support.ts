import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { onTestFinished } from "vitest";
import { runCli, type CliIO } from "../src/index.js";

// Keep fixtures in the CLI test directory even on systems with a shared temp volume.
export function workspace() {
  const root = resolve("tests");
  const cwd = mkdtempSync(join(root, "case-"));
  onTestFinished(() => {
    if (dirname(cwd) === root) rmSync(cwd, { recursive: true, force: true });
  });
  function write(path: string, content: string) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    return file;
  }
  return { cwd, write, read: (path: string) => readFileSync(join(cwd, path), "utf8") };
}

export const clean = JSON.stringify({ mcpServers: { demo: { command: "node", args: ["demo.js"] } } });
export const invalid = JSON.stringify({ mcpServers: { demo: {} } });
export const portable = JSON.stringify({ mcpServers: { demo: { command: "npx", args: ["demo@1.0.0"] } } });

export async function run(args: string[], io: CliIO = {}) {
  let stdout = "";
  let stderr = "";
  const code = await runCli(args, {
    isTTY: false, env: {}, stdin: () => { throw new Error("Unexpected stdin read"); },
    stdout: chunk => { stdout += chunk; }, stderr: chunk => { stderr += chunk; }, ...io
  });
  return { code, stdout, stderr };
}

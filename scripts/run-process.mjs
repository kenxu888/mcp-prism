import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

// Some Windows sandboxes allow inherited file descriptors but deny new pipes.
function runWithFiles(command, args, options, tempDir) {
  const dir = mkdtempSync(join(tempDir, ".stdio-"));
  const stdout = join(dir, "stdout");
  const stderr = join(dir, "stderr");
  try {
    const fds = [];
    let result;
    try {
      fds.push(openSync(stdout, "w"));
      fds.push(openSync(stderr, "w"));
      result = spawnSync(command, args, { ...options, stdio: ["ignore", ...fds] });
    } finally {
      for (const fd of fds) closeSync(fd);
    }
    return { ...result, stdout: readFileSync(stdout, "utf8"), stderr: readFileSync(stderr, "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function spawnWithFallback(command, args, options, tempDir = options.cwd) {
  let result = spawnSync(command, args, options);
  if (process.platform === "win32" && result.error?.code === "EPERM") {
    result = runWithFiles(command, args, options, tempDir);
  }
  if (result.error) throw result.error;
  return result;
}

export function runProcess(command, args, cwd = process.cwd()) {
  const result = spawnWithFallback(command, args, {
    cwd, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.status !== 0) {
    throw new Error(`${command} failed (${result.signal ?? result.status}): ${result.stderr.trim()}`);
  }
  return result.stdout;
}

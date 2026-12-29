import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnWithFallback } from "./run-process.mjs";

const require = createRequire(import.meta.url);
const scripts = fileURLToPath(new URL(".", import.meta.url));
const temp = mkdtempSync(join(scripts, ".release-tests-"));
try {
  // Inherit the terminal so starting Vitest itself does not require pipes.
  const result = spawnWithFallback(process.execPath, [
    require.resolve("vitest/vitest.mjs"), "run", "--configLoader", "native",
    "--config", join(scripts, "vitest.config.mjs"), ...process.argv.slice(2)
  ], {
    cwd: join(scripts, ".."),
    stdio: "inherit",
    env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp }
  }, temp);
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}

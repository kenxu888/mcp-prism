import { createHash } from "node:crypto";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as standalone from "../build-standalone.mjs";
import { packageRelease } from "../package-release.mjs";
import * as processes from "../run-process.mjs";
import { createTarGz } from "../tar.mjs";
import * as zipWriter from "../zip.mjs";
import { unpackTarGz, unpackZip } from "./archives";

const { createZip, crc32, crc32Fallback } = zipWriter;
const root = fileURLToPath(new URL("../../", import.meta.url));
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const web = { "/index.html": "<title>工作台</title>\r\n", "/styles.css": "body {}", "/app.js": "void 0;" };
const quarantine = "xattr -dr com.apple.quarantine .";
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "release case-"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

function writeWeb(path = join(dir, "web")) {
  mkdirSync(path, { recursive: true });
  for (const [name, contents] of Object.entries(web)) writeFileSync(join(path, name), contents);
  return path;
}

function node(...args: string[]) {
  return processes.runProcess(process.execPath, args, dir);
}

describe("archive formats", () => {
  it("matches the standard CRC-32 check value with both implementations", () => {
    for (const compute of [crc32, crc32Fallback]) {
      expect(compute(Buffer.from("123456789"))).toBe(0xcbf43926);
      expect(compute(Buffer.alloc(0))).toBe(0);
    }
  });

  it("writes reproducible UTF-8 ZIP entries with Unix modes, including empty and binary files", () => {
    const entries = [
      { name: "工具/start.command", data: "echo 你好" },
      { name: "工具/run.sh", data: "" },
      { name: "工具/bin", data: Buffer.from([255, 0, 128]), executable: true },
      { name: "工具/README.txt", data: "说明" }
    ];
    const zip = createZip(entries);
    expect(zip.equals(createZip(entries))).toBe(true);
    const files = unpackZip(zip);
    expect([...files.values()].map(file => file.mode)).toEqual([0o100755, 0o100755, 0o100755, 0o100644]);
    for (const { name, data } of entries) expect(files.get(name)?.data).toEqual(Buffer.from(data));
  });

  it.each([
    "../bad", "a/../../b", "a\\..\\bad", "/root", "C:/bad", "C:relative", "\\\\host\\share",
    "a/.. /b", "a/./b", "a//b", "a\0b", "a/b:stream", ""
  ])("rejects an unsafe archive path %j", name => {
    expect(() => createZip([{ name, data: "test" }])).toThrow(/unsafe archive path/i);
  });

  it("rejects duplicate paths and names that exceed the ZIP byte limit", () => {
    const file = { name: "docs/file", data: "" };
    expect(() => createZip([file, file])).toThrow(/duplicate/i);
    expect(() => createZip([{ name: "文".repeat(22000), data: "" }])).toThrow(/ZIP32/);
  });

  it("writes deterministic ustar blocks and preserves data across the 512-byte boundary", () => {
    const entries = [
      { name: "app/bin", data: Buffer.alloc(513, 42), executable: true },
      { name: "app/doc", data: Buffer.alloc(512, 65) }
    ];
    const archive = createTarGz(entries);
    expect(archive.equals(createTarGz(entries))).toBe(true);
    const files = unpackTarGz(archive);
    expect(files.get("app/bin")).toEqual({ data: entries[0].data, mode: 0o755 });
    expect(files.get("app/doc")).toEqual({ data: entries[1].data, mode: 0o644 });
  });

  it("writes sorted SHA-256 lines, ignoring unrelated files and directories on repeat runs", () => {
    writeFileSync(join(dir, "z.zip"), "last");
    writeFileSync(join(dir, "a.tar.gz"), "first");
    writeFileSync(join(dir, "ignore.cjs"), "");
    mkdirSync(join(dir, "other.zip"));
    const hash = (value: string) => createHash("sha256").update(value).digest("hex");
    const expected = hash("first") + "  a.tar.gz\n" + hash("last") + "  z.zip\n";
    for (let i = 0; i < 2; i++) {
      node(join(root, "scripts/checksums.mjs"), dir);
      expect(readFileSync(join(dir, "SHA256SUMS.txt"), "utf8")).toBe(expected);
    }
  });
});

describe("standalone build and portable release", () => {
  it("captures child output and reports errors without leaving stdio files", () => {
    expect(node("--version").trim()).toBe(process.version);
    expect(() => node("-e", "console.error('failed to start'); process.exitCode = 2")).toThrow(/failed to start/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("builds the current sources with supplied assets, LF only and no shebang", () => {
    const { bundlePath, placeholder } = standalone.buildStandalone({ outDir: dir, webDistDir: writeWeb() });
    const code = readFileSync(bundlePath, "utf8");
    expect(code.startsWith('"use strict";')).toBe(true);
    expect(code.includes("\r")).toBe(false);
    expect(code.includes('"cli/bin.js"')).toBe(false);
    expect(code.includes("globalThis.__MCP_PRISM_WEB_ASSETS__ = " + JSON.stringify(web))).toBe(true);
    expect(node(bundlePath, "--version").trim()).toContain(version);
    if (!placeholder) expect(JSON.parse(node(bundlePath, "rules", "--format", "json")).length).toBeGreaterThan(0);
  });

  it("reports an incomplete web build before producing an unusable bundle", () => {
    const webDistDir = writeWeb();
    rmSync(join(webDistDir, "styles.css"));
    expect(() => standalone.buildStandalone({ outDir: dir, webDistDir })).toThrow(/styles\.css.*npm run build/);
    expect(existsSync(join(dir, "mcp-prism.cjs"))).toBe(false);
  });

  it("returns the absolute archive path beside the bundle for a relative outDir", () => {
    const output = join(dir, "nested output");
    const outDir = relative(process.cwd(), output);
    expect(isAbsolute(outDir)).toBe(false);
    const archive = packageRelease({ target: "portable", outDir, webDistDir: writeWeb() });
    expect(archive).toBe(join(output, "mcp-prism-portable.zip"));
    const files = unpackZip(readFileSync(archive));
    const bundle = readFileSync(join(output, "mcp-prism.cjs"));
    expect(files.get("mcp-prism-portable/mcp-prism.cjs")?.data.equals(bundle)).toBe(true);
  });

  it("builds from scratch on each run and includes all seven portable files and both macOS hints", () => {
    const writer = vi.spyOn(zipWriter, "createZip");
    const webDistDir = writeWeb();
    const options = { target: "portable", outDir: dir, webDistDir };
    const first = readFileSync(packageRelease(options));
    writeFileSync(join(dir, "mcp-prism.cjs"), "stale");
    writeFileSync(join(webDistDir, "app.js"), "/* updated asset */");
    const path = packageRelease(options);
    expect(basename(path)).toBe("mcp-prism-portable.zip");
    const zip = readFileSync(path);
    expect(zip.equals(first)).toBe(false);
    const files = unpackZip(zip);
    const prefix = "mcp-prism-portable/";
    const expected = ["mcp-prism.cjs", "mcp-prism.cmd", "mcp-prism", "Start-Workbench.bat",
      "Start-Workbench.command", "start-workbench.sh", "README.txt"];
    expect([...files.keys()].sort()).toEqual(expected.map(name => prefix + name).sort());
    const [entries] = writer.mock.lastCall!;
    const text = (name: string) => files.get(prefix + name)!.data.toString();
    for (const name of ["mcp-prism", "Start-Workbench.command", "start-workbench.sh"]) {
      expect(entries.find(entry => entry.name === prefix + name)?.executable).toBe(true);
      expect(files.get(prefix + name)?.mode).toBe(0o100755);
      expect(text(name)).toMatch(/^#!\/bin\/sh\n/);
      expect(text(name)).not.toContain("\r");
    }
    expect(text("mcp-prism.cjs").includes("updated asset")).toBe(true);
    expect(text("mcp-prism.cmd")).toContain('node "%~dp0mcp-prism.cjs" %*');
    expect(text("Start-Workbench.bat")).toContain("chcp 65001 >nul\r\n");
    expect(text("Start-Workbench.bat")).toContain(" ui %*");
    expect(text("mcp-prism")).toContain('"$@"');
    expect(text("Start-Workbench.command")).toContain('ui "$@"');
    expect(text("start-workbench.sh")).toContain('ui "$@"');
    const readme = text("README.txt");
    expect(readme).toContain(version);
    const sections = readme.split("中文");
    expect(sections).toHaveLength(2);
    for (const section of sections) expect(section.split("\n")).toContain(quarantine);
  });
});

// A separate tiny checkout exercises the real command-line entrypoints even
// while packages/cli in the main checkout contains only a version constant.
describe("isolated CLI integration", () => {
  const target = ["scripts/package-release.mjs", "--target", "portable"];
  const fixtureVersion = version + "-test";
  let archive: string;
  let source: string;

  beforeEach(() => {
    archive = join(dir, "dist/release/mcp-prism-portable.zip");
    const cli = join(dir, "packages/cli/src");
    const core = join(dir, "packages/core/src");
    source = join(cli, "cli.ts");
    for (const path of [join(dir, "scripts"), join(cli, "nested"), core]) mkdirSync(path, { recursive: true });
    for (const name of readdirSync(join(root, "scripts")).filter(name => name.endsWith(".mjs"))) {
      copyFileSync(join(root, "scripts", name), join(dir, "scripts", name));
    }
    writeFileSync(join(dir, "package.json"), JSON.stringify({ version: fixtureVersion }));
    writeWeb(join(dir, "apps/web/dist"));
    writeFileSync(join(core, "index.ts"), "export const catalog = [{ id: 1 }];");
    writeFileSync(join(cli, "bin.ts"), 'import "ignored-bin";');
    writeFileSync(join(cli, "nested/types.d.ts"), 'import "ignored-declaration";');
    writeFileSync(join(cli, "nested/index.ts"), 'export { catalog } from "@mcp-prism/core";');
    writeFileSync(source, [
      'import { catalog } from "./nested";',
      'import { basename } from "node:path";',
      'const assets = globalThis.__MCP_PRISM_WEB_ASSETS__;',
      'export async function runCli(args: string[]) {',
      '  if (args[0] === "--version") console.log("mcp-prism v" + ' + JSON.stringify(fixtureVersion) + ');',
      '  else if (args.join(" ") === "rules --format json") console.log(JSON.stringify(catalog));',
      '  else if (args[0] === "ui") console.log(JSON.stringify({ assets, file: basename(args[1]) }));',
      '  else return 2;',
      '  return 0;',
      '}'
    ].join("\r\n"));
  });

  it("links nested imports, embeds the assets before loading modules and honors a changed root version", () => {
    node(...target);
    const files = unpackZip(readFileSync(archive));
    const cli = join(dir, "extracted.cjs");
    writeFileSync(cli, files.get("mcp-prism-portable/mcp-prism.cjs")!.data);
    expect(files.get("mcp-prism-portable/README.txt")!.data.toString()).toContain(fixtureVersion);
    expect(JSON.parse(node(cli, "ui", "app/my file"))).toEqual({ assets: web, file: "my file" });
    expect(() => node(cli, "other")).toThrow(/\(2\)/);
  });

  it("stops before ZIP creation on version mismatch unless --skip-smoke is explicit", () => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ version }));
    expect(() => node(...target)).toThrow(/Version smoke test failed/);
    expect(existsSync(archive)).toBe(false);
    node(...target, "--skip-smoke");
    expect(existsSync(archive)).toBe(true);
  });

  it("starts the packaged CLI and workbench from a path containing spaces", () => {
    node(...target);
    const folder = join(dir, "mcp-prism-portable");
    mkdirSync(folder);
    for (const [name, file] of unpackZip(readFileSync(archive))) {
      writeFileSync(join(folder, basename(name)), file.data, { mode: file.mode & 0o777 });
    }
    const windows = process.platform === "win32";
    const launch = (name: string, args: string[]) => windows
      ? processes.runProcess("cmd.exe", ["/d", "/c", name, ...args], folder)
      : processes.runProcess(join(folder, name), args, dir);
    const cli = windows ? "mcp-prism.cmd" : "mcp-prism";
    expect(launch(cli, ["--version"]).trim()).toBe("mcp-prism v" + fixtureVersion);
    const workbench = windows ? "Start-Workbench.bat" :
      process.platform === "darwin" ? "Start-Workbench.command" : "start-workbench.sh";
    expect(JSON.parse(launch(workbench, ["docs/input"]))).toEqual({ assets: web, file: "input" });
  });

  it("does not archive an invalid rules response", () => {
    writeFileSync(source, readFileSync(source, "utf8").replace("JSON.stringify(catalog)", '"bad json"'));
    expect(() => node(...target)).toThrow(/SyntaxError/);
    expect(existsSync(archive)).toBe(false);
  });

  it.each([
    ['import "unavailable-package";', /Unresolved import/],
    ["require(process.argv[2]);", /Dynamic import/]
  ])("rejects unsupported dependencies in %s", (contents, error) => {
    writeFileSync(source, contents);
    expect(() => node("scripts/build-standalone.mjs")).toThrow(error);
  });
});

const targets = [
  { os: "windows-latest", platform: "win32", arch: "x64", target: "win-x64", ext: "zip", launcher: "Start-Workbench.bat" },
  { os: "macos-latest", platform: "darwin", arch: "arm64", target: "macos-arm64", ext: "tar.gz", launcher: "Start-Workbench.command" },
  { os: "macos-15-intel", platform: "darwin", arch: "x64", target: "macos-x64", ext: "tar.gz", launcher: "Start-Workbench.command" },
  { os: "ubuntu-latest", platform: "linux", arch: "x64", target: "linux-x64", ext: "tar.gz", launcher: "start-workbench.sh" }
];

describe("native SEA releases", () => {
  it("provides actionable guidance before building when Node lacks --build-sea", () => {
    vi.spyOn(processes, "runProcess").mockReturnValue("Usage: node");
    expect(() => packageRelease({ target: "sea", outDir: dir })).toThrow(/Node\.js 26.*--build-sea.*package:portable/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("rejects an unknown target or a platform that does not match the host", () => {
    vi.spyOn(processes, "runProcess").mockReturnValue("--build-sea");
    expect(() => packageRelease({ target: "other", outDir: dir })).toThrow(/--target/);
    expect(() => packageRelease({ target: "sea", platformId: "other", outDir: dir })).toThrow(/matching host/);
  });

  it.each(targets)("runs build, signing and smoke checks before archiving $target", spec => {
    const { platform, arch, target, ext, launcher } = spec;
    vi.stubGlobal("process", Object.create(process, { platform: { value: platform }, arch: { value: arch } }));
    const prefix = "mcp-prism-" + target;
    const archive = join(dir, prefix + "." + ext);
    const binary = platform === "win32" ? "mcp-prism.exe" : "mcp-prism";
    const bundlePath = join(dir, "mcp-prism.cjs");
    vi.spyOn(standalone, "buildStandalone").mockReturnValue({ bundlePath, placeholder: false });
    const calls: string[] = [];
    vi.spyOn(processes, "runProcess").mockImplementation((command: string, args: string[], cwd: string) => {
      expect(existsSync(archive)).toBe(false);
      calls.push(args[0]);
      if (args[0] === "--help") return "--build-sea";
      const output = join(cwd, binary);
      if (args[0] === "--build-sea") {
        expect(command).toBe(process.execPath);
        expect(args).toEqual(["--build-sea", "sea-config.json"]);
        expect(JSON.parse(readFileSync(join(cwd, args[1]), "utf8"))).toMatchObject({
          main: bundlePath, output, disableExperimentalSEAWarning: true, useCodeCache: false
        });
        writeFileSync(output, "native binary");
        return "";
      }
      if (command === "codesign") {
        expect(args).toEqual(["--force", "--sign", "-", output]);
        return "";
      }
      expect(command).toBe(output);
      if (args[0] === "--version") return version + "\n";
      expect(args).toEqual(["rules", "--format", "json"]);
      return JSON.stringify([{ id: 1 }]);
    });

    expect(packageRelease({ target: "sea", platformId: target, outDir: dir })).toBe(archive);
    expect(calls).toEqual(["--help", "--build-sea", ...(platform === "darwin" ? ["--force"] : []), "--version", "rules"]);
    expect(readdirSync(dir)).toEqual([basename(archive)]);
    const contents = readFileSync(archive);
    const files = ext === "zip" ? unpackZip(contents) : unpackTarGz(contents);
    const get = (name: string) => files.get(prefix + "/" + name)!;
    expect(files.size).toBe(3);
    expect(get(binary).data.toString()).toBe("native binary");
    expect(get(binary).mode & 0o777).toBe(0o755);
    expect(get(launcher).data.toString()).toContain(" ui ");
    expect(get(launcher).mode & 0o777).toBe(platform === "win32" ? 0o644 : 0o755);
    const readme = get("README.txt").data.toString();
    expect(readme).toContain(version);
    if (platform === "darwin") expect(readme.split("\n").filter(line => line === quarantine)).toHaveLength(2);
  });
});

describe("GitHub release workflow", () => {
  const workflow = readFileSync(join(root, ".github/workflows/release.yml"), "utf8").replace(/\r\n/g, "\n");
  const native = workflow.split("  build-native:\n")[1].split("  build-portable:\n")[0];
  const portable = workflow.split("  build-portable:\n")[1].split("  publish:\n")[0];
  const publish = workflow.split("  publish:\n")[1];

  it("uses v4 of each official action in all release jobs", () => {
    const actions = (job: string) => Array.from(job.matchAll(/- uses: actions\/(\S+)/g), match => match[1]);
    const common = ["checkout@v4", "setup-node@v4"];
    expect(actions(native)).toEqual([...common, "upload-artifact@v4"]);
    expect(actions(portable)).toEqual([...common, "upload-artifact@v4"]);
    expect(actions(publish)).toEqual([...common, "download-artifact@v4"]);
  });

  it("builds all workspaces after installation and before packaging each target", () => {
    for (const job of [native, portable]) {
      const steps = job.split("\n").map(line => line.trim());
      const install = steps.indexOf("- run: npm ci");
      const build = steps.indexOf("- run: npm run build");
      expect(install).toBeGreaterThanOrEqual(0);
      expect(build).toBeGreaterThan(install);
      expect(build).toBeLessThan(steps.findIndex(step => step.startsWith("- run: npm run package:")));
    }
  });

  it("builds all four native archives on matching Node 26 runners", () => {
    expect(native).toContain("node-version: 26");
    expect(native).toContain("fail-fast: false");
    for (const { os, target, ext } of targets) {
      expect(native).toContain("{ os: " + os + ", target: " + target + ", ext: " + ext + " }");
      expect(publish).toContain(target + "." + ext);
    }
    expect(native).toContain("npm run package:sea -- --platform-id ${{ matrix.target }}");
    expect(native).toContain("dist/release/mcp-prism-${{ matrix.target }}.${{ matrix.ext }}");
  });

  it("builds and uploads the portable ZIP on Ubuntu with Node 22", () => {
    expect(portable).toContain("runs-on: ubuntu-latest");
    expect(portable).toContain("node-version: 22");
    expect(portable).toContain("npm run package:portable");
    expect(portable).toContain("dist/release/mcp-prism-portable.zip");
  });

  it("publishes only version tags, merges archives, checks hashes and supports re-runs", () => {
    expect(workflow).toContain('tags: ["v*"]');
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("contents: write");
    expect(publish).toContain("needs: [build-native, build-portable]");
    expect(publish).toContain("if: startsWith(github.ref, 'refs/tags/v')");
    expect(publish).toContain("merge-multiple: true");
    expect(publish).toContain("node scripts/checksums.mjs release-assets");
    expect(publish).toContain("sha256sum --check SHA256SUMS.txt");
    expect(publish).toMatch(/gh release upload .*release-assets\/\* --clobber/);
    expect(publish).toMatch(/gh release create .*release-assets\/\*/);
  });
});

import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildStandalone, releaseDir } from "./build-standalone.mjs";
import { runProcess } from "./run-process.mjs";
import { createTarGz } from "./tar.mjs";
import { createZip } from "./zip.mjs";

const platforms = {
  "win32-x64": "win-x64",
  "darwin-arm64": "macos-arm64",
  "darwin-x64": "macos-x64",
  "linux-x64": "linux-x64"
};
function hostPlatform() {
  return platforms[process.platform + "-" + process.arch];
}

function checkSeaSupport(platformId) {
  const help = runProcess(process.execPath, ["--help"], fileURLToPath(new URL(".", import.meta.url)));
  if (!help.includes("--build-sea")) {
    throw new Error("Native SEA packaging requires Node.js 26 with --build-sea. Upgrade Node.js or run npm run package:portable.");
  }
  if (!platformId || platformId !== hostPlatform()) {
    throw new Error(`Cannot build ${platformId ?? "SEA"} on ${process.platform}-${process.arch}. Use a matching host for ${Object.values(platforms).join(", ")}.`);
  }
}

function buildSea(bundlePath, directory) {
  const binary = process.platform === "win32" ? "mcp-prism.exe" : "mcp-prism";
  const output = join(directory, binary);
  writeFileSync(join(directory, "sea-config.json"), JSON.stringify({
    main: bundlePath,
    output,
    disableExperimentalSEAWarning: true,
    useCodeCache: false
  }));
  runProcess(process.execPath, ["--build-sea", "sea-config.json"], directory);
  if (process.platform !== "win32") chmodSync(output, 0o755);
  if (process.platform === "darwin") runProcess("codesign", ["--force", "--sign", "-", output], directory);
  return output;
}

function smokeTest(command, args, cwd, expectedVersion) {
  const version = runProcess(command, [...args, "--version"], cwd).trim();
  if (version.replace(/^(?:mcp-prism\s+)?v?/, "") !== expectedVersion) {
    throw new Error(`Version smoke test failed: expected ${expectedVersion}, got ${version}`);
  }
  const json = runProcess(command, [...args, "rules", "--format", "json"], cwd);
  const catalog = JSON.parse(json);
  const rules = catalog?.rules ?? catalog;
  if (!Array.isArray(rules) || rules.length === 0) throw new Error("Rules smoke test returned no rules");
}

function readme(version, portable) {
  const windows = portable || process.platform === "win32";
  const mac = portable || process.platform === "darwin";
  const linux = portable || process.platform === "linux";
  const launchers = [
    windows && "Windows: Start-Workbench.bat",
    mac && "macOS: Start-Workbench.command",
    linux && "Linux: ./start-workbench.sh"
  ].filter(Boolean).join("\n");
  const cli = windows ? (portable ? ".\\mcp-prism.cmd" : ".\\mcp-prism.exe") : "./mcp-prism";
  return `mcp-prism ${version}

English
${portable ? "Install Node.js 20 or later and make sure node is on PATH." : "Node.js is included."}
Extract the entire archive. Start the local workbench using the launcher for your system.
${launchers}
For CLI help, open a terminal in this folder and run ${cli} --help.${portable ? " On macOS/Linux run ./mcp-prism --help." : ""}
${mac ? `If macOS blocks a download you have verified and trust, run this in the extracted folder:
xattr -dr com.apple.quarantine .
` : ""}
中文
${portable ? "请先安装 Node.js 20 或更高版本，并确保可从命令行运行 node。" : "已内置 Node.js。"}
请完整解压，再用对应系统的启动脚本打开本地工作台。
${launchers}
在当前目录打开终端，运行 ${cli} --help 查看命令行帮助。${portable ? "在 macOS/Linux 上运行 ./mcp-prism --help。" : ""}
${mac ? `若 macOS 拦截启动，请先确认下载来源可信并完成校验，然后在解压目录中运行以下命令。
xattr -dr com.apple.quarantine .
` : ""}`;
}

function launchers(portable) {
  const entries = [];
  if (portable) {
    entries.push(
      { name: "mcp-prism.cmd", data: '@echo off\r\nnode "%~dp0mcp-prism.cjs" %*\r\n' },
      { name: "mcp-prism", executable: true, data: `#!/bin/sh
dir=$(CDPATH= cd -P "$(dirname "$0")" && pwd) || exit 1
exec node "$dir/mcp-prism.cjs" "$@"
` }
    );
  }
  if (portable || process.platform === "win32") {
    const command = portable ? 'node "%~dp0mcp-prism.cjs"' : '"%~dp0mcp-prism.exe"';
    entries.push({
      name: "Start-Workbench.bat",
      data: [
        "@echo off", "setlocal", "chcp 65001 >nul", 'pushd "%~dp0" || exit /b 1',
        command + " ui %*", 'set "status=%errorlevel%"', "popd",
        'if not "%status%"=="0" pause', "exit /b %status%", ""
      ].join("\r\n")
    });
  }
  const start = `#!/bin/sh
CDPATH= cd -P "$(dirname "$0")" || exit 1
exec ./mcp-prism ui "$@"
`;
  if (portable || process.platform === "darwin") entries.push({ name: "Start-Workbench.command", executable: true, data: start });
  if (portable || process.platform === "linux") entries.push({ name: "start-workbench.sh", executable: true, data: start });
  return entries;
}

export function packageRelease({ target, platformId = hostPlatform(), outDir = releaseDir, webDistDir, skipSmoke = false }) {
  if (target !== "portable" && target !== "sea") throw new Error("Specify --target portable or --target sea");
  const portable = target === "portable";
  if (!portable) checkSeaSupport(platformId);

  const { version: expectedVersion } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const resolvedOut = resolve(outDir);
  const { bundlePath, placeholder } = buildStandalone({ outDir: resolvedOut, webDistDir });
  const directory = mkdtempSync(join(dirname(bundlePath), ".package-"));
  try {
    const program = portable ? bundlePath : buildSea(bundlePath, directory);
    if (!skipSmoke && !placeholder) {
      smokeTest(portable ? process.execPath : program, portable ? [program] : [], directory, expectedVersion);
    } else {
      console.warn("Skipping smoke tests: " + (skipSmoke ? "--skip-smoke" : "CLI placeholder"));
    }

    const name = "mcp-prism-" + (portable ? "portable" : platformId);
    const files = [
      { name: basename(program), data: readFileSync(program), executable: !portable },
      ...launchers(portable),
      { name: "README.txt", data: readme(expectedVersion, portable) }
    ].map(file => ({ ...file, name: name + "/" + file.name }));
    const zip = portable || process.platform === "win32";
    const path = join(resolvedOut, name + (zip ? ".zip" : ".tar.gz"));
    writeFileSync(path, zip ? createZip(files) : createTarGz(files));
    return path;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    target: { type: "string" },
    "platform-id": { type: "string" },
    "out-dir": { type: "string" },
    "web-dist-dir": { type: "string" },
    "skip-smoke": { type: "boolean" }
  } });
  console.log(packageRelease({
    target: values.target,
    platformId: values["platform-id"],
    outDir: values["out-dir"],
    webDistDir: values["web-dist-dir"],
    skipSmoke: values["skip-smoke"]
  }));
}

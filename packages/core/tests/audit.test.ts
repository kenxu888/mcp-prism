import { describe, expect, it } from "vitest";
import { analyzeMcp, CORE_VERSION } from "../src/audit.js";
import { isSensitiveEnvKey, RULE_CATALOG } from "../src/rules.js";
import type { McpFileInput } from "../src/types.js";
import { config, headerKey, one, placeholder, withQuery } from "./fixtures.js";

const ref = "$" + "{env:SERVICE_TOKEN}";
const local = { command: "tool" };
const remote = { url: "https://example.org/mcp" };
const web = (fields = remote) => config({ x: fields }, ".cursor/mcp.json");
const clean = one(local);
const pair = (command: string) => [config({ x: local }, "a.json"), config({ x: { command } }, "b.json")];
const cases: [string, McpFileInput[], McpFileInput[]][] = [
  ["MP-SEC-001", [one({ ...local, env: { SERVICE_TOKEN: placeholder } })], [one({ ...local, env: { SERVICE_TOKEN: ref } })]],
  ["MP-SEC-002", [one({ ...remote, headers: { [headerKey]: placeholder } })], [one({ ...remote, headers: { [headerKey]: ref } })]],
  ["MP-SEC-003", [one({ ...local, alwaysAllow: ["*"] })], [one({ ...local, alwaysAllow: ["read"] })]],
  ["MP-SEC-004", [one({ ...local, args: ["filesystem", "/"] })], [one({ ...local, args: ["filesystem", "/work"] })]],
  ["MP-SEC-005", [one({ command: "docker", args: ["run", "--privileged", "image"] })],
    [one({ command: "docker", args: ["run", "--rm", "image"] })]],
  ["MP-SEC-006", [web({ url: withQuery() })], [web({ url: remote.url + "?page=2" })]],
  ["MP-SEC-007", [web({ url: "http://example.org/mcp" })], [web({ url: "http://127.0.0.1:4000" })]],
  ["MP-SEC-008", [one({ command: "bash" })], [clean]],
  ["MP-COMPAT-001", [one({ command: "npx" })], [one({ command: "cmd", args: ["/c", "npx"] })]],
  ["MP-COMPAT-002", [one({ command: "cmd.exe", args: ["/C", "uvx"] })], [one({ command: "uvx" })]],
  ["MP-COMPAT-003", [config({ x: local }, ".vscode/mcp.json")], [{ path: ".vscode/mcp.json", content: '{"servers":{}}' }]],
  ["MP-COMPAT-004", [config({ x: remote }, "windsurf.json")], [config({ x: { serverUrl: remote.url } }, "windsurf.json")]],
  ["MP-COMPAT-005", [one(remote)], [web()]],
  ["MP-REL-001", [one({ command: "npx", args: ["tool"] })], [one({ command: "npx", args: ["tool@1.2.3"] })]],
  ["MP-REL-002", [one({ ...local, ...remote })], [one(local)]],
  ["MP-REL-003", [web({ url: "relative" })], [web()]],
  ["MP-REL-004", [one({ ...local, timeout: -1 })], [one({ ...local, timeout: 1 })]],
  ["MP-REL-005", [{ path: "bad.json", content: "{\n!" }], [clean]],
  ["MP-CONF-001", pair("other"), pair("tool")],
  ["MP-CONF-002", [config({ fs: local, filesystem: local })], [config({ fs: local, filesystem: { ...local, disabled: true } })]],
  ["MP-HYG-001", [one({ ...local, enabled: false })], [one({ ...local, enabled: true })]],
  ["MP-HYG-002", [one({ ...local, env: { LABEL: "" } })], [one({ ...local, env: { LABEL: "hello" } })]]
];

describe("rule coverage", () => {
  it("matches the published catalog exactly", () => {
    expect(cases).toHaveLength(22);
    expect(RULE_CATALOG.map(r => r.ruleId)).toEqual(cases.map(([id]) => id));
  });

  it.each(cases)("%s triggers with localized guidance and a fix", (id, files) => {
    const issue = analyzeMcp(files).findings.find(f => f.ruleId === id);
    expect(issue?.location.line).toBeGreaterThan(0);
    expect(issue?.location.file).toBeTruthy();
    expect(issue?.titleZh).toBeTruthy();
    expect(issue?.messageZh).toBeTruthy();
    expect(issue?.recommendationZh).toBeTruthy();
    expect(issue?.fixSnippet).toBeTruthy();
    expect(issue?.fixSnippet?.includes(placeholder)).toBe(false);
  });
  it.each(cases)("%s excludes the corresponding safe case", (id, _, files) => {
    expect(analyzeMcp(files).findings.some(f => f.ruleId === id)).toBe(false);
  });

  it.each(["FILE", "PATH", "DIR", "ENV", "VAR", "NAME", "HEADER", "ENABLED", "URL", "HOST", "PORT", "TIMEOUT", "TTL"])(
    "excludes the safe suffix %s", suffix => expect(isSensitiveEnvKey("SERVICE_TOKEN_" + suffix)).toBe(false)
  );

  it("handles naming styles without matching arbitrary substrings", () => {
    for (const key of ["SERVICE_TOKEN", "clientSecret", "MY_KEY", "db-password", "privateKey"]) {
      expect(isSensitiveEnvKey(key)).toBe(true);
    }
    for (const key of ["LABEL", "MONKEY", "KEYBOARD", "serviceTokenFile"]) expect(isSensitiveEnvKey(key)).toBe(false);
  });

  it("reports the original source line for a nested value, an argument and a misplaced root", () => {
    const content = ["[mcp_servers.a]", "command='npx'", "args=[", "'filesystem',", "'/'", "]",
      "[mcp_servers.a.env]", "SERVICE_TOKEN='" + placeholder + "'"].join("\n");
    const findings = analyzeMcp([{ path: "config.toml", content }]).findings;
    const line = (id: string) => findings.find(f => f.ruleId === id)?.location.line;
    expect(line("MP-SEC-001")).toBe(8);
    expect(line("MP-SEC-004")).toBe(5);
    expect(line("MP-REL-001")).toBe(4);
    const wrong = analyzeMcp([config({ x: local }, ".vscode/mcp.json")]);
    expect(wrong.findings[0]?.location.line).toBe(2);
  });

  it("handles container socket mounts, root drives and URL user information", () => {
    const endpoint = ["https://", ["demo", placeholder].join(":"), "@", "example.org"].join("");
    const files = [config({
      fs: { ...local, args: ["D:\\"] }, image: { command: "docker", args: ["run", "-v", "/var/run/docker.sock:/socket"] },
      web: { url: endpoint }
    })];
    const report = analyzeMcp(files);
    expect(report.findings.map(f => f.ruleId)).toEqual(expect.arrayContaining(["MP-SEC-004", "MP-SEC-005", "MP-SEC-006"]));
    expect(JSON.stringify(report.findings).includes(placeholder)).toBe(false);
  });
});

describe("scoring and filters", () => {
  it("keeps a hardened configuration at A", () => {
    const report = analyzeMcp([one({ command: "node", args: ["server.js"], env: { SERVICE_TOKEN: ref } })]);
    expect(report.version).toBe(CORE_VERSION);
    expect(report.summary).toMatchObject({
      grade: "A", fileCount: 1, serverCount: 1, clientCount: 1, enabledServerCount: 1, highRiskCount: 0, errorCount: 0
    });
    expect(report.summary.score).toBeGreaterThanOrEqual(95);
    expect(report.summary.categoryScores.map(c => c.score)).toEqual([100, 100, 100, 100, 100]);
  });

  it("caps repeated deductions and clamps the total", () => {
    const env = Object.fromEntries(Array.from({ length: 100 }, (_, i) => ["SERVICE_" + i + "_TOKEN", placeholder]));
    expect(analyzeMcp([one({ ...local, env })]).summary).toMatchObject({ errorCount: 100, score: 64, grade: "D" });
    const all = analyzeMcp(cases.flatMap(([, files]) => files));
    expect(all.summary).toMatchObject({ score: 0, grade: "F" });
  });

  it("grades intermediate scores", () => {
    const file = one({ ...local, env: { SERVICE_TOKEN: placeholder } });
    expect(analyzeMcp([file]).summary).toMatchObject({ score: 82, grade: "B" });
    expect(analyzeMcp([file, web({ url: "http://example.org" })]).summary).toMatchObject({ score: 72, grade: "C" });
  });

  it("sorts deterministically and excludes ignored rules from scoring and topology", () => {
    const issue = { command: "npx", args: ["sample"], enabled: false, autoApprove: ["*"] };
    const files = [config({ a: issue }, "z.json"), config({ b: issue, c: issue }, "a.json")];
    const report = analyzeMcp(files);
    expect(report.findings.map(f => f.ruleId)).toEqual(
      ["MP-SEC-003", "MP-COMPAT-001", "MP-REL-001", "MP-HYG-001"].flatMap(id => [id, id, id])
    );
    expect(report.findings.slice(0, 3).map(f => f.serverName)).toEqual(["b", "c", "a"]);
    const ignored = analyzeMcp(files, { ignoreRules: ["MP-SEC-003"] });
    expect(ignored.summary).toMatchObject({ errorCount: 0, warningCount: 6, infoCount: 3 });
    expect(ignored.summary.score).toBeGreaterThan(report.summary.score);
    expect(ignored.summary.score).toBeLessThan(100);
    const filtered = analyzeMcp(files, { minSeverity: "error", ignoreRules: ["MP-SEC-003"] });
    expect(filtered.findings).toEqual([]);
    expect(filtered.summary).toEqual(ignored.summary);
    expect(filtered.topology).toEqual(ignored.topology);
    expect(filtered.topology.nodes.find(n => n.kind === "server")).toMatchObject({ severity: "warning", findingCount: 3 });
  });

  it.each(["error", "warning", "info"] as const)("only filters returned findings at %s severity", minSeverity => {
    const files = [one({ command: "bash", autoApprove: ["*"], disabled: true })];
    const full = analyzeMcp(files);
    const visible = analyzeMcp(files, { minSeverity });
    const levels = ["error", "warning", "info"];
    expect(visible.findings.map(f => f.severity)).toEqual(levels.slice(0, levels.indexOf(minSeverity) + 1));
    expect(visible.summary).toEqual(full.summary);
    expect(visible.topology).toEqual(full.topology);
    expect(visible.topology.nodes.find(n => n.kind === "server")?.findingCount).toBe(3);
  });

  it("checks compatibility for the selected platform", () => {
    const files = [config({ a: { command: "uvx" }, b: { command: "cmd", args: ["/c", "npx"] } })];
    expect(analyzeMcp(files, { targetPlatform: "windows" }).findings.map(f => f.ruleId)).toEqual(["MP-COMPAT-001"]);
    expect(analyzeMcp(files, { targetPlatform: "posix" }).findings.map(f => f.ruleId)).toEqual(["MP-COMPAT-002"]);
  });
});

describe("command and directory scope", () => {
  it.each(["/workspace/my-command-app", "/data/sh/docs", "C:\\data\\cmd\\docs", "/work/bash/source", "/tools/terminal"])(
    "does not infer shell access from a filesystem argument (%#)", path => {
      const report = analyzeMcp([one({ command: "npx", args: ["-y", "server-filesystem@1.2.3", path] })]);
      expect(report.workspace.servers[0]).toMatchObject({ capabilities: ["filesystem"], riskLevel: "medium" });
      expect(report.findings.some(f => f.ruleId === "MP-SEC-008")).toBe(false);
    }
  );

  it("separates shell identity from URL paths, script directories and unrelated options", () => {
    const report = analyzeMcp([config({
      web: { url: "https://example.org/shell" },
      app: { command: "node", args: ["/workspace/my-command-app/main.js"] },
      other: { command: "tool", args: ["-Command", "git"] }
    })]);
    expect(report.workspace.servers.some(s => s.capabilities.includes("shell"))).toBe(false);
    expect(report.workspace.servers[2]?.capabilities).toContain("git");
  });

  it("retains shell detection for names, packages, direct and wrapped shell invocations", () => {
    const report = analyzeMcp([config({
      terminal: { command: "tool" },
      pkg: { command: "npx", args: ["server-shell"] },
      script: { command: "/bin/sh", args: ["-c", "tool"] },
      win: { command: "powershell.exe", args: ["-Command", "tool"] },
      wrapped: { command: "cmd", args: ["/c", "pwsh", "-Command", "tool"] }
    })]);
    expect(report.workspace.servers.every(s => s.capabilities.includes("shell") && s.riskLevel === "high")).toBe(true);
    expect(report.findings.filter(f => f.ruleId === "MP-SEC-008")).toHaveLength(5);
  });

  it.each(["pnpx", "npm", "yarn"])("checks bare %s only on the relevant platform", command => {
    const files = [one({ command, args: ["run", "tool"] })];
    const win = analyzeMcp(files, { targetPlatform: "windows" });
    expect(win.findings.map(f => f.ruleId)).toContain("MP-COMPAT-001");
    expect(analyzeMcp(files, { targetPlatform: "posix" }).findings).toEqual([]);
    const wrapped = one({ command: "cmd.exe", args: ["/c", command, "run", "tool"] });
    expect(analyzeMcp([wrapped], { targetPlatform: "windows" }).findings).toEqual([]);
  });

  it.each(["/", "C:\\", "~", "~/", "/etc", "/etc/", "/root", "/Users/", "/home", "C:\\Users",
    "C:\\Windows\\", "d:/users/", "--root=/home/"])("flags broad filesystem scope (%#)", path => {
    const report = analyzeMcp([one({ command: "tool", args: ["filesystem", "/work/project/", path] })]);
    const issue = report.findings.find(f => f.ruleId === "MP-SEC-004");
    expect(issue?.location.line).toBe(8);
    expect(report.workspace.servers[0]?.riskLevel).toBe("high");
  });

  it.each(["/Users/dev/my-project", "/home/dev", "/etc/tool/", "/root/work", "~/project", "C:\\Users\\dev",
    "C:\\Windows\\Temp", "/homework", "--root=/home/project"])("excludes narrower scopes (%#)", path => {
    const report = analyzeMcp([one({ command: "tool", args: ["filesystem", path] })]);
    expect(report.findings.some(f => f.ruleId === "MP-SEC-004")).toBe(false);
    expect(report.workspace.servers[0]?.riskLevel).toBe("medium");
  });

  it("requires filesystem capability before treating a path as broad access", () => {
    expect(analyzeMcp([one({ command: "tool", args: ["/home"] })]).findings).toEqual([]);
  });
});

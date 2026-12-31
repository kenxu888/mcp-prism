import { describe, expect, it, vi } from "vitest";
import { mount } from "../src/controller.js";
import { browserDom } from "./browser.js";
import { CLIENT_FORMATS, analyzeMcp, formatDiffMarkdown, formatTopologyMermaid, type ClientFormat } from "@mcp-prism/core";
import {
  WEB_VERSION, analyze, compare, convert, createState, loadPreset, newConfig, presetFiles, presets, renderApp, renderAudit,
  renderConvert, renderDiff, renderDiffResults, renderGraph, renderTopology, targetName, views,
  type Preset, type View
} from "../src/index.js";
import { clientIcon, highlight } from "../src/html.js";
import { renderFindings } from "../src/audit.js";
import { validateMarkup } from "./markup.js";

describe("workspace", () => {
  it("ships v0.3.0 with five presets and five views", () => {
    expect(WEB_VERSION).toBe("0.3.0");
    expect(Object.keys(presets)).toEqual(["conflict", "windows", "hardening", "quad_syntax", "zed_cherry"]);
    expect(Object.keys(views)).toEqual(["audit", "convert", "templates", "topology", "diff"]);
  });

  it("audits all four syntaxes and ignores the Goose builtin", () => {
    const state = createState();
    loadPreset(state, "quad_syntax");
    const { workspace, findings } = analyze(state);
    expect(workspace.files.map(f => f.syntax)).toEqual(["json", "toml", "yaml", "yaml", "json", "json", "jsonc"]);
    expect(workspace.files[2]).toMatchObject({ format: "goose", serverCount: 2 });
    expect(workspace.files[3]?.format).toBe("hermes");
    expect(findings.some(f => f.client === "qwen-code" && f.ruleId === "MP-SEC-003")).toBe(true);
    for (const active of [2, 3]) {
      state.active = active;
      expect(renderApp(state)).toContain('class="tok-marker"');
    }
    expect(newConfig("goose.yml").content).toBe("extensions:\n");
    expect(newConfig("local.YAML").content).toBe("mcp_servers:\n");
  });

  it("escapes YAML scalars and recognizes both variable forms", () => {
    const html = highlight('args:\n  - "${HOME}"\n  - {env:TOKEN}\nport: 42\nenabled: true # <ok>', "yaml");
    for (const kind of ["key", "marker", "string", "comment"]) expect(html).toContain("tok-" + kind);
    expect(html.match(/tok-variable/g)).toHaveLength(2);
    expect(html.match(/tok-literal/g)).toHaveLength(2);
    expect(html).toContain("&lt;ok&gt;");
  });

  it("opens on an actual cross-client conflict and covers every requested capability", () => {
    const state = createState();
    expect(state.files.map(f => f.path)).toEqual([
      "claude_desktop_config.json", "opencode.json", "~/.codex/config.toml", "~/.gemini/settings.json"
    ]);
    const { summary, topology, findings, workspace } = analyze(state);
    expect(summary).toMatchObject({ clientCount: 4, serverCount: 9, highRiskCount: 3, conflictCount: 1 });
    expect(workspace.files.map(f => f.rootKey)).toEqual(["mcpServers", "mcp", "mcp_servers", "mcpServers"]);
    expect(JSON.parse(state.files[1]!.content).mcp).toMatchObject({
      filesystem: { type: "local", command: ["node", "./filesystem.js", "./docs"], environment: { LOG_LEVEL: "info" } },
      "cloud-search": { type: "remote", url: expect.any(String) }
    });
    expect(JSON.parse(state.files[3]!.content).mcpServers.research).toMatchObject({ httpUrl: expect.any(String), trust: true });
    const trust = findings.find(f => f.ruleId === "MP-SEC-003")!;
    expect(trust.client).toBe("gemini-cli");
    expect(state.files[3]!.content.split("\n")[trust.location.line - 1]).toContain('"trust": true');
    expect(findings.map(f => f.ruleId)).toEqual(expect.arrayContaining(["MP-SEC-004", "MP-COMPAT-001", "MP-REL-001", "MP-CONF-001"]));
    expect(topology.nodes.flatMap(n => n.domain ?? []).sort()).toEqual(
      ["browser", "cloud", "database", "filesystem", "git", "memory", "network", "shell"]);
    expect(renderApp(state)).toContain("100% 浏览器本地分析，配置永不上传");
  });

  it("normalizes nested Zed commands and both remote URL fields, respecting Cherry's inactive flag", () => {
    const state = createState();
    loadPreset(state, "zed_cherry");
    const { workspace, summary } = analyze(state);
    expect(workspace.files.map(f => f.format)).toEqual(["zed", "antigravity", "cherry-studio"]);
    const command = JSON.parse(state.files[0]!.content).context_servers.notes.command;
    expect(command).toEqual({ path: "node", args: ["./notes.js", "./docs"], env: { LANG: "en_US.UTF-8" } });
    expect(workspace.servers).toMatchObject([
      { command: command.path, args: command.args, env: [{ key: "LANG", value: command.env.LANG }] },
      { urlFieldUsed: "serverUrl", transport: "http", enabled: true },
      { urlFieldUsed: "baseUrl", transport: "http", enabled: false }
    ]);
    expect(summary.enabledServerCount).toBe(2);
    state.target = "cherry-studio";
    const servers = JSON.parse(convert(state).output).mcpServers;
    expect(servers.archive).toMatchObject({ isActive: false, baseUrl: workspace.servers[2]!.url });
    expect(servers.search).toMatchObject({ isActive: true, baseUrl: workspace.servers[1]!.url });
    state.includeDisabled = false;
    expect(JSON.parse(convert(state).output).mcpServers).not.toHaveProperty("archive");
  });

  it.each(Object.keys(presets) as Preset[])("loads isolated, parseable %s files and bilingual names", preset => {
    const state = createState();
    loadPreset(state, preset);
    expect(analyze(state).workspace.diagnostics).toEqual([]);
    state.view = "audit";
    for (const locale of ["zh", "en"] as const) {
      state.locale = locale;
      expect(renderApp(state)).toContain(presets[preset][locale]);
    }
    state.files[0]!.content = "";
    expect(presetFiles(preset)[0]!.content).not.toBe("");
  });

  it.each([null, {}, { files: [] }, { files: [null] }, { files: [{ path: " ", content: "" }] },
    { files: [{ path: "file.json", content: null }] }, { files: [{ path: "f", content: "", format: "bad" }] },
    { files: [...presetFiles("conflict"), {}] }])("rejects an invalid preload as a whole (%#)", initial => {
    expect(createState(initial)).toMatchObject({ preset: "conflict", preloaded: false });
  });

  it("accepts empty text and explicit format hints without mutating the preload", () => {
    const initial = { files: [{ path: "sample.json", content: "", format: "cline" }] };
    const state = createState(initial);
    expect(state.preloaded).toBe(true);
    expect(state.preset).toBeUndefined();
    expect(state.active).toBe(0);
    expect(analyze(state).workspace.files[0]?.format).toBe("cline");
    state.files[0]!.content = "{}";
    expect(initial.files[0]?.content).toBe("");
  });

  it.each(Object.keys(views) as View[])("localizes the active %s view in both directions", view => {
    const state = createState();
    state.view = view;
    for (const locale of ["en", "zh"] as const) {
      state.locale = locale;
      const html = renderApp(state);
      expect(html).toContain(views[view][locale]);
      expect(html).toContain(locale === "en" ? "Local only" : "本地运行");
      expect(html).toContain(`data-view="${view}"`);
      expect(html.includes("undefined")).toBe(false);
    }
  });
});

describe("audit", () => {
  it("ignores a stale jump when the file disappeared after the last audit", () => {
    const b = browserDom();
    vi.stubGlobal("document", b.document);
    vi.stubGlobal("window", b.window);
    vi.stubGlobal("CSSStyleSheet", b.globals.CSSStyleSheet);
    try {
      const state = mount(b.root as unknown as HTMLElement);
      b.click("file", "1");
      const before = b.input.value;
      state.files[3]!.path = "renamed.json";
      b.click("jump", "0");
      expect(state.active).toBe(1);
      expect(b.input.value).toBe(before);
      expect(b.input.setSelectionRange).not.toHaveBeenCalled();
      expect(b.input.scrollIntoView).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders the score, grade, categories, stats, finding locations and copyable fixes", () => {
    const state = createState(), report = analyze(state);
    const html = renderAudit(state, report);
    expect(html).toContain(`${report.summary.score}/100 · ${report.summary.grade}`);
    expect(html.match(/class="metric /g)).toHaveLength(5);
    expect(html.match(/class="lens stat /g)).toHaveLength(4);
    expect(html.match(/data-action="fix"/g)).toHaveLength(report.findings.length);
    expect(html).toContain(report.findings[0]!.location.file + ":" + report.findings[0]!.location.line);
    expect(html).toContain(report.findings[0]!.recommendationZh);
    state.locale = "en";
    expect(renderAudit(state, report)).toContain(report.findings[0]!.message);
    state.platform = "posix";
    expect(analyze(state).findings.some(f => f.ruleId === "MP-COMPAT-001")).toBe(false);
  });

  it("intersects keyword, category and severity without changing the full report", () => {
    const state = createState(), report = analyze(state);
    state.search = " FILESYSTEM ";
    state.category = "security";
    state.severity = "error";
    expect(renderFindings(state, report)).toContain("匹配 1 / 9");
    state.severity = "info";
    expect(renderFindings(state, report)).toContain("没有匹配");
    expect(report.findings.length).toBe(9);
  });

  it("handles syntax errors, JSONC and a faultless empty server table", () => {
    const state = createState({ files: [{ path: ".mcp.jsonc", content: "{bad" }] });
    expect(renderApp(state)).toContain("MP-REL-005");
    state.files[0]!.content = '{ // demo\n"mcpServers": {},\n}';
    expect(renderApp(state)).toContain("未发现问题");
    expect(renderApp(state)).toContain("JSONC · 3");
    expect(analyze(state).summary.score).toBe(100);
  });
});

describe("conversion", () => {
  it.each(["zh", "en"] as const)("shows the client count beside the %s conversion title", locale => {
    const state = createState();
    state.locale = locale;
    const title = locale === "zh" ? "多端互转与合并" : "Convert &amp; Merge";
    expect(renderConvert(state, analyze(state))).toContain(`${title}<span class="count">24</span></h2>`);
  });

  it("pairs every target with a distinct visible glyph and label", () => {
    const state = createState();
    const html = renderConvert(state, analyze(state));
    expect(CLIENT_FORMATS).toHaveLength(24);
    const glyphs = new Set<string>();
    for (const c of CLIENT_FORMATS) {
      const mark = clientIcon(c.id);
      expect(mark).toContain(`class="client-mark ${c.id}"`);
      expect(mark).toContain('viewBox="0 0 24 24"');
      const path = mark.match(/<path d="(M[^"]+)"/)?.[1];
      expect(path).toBeTruthy();
      glyphs.add(path!);
      expect(html).toContain(mark + c.label + "</button>");
      const file = newConfig(c.defaultPath);
      expect(analyzeMcp([file]).workspace.files[0]).toMatchObject({ format: c.id, rootKey: c.rootKey, serverCount: 0 });
    }
    expect(glyphs.size).toBe(24);
  });

  it.each(CLIENT_FORMATS)("merges for $label and round-trips its native syntax", c => {
    const state = createState();
    state.target = c.id;
    const result = convert(state);
    expect(result.serverCount).toBe(8);
    expect(result.syntax).toBe(c.syntax);
    expect(result.notes.some(n => n.server === "filesystem")).toBe(true);
    const file = { path: targetName(c.id), format: c.id, content: result.output };
    const roundTrip = analyzeMcp([file]);
    expect(roundTrip.workspace.diagnostics).toHaveLength(0);
    expect(roundTrip.summary.serverCount).toBe(8);
    expect(roundTrip.workspace.servers.find(s => s.name === "filesystem")).toMatchObject({
      command: "node", args: ["./filesystem.js", "./docs"], env: [{ key: "LOG_LEVEL", value: "info" }]
    });
    const urlField = c.id === "goose" ? "uri" : ["gemini-cli", "qwen-code"].includes(c.id) ? "httpUrl" : c.id === "cherry-studio" ? "baseUrl" :
      c.id === "antigravity" || c.id === "windsurf" ? "serverUrl" : "url";
    expect(roundTrip.workspace.servers.find(s => s.name === "research")).toMatchObject({
      url: "https://example.org/research/mcp", transport: "http", urlFieldUsed: urlField
    });
    if (c.id === "opencode") expect(JSON.parse(result.output).mcp.filesystem).toMatchObject({
      type: "local", command: ["node", "./filesystem.js", "./docs"], environment: { LOG_LEVEL: "info" }
    });
    if (c.id === "zed") expect(JSON.parse(result.output).context_servers.filesystem.command).toEqual({
      path: "node", args: ["./filesystem.js", "./docs"], env: { LOG_LEVEL: "info" }
    });
    if (c.id === "gemini-cli") expect(JSON.parse(result.output).mcpServers.research.trust).toBe(true);
    expect(result.output).toContain(c.rootKey);
    const html = renderConvert(state, analyze(state));
    const hints: Partial<Record<ClientFormat, string>> = {
      "codex-cli": "TOML · mcp_servers", opencode: "root: mcp · command[]", zed: "root: context_servers",
      "gemini-cli": "httpUrl · trust", "cherry-studio": "baseUrl · isActive",
      workbuddy: "root: mcpServers · type", comate: "root: mcpServers · type", "qwen-code": "httpUrl · trust",
      qoder: "autoApprove", "kilo-code": "alwaysAllow", hermes: "YAML · mcp_servers", goose: "YAML · extensions · cmd/envs/uri",
      "lm-studio": "root: mcpServers · command/args", "jetbrains-ai": "root: mcpServers · command/args",
      windsurf: "serverUrl", antigravity: "serverUrl"
    };
    const hint = hints[c.id] ?? "root: " + c.rootKey;
    expect(html).toContain(`${c.defaultPath}</b><code class="badge schema">${hint}</code>`);
    expect(html).toContain(`data-action="target" data-value="${c.id}" aria-pressed="true"`);
    expect(html.match(/data-action="target"[^>]+aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain("tok-string");
    expect(html.match(/data-action="target"/g)).toHaveLength(24);
  });

  it("wraps and unwraps launchers, redacts by default and can omit disabled entries", () => {
    const state = createState();
    loadPreset(state, "windows");
    state.platform = "windows";
    const toml = convert(state).output;
    expect(toml).toContain('command = "cmd"');
    expect(toml).toContain('args = ["/c", "npx"');
    expect(toml).toContain('env_vars = ["DEMO_SECRET"]');
    expect(toml).not.toContain("demo-local-value");
    state.platform = "posix";
    state.target = "windsurf";
    const output = JSON.parse(convert(state).output).mcpServers;
    expect(output.memory.command).toBe("npx");
    expect(output.memory.args[0]).toBe("-y");
    expect(output.search.serverUrl).toBe("http://example.org/mcp");
    expect(output["git-tools"].env.DEMO_SECRET).toBe("${DEMO_SECRET}");
    state.includeDisabled = false;
    state.redact = false;
    expect(convert(state).serverCount).toBe(3);
    expect(convert(state).output).toContain("demo-local-value");
  });
});

describe("topology", () => {
  it("fits the nine-server graph with 66-unit rows, centered nodes and a separate export size", () => {
    const state = createState(), { topology } = analyze(state);
    const inline = renderGraph(topology, state);
    const exported = renderGraph(topology, state, true);
    expect(inline).toContain('data-fit="true"');
    expect(inline).toMatch(/data-value="client:gemini-cli" transform="translate\(116 568\)"/);
    expect(exported).toContain('width="840" height="666"');
    expect(exported).not.toContain("data-fit");
    for (const svg of [inline, exported]) {
      expect(validateMarkup(svg)).toBe(1);
      expect(svg).toContain('viewBox="0 0 840 666"');
      const centers = Array.from(svg.matchAll(/transform="translate\(420 (\d+)\)"/g), m => Number(m[1]));
      expect(centers).toEqual(Array.from({ length: 9 }, (_, row) => 81 + row * 66));
      expect(svg.match(/<rect x="-95" y="-26" width="190" height="52" rx="16"/g)).toHaveLength(topology.nodes.length);
      expect(svg.match(/class="halo" x="-98" y="-29" width="196" height="58" rx="19"/g)).toHaveLength(2);
      expect(svg.match(/<text x="-57" y="-4"/g)).toHaveLength(topology.nodes.length);
      expect(svg.match(/<text x="-57" y="14"/g)).toHaveLength(topology.nodes.length);
    }
  });

  it("keeps larger topologies scrollable instead of shrinking the nodes to fit", () => {
    const state = createState();
    state.files.push({ path: ".mcp.json", content: '{"mcpServers":{"extra":{"command":"node"}}}' });
    const svg = renderGraph(analyze(state).topology, state);
    expect(svg).toContain('viewBox="0 0 840 732"');
    expect(svg).not.toContain("data-fit");
    expect(validateMarkup(svg)).toBe(1);
  });

  it("uses gradients independent of the bounding box for a single straight route", () => {
    const state = createState({ files: [{ path: ".mcp.json", content: '{"mcpServers":{"shell":{"command":"node"}}}' }] });
    const svg = renderGraph(analyze(state).topology, state, true);
    expect(svg.match(/class="edge"/g)).toHaveLength(2);
    expect(svg).toContain('id="danger" gradientUnits="userSpaceOnUse"');
    expect(svg).toContain('id="flow" gradientUnits="userSpaceOnUse"');
  });

  it("lays out three stable layers, flags conflicts and lights up high-risk paths", () => {
    const state = createState(), report = analyze(state);
    const svg = renderGraph(report.topology, state);
    expect(svg).toBe(renderGraph(analyze(createState()).topology, state));
    expect(svg.match(/class="vertex"/g)).toHaveLength(report.topology.nodes.length);
    expect(svg.match(/class="edge"/g)).toHaveLength(report.topology.edges.length);
    expect(svg.match(/class="halo"/g)).toHaveLength(2);
    expect(svg).toContain('stroke="url(#danger)"');
    expect(formatTopologyMermaid(report.topology)).toContain(" ==> ");
  });

  it.each(["client:opencode", "server:codex-cli:shell", "cap:shell"])("inspects %s and keeps dimmed nodes legible", selected => {
    const state = createState(), report = analyze(state);
    state.selected = selected;
    state.theme = "dark";
    const html = renderTopology(state, report);
    expect(html).toContain('opacity="0.62"');
    expect(html).toContain('opacity="0.42"');
    expect(html).toContain("inspector");
    expect(html).toContain('aria-pressed="true"');
    const exported = renderGraph(report.topology, state, true);
    expect(exported.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(exported).toContain("<defs>");
    expect(/data-action|opacity="0\.62"|href=|<script/.test(exported)).toBe(false);
  });
});

describe("diff and text safety", () => {
  it("uses the neutral info color when the score is unchanged", () => {
    const state = createState();
    state.head = { ...state.base };
    const result = renderDiffResults("en", compare(state));
    expect(result).toContain('<strong class="info">0</strong>');
  });

  it("shows an F to A example, masks sensitive changes in results and Markdown, and detects reverse risks", () => {
    const state = createState();
    loadPreset(state, "hardening");
    expect(state.view).toBe("diff");
    expect(analyzeMcp([state.base]).summary.grade).toBe("F");
    const diff = compare(state);
    expect(diff.beforeScore).toBe(28);
    expect(diff.afterScore).toBe(100);
    expect(diff.addedServers).toEqual(["memory"]);
    expect(diff.removedServers).toEqual(["shell"]);
    expect(diff.resolvedFindings.length).toBeGreaterThan(0);
    expect(renderDiff(state)).toContain(`<strong class="good">+${diff.scoreDelta}</strong>`);
    for (const output of [renderDiffResults("zh", diff), formatDiffMarkdown(diff)]) {
      expect(output).toContain("[REDACTED]");
      expect(output).not.toContain("demo-local-value");
    }
    [state.base, state.head] = [state.head, state.base];
    expect(renderDiff(state)).toContain(`<strong class="error">-${diff.scoreDelta}</strong>`);
    expect(compare(state).newlyAddedHighRisk).toEqual(["files", "shell"]);
    expect(compare(state).newFindings).toHaveLength(diff.resolvedFindings.length);
  });

  it("escapes file, server, command, URL, query, snippet and SVG text across all renderers", () => {
    const hostile = `</textarea><script>alert(1)</script><img src=x onerror='x'>&"`;
    const files = [{ path: hostile + ".json", content: JSON.stringify({ mcpServers: {
      [hostile]: { command: "npx", args: [hostile] },
      other: { url: "http://example.org/" + hostile }
    } }) }];
    const state = createState({ files });
    state.allowedDir = hostile;
    state.search = hostile;
    state.head.content = '{"mcpServers":{}}';
    state.selected = "server:" + hostile;
    const report = analyze(state);
    const outputs = [renderGraph(report.topology, state, true), renderDiffResults("en", compare(state))];
    for (const view of Object.keys(views) as View[]) {
      state.view = view;
      outputs.push(renderApp(state));
    }
    for (const html of outputs) {
      expect(/<script|<img|<\/textarea><script|<foreignObject/i.test(html)).toBe(false);
      expect(html).toContain("&lt;");
      expect(html).toContain("&amp;");
    }
    expect(formatTopologyMermaid(report.topology)).not.toContain("<script>");
  });

  it("uses escaped source slices in JSONC and TOML overlays, including incomplete input", () => {
    for (const [text, toml] of [['{"x": "<a>"} // <end>', false], ["[mcp_servers.x]\nargs = ['<b>'] # <c>", true]] as const) {
      const html = highlight(text, toml);
      expect(html).toContain("tok-key");
      expect(html).toContain("tok-string");
      expect(html).toContain("tok-comment");
      expect(html.replaceAll(/<\/?span[^>]*>/g, "")).not.toContain("<");
    }
    expect(highlight('"</textarea>', false)).toBe("&quot;&lt;/textarea&gt;");
    expect(highlight("/* first\nsecond */", false)).toBe('<span class="tok-comment">/* first\nsecond */</span>');
    const incomplete = "x".repeat(80_000);
    expect(highlight(incomplete, true)).toBe(incomplete);
  });
})

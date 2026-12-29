import { describe, expect, it, vi } from "vitest";
import { mount } from "../src/controller.js";
import { browserDom } from "./browser.js";
import { CLIENT_FORMATS, analyzeMcp, formatDiffMarkdown, formatTopologyMermaid } from "@mcp-prism/core";
import {
  analyze, compare, convert, createState, loadPreset, presetFiles, presets, renderApp, renderAudit,
  renderConvert, renderDiff, renderDiffResults, renderGraph, renderTopology, targetName, views,
  type Preset, type View
} from "../src/index.js";
import { highlight } from "../src/html.js";
import { renderFindings } from "../src/audit.js";

describe("workspace", () => {
  it("opens on an actual cross-client conflict and covers every requested capability", () => {
    const state = createState();
    expect(state.files.map(f => f.path)).toEqual(["claude_desktop_config.json", ".cursor/mcp.json", "~/.codex/config.toml"]);
    const { summary, topology, findings } = analyze(state);
    expect(summary).toMatchObject({ clientCount: 3, serverCount: 8, highRiskCount: 2, conflictCount: 1 });
    expect(findings.map(f => f.ruleId)).toEqual(expect.arrayContaining(["MP-SEC-004", "MP-COMPAT-001", "MP-REL-001", "MP-CONF-001"]));
    expect(topology.nodes.flatMap(n => n.domain ?? []).sort()).toEqual(
      ["browser", "cloud", "database", "filesystem", "git", "memory", "network", "shell"]);
    expect(renderApp(state)).toContain("100% 浏览器本地分析，配置永不上传");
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
    try {
      const state = mount(b.root as unknown as HTMLElement);
      b.click("file", "1");
      const before = b.input.value;
      state.files[0]!.path = "renamed.json";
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
    expect(renderFindings(state, report)).toContain("匹配 1 / 8");
    state.severity = "info";
    expect(renderFindings(state, report)).toContain("没有匹配");
    expect(report.findings.length).toBe(8);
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
  it.each(CLIENT_FORMATS)("merges for $label and round-trips its native syntax", c => {
    const state = createState();
    state.target = c.id;
    const result = convert(state);
    expect(result.serverCount).toBe(7);
    expect(result.notes.some(n => n.server === "filesystem")).toBe(true);
    const file = { path: targetName(c.id), format: c.id, content: result.output };
    const roundTrip = analyzeMcp([file]);
    expect(roundTrip.workspace.diagnostics).toHaveLength(0);
    expect(roundTrip.summary.serverCount).toBe(7);
    expect(result.output).toContain(c.rootKey);
    const html = renderConvert(state, analyze(state));
    expect(html).toContain(file.path);
    expect(html).toContain("tok-string");
    expect(html.match(/data-action="target"/g)).toHaveLength(7);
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

  it.each(["client:cursor", "server:codex-cli:shell", "cap:shell"])("inspects %s and keeps dimmed nodes legible", selected => {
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

/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VitestSnapshotEnvironment } from "vitest/snapshot";
import { CLIENT_FORMATS, analyzeMcp } from "@mcp-prism/core";
import { createState, loadPreset, presets, renderApp, views, type Preset, type View } from "../src/index.js";
import { browser } from "./browser.js";
import { validateMarkup } from "./markup.js";

// Compare files verbatim, including CSS that Vitest normally replaces with an empty module.
const snapshots = new VitestSnapshotEnvironment();
async function read(path: string) {
  const file = await snapshots.resolveRawPath(import.meta.filename, "../" + path);
  const text = await snapshots.readSnapshotFile(file);
  if (text === null) throw new Error("Missing build input or asset " + path);
  return text;
}
const bundle = await read("dist/app.js");
const css = await read("dist/styles.css");

function luminance(hex: string) {
  return hex.slice(1).match(/../g)!.reduce((sum, channel, i) => {
    const value = parseInt(channel, 16) / 255;
    const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][i]!;
  }, 0);
}

describe("static build", () => {
  it("ships local assets, preserves the CLI injection point and disallows outgoing connections", async () => {
    const html = await read("dist/index.html");
    expect(html).toBe(await read("src/index.html"));
    expect(css).toBe(await read("src/styles.css"));
    expect(await read("dist/.nojekyll")).toBe("");
    expect(html).toContain('<script defer src="./app.js"></script>');
    expect(html).toContain('href="./styles.css"');
    expect(html).not.toContain("initial.js");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    for (const directive of ["default-src 'none'", "connect-src 'none'", "script-src 'self'", "style-src 'self'", "base-uri 'none'"]) {
      expect(html).toContain(directive);
    }
    expect(/unsafe-|<script[^>]*>\s*[^<\s]|(?:href|src)="https?:/i.test(html)).toBe(false);
    expect(/@import|@font-face|url\(\s*["']?https?:/i.test(css)).toBe(false);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(validateMarkup(html.match(/<svg\b[^]*?<\/svg>/)![0])).toBe(1);
    expect(Object.keys(import.meta.glob(["../dist/*", "../dist/.nojekyll"])).sort()).toEqual([
      "../dist/.nojekyll", "../dist/app.js", "../dist/index.html", "../dist/styles.css"
    ]);
  });

  it("bundles the core without runtime dependencies or network clients", () => {
    expect(bundle.length).toBeGreaterThan(1000);
    expect(/["']node:[a-z]|\brequire\(/i.test(bundle)).toBe(false);
    expect(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/.test(bundle)).toBe(false);
    const sources = import.meta.glob<string>("../src/*.ts", { query: "?raw", import: "default", eager: true });
    expect(Object.keys(sources).length).toBeGreaterThan(0);
    for (const source of Object.values(sources)) {
      expect(/["']node:[a-z]|\brequire\(/i.test(source)).toBe(false);
    }
  });

  it("keeps optical effects, responsive overrides and native select arrows", () => {
    for (const rule of [
      ':root[data-theme="dark"]', "--pane:", "--lens:", "--mx", "--my", "-webkit-backdrop-filter: blur(28px) saturate(195%)",
      "backdrop-filter: blur(28px) saturate(195%)", "inset 0 1.5px 0 rgba(255,255,255,0.92)",
      ".template-grid", ".tok-variable",
      "top: 50%; transform: translateY(-50%)", ":last-child:nth-child(odd)", "grid-column: 1 / -1",
      "prefers-reduced-motion: reduce", ".scroll-hint", "max-width: 640px"
    ]) expect(css.includes(rule), rule).toBe(true);
    expect(css.match(/{/g)?.length).toBe(css.match(/}/g)?.length);
  });

  it("bounds the topology canvas and wraps unbroken Diff values on both sides", () => {
    expect(css).toMatch(/\.canvas\s*\{[^}]*--canvas-height:\s*min\(56vh,\s*560px\);\s*max-height: var\(--canvas-height\)/);
    expect(css).toContain("min-width: calc(620px * var(--graph-zoom, 1))");
    expect(css).toMatch(/\.graph\[data-fit\]\s*\{[^}]*max-height: calc\(max\(492px, var\(--canvas-height\) - 2px\) \* var\(--graph-zoom, 1\)\)/);
    expect(css).toMatch(/\.change del,\s*\.change ins\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it("keeps four desktop columns and two tablet columns scoped to conversion", () => {
    expect(css).toMatch(/\.conversion \.targets\s*\{[^}]*display: grid;[^}]*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/@media \(max-width: 1024px\)\s*\{\s*\.conversion \.targets\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/@media \(max-width: 640px\)\s*\{\s*\.conversion \.targets\s*\{[^}]*gap: 7px/);
    expect(css).toMatch(/@media \(max-width: 480px\)[^}]*\.targets[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    expect(css).toMatch(/@container \(max-width: 440px\)\s*\{\s*\.tabs:has\([^}]*repeat\(2,/);
  });

  it("gives all glyphs at least 3 to 1 contrast against representative light and dark glass", () => {
    expect(css).toContain('[data-theme="dark"] .client-mark { color: var(--brand-dark); }');
    for (const { id } of CLIENT_FORMATS) {
      const colors = css.match(new RegExp("\\." + id + "\\s*\\{\\s*--brand: (#[a-f0-9]{6});\\s*--brand-dark: (#[a-f0-9]{6});"));
      expect(colors, id).not.toBeNull();
      expect((luminance("#edf4ff") + 0.05) / (luminance(colors![1]!) + 0.05), id).toBeGreaterThanOrEqual(3);
      expect((luminance(colors![2]!) + 0.05) / (luminance("#314876") + 0.05), id).toBeGreaterThanOrEqual(3);
    }
  });

  it("rejects malformed SVG, unsafe attributes and unresolved paint references", () => {
    for (const body of ['<g></G>', '<path d="M0 0" d="M2 3"/>', "<text>A & B</text>", "<g hidden/>",
      '<g fill="url(#missing)"/>', '<path onload="x"/>', '<g style' + '=""/>']) {
      expect(() => validateMarkup('<svg viewBox="0 0 8 8">' + body + "</svg>")).toThrow();
    }
  });
});

const combinations = (Object.keys(presets) as Preset[]).flatMap(preset =>
  (["zh", "en"] as const).flatMap(locale =>
    (["light", "dark"] as const).flatMap(theme =>
      (Object.keys(views) as View[]).map(view => ({ preset, locale, theme, view })))));

describe("browser controller in the production bundle", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it.each(combinations)("validates markup and SVG for $preset / $locale / $theme / $view", async choice => {
    const { preset, locale, theme, view } = choice;
    const b = await browser();
    b.change("preset", preset);
    if (locale === "en") b.click("locale");
    if (theme === "dark") b.click("theme");
    b.click("view", view);
    const state = createState();
    loadPreset(state, preset);
    Object.assign(state, { locale, theme, view });
    const html = b.root.innerHTML;
    expect(html).toBe(renderApp(state));
    expect(b.document.documentElement.dataset.theme).toBe(theme);
    expect(b.document.documentElement.lang).toBe(locale === "zh" ? "zh-CN" : "en");
    expect(html).toContain(`data-view="${view}"`);
    expect(html).toContain(views[view][locale]);
    if (view !== "diff" && view !== "templates") expect(html).toContain(`value="${preset}" selected`);
    if (view === "convert") {
      const title = locale === "zh" ? "多端互转与合并" : "Convert &amp; Merge";
      expect(html).toContain(`${title}<span class="count">24</span></h2>`);
    }
    expect(html).not.toMatch(/\sstyle\s*=|\b(?:undefined|NaN)\b/i);
    expect(html).not.toMatch(/<\/select>\s*<svg/);
    expect(Array.from(html.matchAll(/(?:href|src)="([^"]+)"/g), m => m[1])).toEqual([
      "https://github.com/kenxu888/mcp-prism", "https://linux.do/"
    ]);
    expect(validateMarkup(html)).toBeGreaterThan(0);
    if (view === "topology") {
      b.click("svg");
      expect(validateMarkup(await b.download())).toBe(1);
    }
  });

  it.each(CLIENT_FORMATS)("audits the default template preview for $label", async c => {
    const b = await browser();
    b.click("view", "templates");
    b.click("target", c.id);
    b.click("template-copy");
    const report = analyzeMcp([{ path: c.defaultPath, format: c.id, content: b.copied() }]);
    expect(report.workspace.diagnostics).toEqual([]);
    expect(report.workspace.servers.map(s => s.name).sort()).toEqual(["context7", "filesystem", "github"]);
    const { score, grade, errorCount } = report.summary;
    expect(b.root.innerHTML).toContain(`${score} 分 · ${grade} · ${errorCount} 错误`);
    expect(validateMarkup(b.root.innerHTML)).toBeGreaterThan(0);
  });

  it("filters both pickers without losing the selected client", async () => {
    const b = await browser();
    for (const view of ["convert", "templates"]) {
      b.click("view", view);
      b.click("target", "hermes");
      for (const [group, count] of [["cn", 7], ["alt", 5], ["global", 12], ["all", 24]] as const) {
        b.click("group", group);
        expect(b.root.innerHTML.match(/data-action="target"/g)).toHaveLength(count);
        expect(b.root.innerHTML.includes('data-value="hermes" aria-pressed="true"')).toBe(group !== "global");
      }
    }
  });

  it("builds, audits, exports and imports a template selection without overwriting local files", async () => {
    const b = await browser({ files: [{ path: "~/.config/goose/config.yaml", content: "extensions:\n" }] });
    b.change("preset", "quad_syntax");
    b.click("view", "templates");
    expect(b.root.innerHTML.match(/data-action="template"/g)).toHaveLength(8);
    expect(b.root.innerHTML).toContain('data-editor="template-output"');
    expect(b.root.innerHTML).toContain("ENV: GITHUB_PERSONAL_ACCESS_TOKEN");
    expect(b.root.innerHTML).not.toContain('data-field="dbPath"');
    b.click("template-clear");
    expect(b.root.innerHTML).not.toContain("template-apply");
    b.click("template-all");
    expect(b.root.innerHTML).toContain("8 / 8");
    b.click("template-starter");
    b.click("template", "sqlite");
    for (const [field, value] of [["allowedDir", "./docs"], ["dbPath", "./catalog.db"]]) {
      b.events.input!({ target: { dataset: { field }, value } });
      expect(b.panels["#template-preview"].innerHTML).toContain(value);
    }
    b.click("platform", "windows");
    for (const id of ["claude-code", "codex-cli", "hermes", "goose"]) {
      b.click("target", id);
      const c = CLIENT_FORMATS.find(item => item.id === id)!;
      expect(b.root.innerHTML).toContain(c.syntax.toUpperCase());
      expect(b.root.innerHTML).toContain("template-score");
      b.click("template-copy");
      expect(b.copied()).toContain(c.rootKey);
      for (const part of ["./docs", "./catalog.db", "playwright", "context7", "/c"]) expect(b.copied()).toContain(part);
      b.click("template-download");
      expect(await b.download()).toBe(b.copied());
    }
    b.click("template-apply");
    expect(b.root.innerHTML).toContain('data-view="audit"');
    expect(b.input.value).toBe(b.copied());
    b.click("file", "0");
    expect(b.input.value).toBe("extensions:\n");
  });

  it("boots the default audit, changes locale and theme, and keeps the privacy links", async () => {
    const { root, document, click } = await browser();
    expect(root.innerHTML).toContain('data-view="audit"');
    expect(root.innerHTML).toContain("claude_desktop_config.json");
    expect(root.innerHTML).toContain("100% 浏览器本地分析，配置永不上传");
    expect(root.innerHTML).toContain('href="https://linux.do/"');
    expect(root.innerHTML).toContain("LINUX DO");
    expect(root.innerHTML).toContain('href="https://github.com/kenxu888/mcp-prism"');
    click("locale");
    click("theme");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(root.innerHTML).toContain("Health score");
    click("theme");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("boots a preloaded workspace at index zero, honors format overrides and switches files", async () => {
    const { root, click } = await browser({ files: [
      { path: "first.json", format: "cline", content: '{"mcpServers":{"sample":{"command":"node"}}}' },
      { path: "other.toml", content: "[mcp_servers.notes]" }
    ] });
    expect(root.innerHTML).toContain('value="" selected');
    expect(root.innerHTML).toContain("sample");
    expect(root.innerHTML).toContain("Cline");
    expect(root.innerHTML).not.toContain("claude_desktop_config.json");
    click("file", "1");
    expect(root.innerHTML).toContain("[mcp_servers.notes]");
  });

  it("falls back safely when CLI data is malformed", async () => {
    expect((await browser({ files: [{ path: "test.json" }] })).root.innerHTML).toContain("claude_desktop_config.json");
  });

  it("returns to the selected local file after previewing presets", async () => {
    const b = await browser({ files: [
      { path: "first.json", content: "{}" }, { path: "local.toml", content: "[mcp_servers.local]" }
    ] });
    b.click("file", "1");
    b.change("preset", "conflict");
    expect(b.root.innerHTML.includes("本地已加载")).toBe(false);
    b.change("preset", "windows");
    b.change("preset", "");
    expect(b.input.value).toBe("[mcp_servers.local]");
    expect(b.root.innerHTML.includes("本地已加载 · 2 份配置")).toBe(true);
    expect(b.root.innerHTML).toContain("first.json");
    expect(b.root.innerHTML.includes("claude_desktop_config.json")).toBe(false);
  });

  it("labels CLI inputs in both locales and keeps manual imports distinct", async () => {
    const files = [{ path: "a.json", content: "{}" }, { path: "b.toml", content: "[mcp_servers]" }];
    const b = await browser({ files });
    expect(b.root.innerHTML.includes('value="" selected>本地已加载 · 2 份配置</option>')).toBe(true);
    b.click("locale");
    expect(b.root.innerHTML.includes('value="" selected>Local preloaded · 2 files</option>')).toBe(true);
    const dataTransfer = { files: [{ name: "extra.json", text: async () => "{}" }] };
    b.events.drop!({ dataTransfer, preventDefault: vi.fn(), target: { closest: () => null } });
    await vi.advanceTimersByTimeAsync(1);
    expect(b.root.innerHTML.includes("Local preloaded")).toBe(false);
    expect(b.root.innerHTML.includes('value="" selected>Custom workspace</option>')).toBe(true);
  });

  it("selects hardening directly from the studio and supports exchanging the diff inputs", async () => {
    const b = await browser();
    b.change("preset", "hardening");
    expect(b.root.innerHTML).toContain('data-view="diff"');
    expect(b.root.innerHTML).toContain("28 → 100");
    b.click("swap");
    expect(b.root.innerHTML).toContain("100 → 28");
    expect(b.root.innerHTML).toContain("新增高风险 · 2");
  });

  it("uses clipboard error feedback without exposing the copied content", async () => {
    const b = await browser();
    b.clipboard.writeText.mockRejectedValueOnce(new Error("denied"));
    b.click("audit-copy");
    await vi.advanceTimersByTimeAsync(1);
    expect(b.toast.textContent).toBe("无法复制，请检查剪贴板权限");
    vi.advanceTimersByTime(2400);
    expect(b.toast.textContent).toBe("");
  });

  it("filters, jumps to source, copies snippets and Markdown, and downloads redacted JSON", async () => {
    const b = await browser();
    b.change("severity", "error");
    b.change("category", "security");
    b.events.input!({ target: { dataset: { field: "search" }, value: "filesystem" } });
    expect(b.panels["#findings"].innerHTML).toContain("匹配 1 / 9");
    const finding = b.panels["#findings"].innerHTML.match(/data-action="jump" data-value="(\d+)"/)![1]!;
    b.click("fix", finding);
    expect(b.copied()).toContain("./workspace");
    b.click("jump", finding);
    expect(b.input.setSelectionRange).toHaveBeenCalled();
    const [start, end] = b.input.setSelectionRange.mock.calls[0]!;
    expect(b.input.value.slice(start, end)).toContain('"/"');
    b.change("preset", "windows");
    b.click("platform", "posix");
    expect(b.root.innerHTML.includes("MP-COMPAT-001")).toBe(false);
    b.click("audit-copy");
    expect(b.copied()).toContain("MCP 审计报告");
    b.click("audit-download");
    expect(b.link.download).toBe("mcp-prism-audit.json");
    const json = await b.download();
    expect(JSON.parse(json).summary.clientCount).toBe(2);
    expect(json.includes("demo-local-value")).toBe(false);
    expect(json).toContain("[REDACTED]");
    vi.advanceTimersByTime(1000);
    expect(b.urls.revokeObjectURL).toHaveBeenCalledWith("blob:local");
  });

  it("adds, renames and deletes a TOML file while preserving the workspace", async () => {
    const b = await browser();
    b.window.prompt.mockReturnValueOnce("local.toml").mockReturnValueOnce("studio.toml");
    b.click("add");
    expect(b.input.value).toBe("[mcp_servers]\n");
    b.click("rename");
    expect(b.root.innerHTML).toContain("studio.toml");
    b.click("delete");
    expect(b.root.innerHTML.includes("studio.toml")).toBe(false);
    expect(b.root.innerHTML).toContain("~/.codex/config.toml");
    b.click("import");
    expect(b.picker.click).toHaveBeenCalled();
  });

  it("drops valid files, keeps duplicate filenames distinct and discards preset inputs", async () => {
    const b = await browser();
    const file = { name: "drop.jsonc", text: async () => '{"servers":{}}' };
    const dataTransfer = { files: [file, file, { name: "ignore.txt" }], types: ["Files"] };
    const preventDefault = vi.fn();
    b.events.dragover!({ dataTransfer, preventDefault });
    b.events.drop!({ dataTransfer, preventDefault, target: { closest: () => null } });
    await vi.advanceTimersByTimeAsync(1);
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(b.root.innerHTML).toContain("2/drop.jsonc");
    expect(b.root.innerHTML.includes("ignore.txt")).toBe(false);
    expect(b.root.innerHTML.includes("claude_desktop_config.json")).toBe(false);
  });

  it("keeps typing in place and only shows the horizontal hint while text is clipped", async () => {
    const { input, events, panels } = await browser({ files: [{ path: "sample.json", content: "{}" }] });
    expect(input.hint.hidden).toBe(true);
    input.scrollWidth = 380;
    input.value = '{\n"mcpServers": {"<em>": {"command":"node"}}\n}';
    events.input!({ target: input });
    expect(input.paint.innerHTML).toContain("&lt;em&gt;");
    expect(input.gutter.textContent).toBe("1\n2\n3");
    expect(input.hint.hidden).toBe(false);
    input.scrollLeft = 140;
    input.scrollTop = 46;
    events.scroll!({ target: input });
    expect(input.paint.scrollLeft).toBe(140);
    expect(input.gutter.scrollTop).toBe(46);
    expect(input.hint.hidden).toBe(true);
    vi.advanceTimersByTime(179);
    expect(panels["#analysis"].innerHTML).toBe("");
    vi.advanceTimersByTime(1);
    expect(panels["#analysis"].innerHTML).toContain("未发现问题");
  });

  it("updates the path, schema and output together when switching targets on the same workspace", async () => {
    const b = await browser();
    b.change("preset", "zed_cherry");
    b.click("view", "convert");
    for (const [id, hint] of [
      ["opencode", "root: mcp · command[]"], ["zed", "root: context_servers"], ["codex-cli", "TOML · mcp_servers"],
      ["gemini-cli", "httpUrl · trust"], ["windsurf", "serverUrl"], ["antigravity", "serverUrl"],
      ["cherry-studio", "baseUrl · isActive"]
    ] as const) {
      b.click("target", id);
      const { defaultPath, rootKey } = CLIENT_FORMATS.find(c => c.id === id)!;
      expect(b.root.innerHTML).toContain(`${defaultPath}</b><code class="badge schema">${hint}</code>`);
      expect(b.root.innerHTML).toContain(`data-action="target" data-value="${id}" aria-pressed="true"`);
      expect(b.output.value).toContain(rootKey);
      expect(validateMarkup(b.root.innerHTML)).toBeGreaterThan(0);
    }
    expect(JSON.parse(b.output.value).mcpServers.archive.isActive).toBe(false);
    b.change("includeDisabled", false);
    expect(JSON.parse(b.output.value).mcpServers).not.toHaveProperty("archive");
  });

  it.each(CLIENT_FORMATS)("copies and downloads merged $label output with its target filename", async c => {
    const b = await browser();
    b.change("preset", "windows");
    b.click("view", "convert");
    b.click("target", c.id);
    b.click("platform", "windows");
    b.change("includeDisabled", false);
    b.click("output-copy");
    expect(b.copied()).toBe(b.output.value);
    expect(b.copied()).toContain(c.rootKey);
    expect(b.copied()).toContain('"/c"');
    expect(b.copied()).not.toContain("demo-local-value");
    expect(b.copied()).not.toContain("memory");
    b.click("output-download");
    expect(b.link.download).toBe(c.defaultPath.split("/").at(-1));
    expect(await b.download()).toBe(b.copied());
    b.change("redact", false);
    b.click("output-copy");
    expect(b.copied()).toContain("demo-local-value");
  });

  it.each([false, true])("reveals the rendered inspector only on node selection (reduced motion %s)", async reduced => {
    const b = await browser();
    b.window.matchMedia = () => ({ matches: reduced });
    b.click("view", "topology");
    expect(b.root.querySelector(".inspector")).toBeNull();
    b.click("node", "cap:shell");
    expect(b.root.querySelector(".inspector")).toBe(b.inspector);
    expect(b.inspector.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    b.click("zoom-in");
    b.click("node", "cap:shell");
    expect(b.root.querySelector(".inspector")).toBeNull();
    expect(b.inspector.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("inspects, pans, zooms and exports both graph formats", async () => {
    const b = await browser();
    b.click("view", "topology");
    b.click("theme");
    b.click("zoom-in");
    expect(b.root.innerHTML).toContain('width="125%"');
    expect(b.style.setProperty).toHaveBeenCalledWith("--graph-zoom", "1.25");
    b.click("node", "cap:shell");
    expect(b.root.innerHTML).toContain('opacity="0.62"');
    b.click("node", "server:codex-cli:shell");
    expect(b.root.innerHTML).toContain("~/.codex/config.toml:");
    b.click("clear-node");
    b.events.pointerdown!({ target: { closest: () => b.canvas }, button: 0, clientX: 120, clientY: 80 });
    b.events.pointermove!({ buttons: 1, clientX: 100, clientY: 40 });
    expect(b.canvas.scrollLeft).toBe(20);
    expect(b.canvas.scrollTop).toBe(40);
    b.events.pointerup!({});
    b.click("zoom-out");
    b.click("reset");
    expect(b.style.setProperty).toHaveBeenLastCalledWith("--graph-zoom", "1");
    expect(b.root.innerHTML).toContain('width="100%"');
    b.click("mermaid");
    expect(b.copied()).toContain("flowchart LR");
    b.click("svg");
    expect(b.link.download).toBe("mcp-prism-topology.svg");
    const svg = await b.download();
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="0 0 840 666" width="840" height="666"');
    expect(validateMarkup(svg)).toBe(1);
    expect(svg.includes("data-action")).toBe(false);
  });

  it("loads and swaps a hardened pair, compares edits locally and copies a masked report", async () => {
    const b = await browser();
    b.click("view", "diff");
    b.click("example");
    expect(b.root.innerHTML).toContain("28 → 100");
    b.click("swap");
    expect(b.root.innerHTML).toContain("100 → 28");
    b.click("diff-copy");
    expect(b.copied()).toContain("[REDACTED]");
    expect(b.copied()).not.toContain("demo-local-value");
    b.head.value = b.base.value;
    b.events.input!({ target: b.head });
    vi.advanceTimersByTime(200);
    expect(b.panels["#comparison"].innerHTML).toContain("100 → 100");
    b.change("base-file", "2");
    expect(b.base.value).toContain("mcp_servers.sqlite");
  });

  it("batches the pointer sheen and skips it for reduced motion", async () => {
    const b = await browser();
    b.events.pointermove!({ clientX: 500, clientY: 200 });
    vi.advanceTimersByTime(20);
    expect(b.style.setProperty).toHaveBeenCalledWith("--mx", "50%");
    expect(b.style.setProperty).toHaveBeenCalledWith("--my", "25%");
    b.window.matchMedia = () => ({ matches: true });
    b.events.pointermove!({ clientX: 0, clientY: 0 });
    vi.advanceTimersByTime(20);
    expect(b.style.setProperty).toHaveBeenCalledTimes(2);
  });
});

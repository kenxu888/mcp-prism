import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLIENT_FORMATS } from "@mcp-prism/core";
import { browser } from "./browser.js";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const bundle = read("dist/app.js");
const css = read("dist/styles.css");

describe("static build", () => {
  it("ships local assets, preserves the CLI injection point and disallows outgoing connections", () => {
    const html = read("dist/index.html");
    expect(html).toBe(read("src/index.html"));
    expect(css).toBe(read("src/styles.css"));
    expect(read("dist/.nojekyll")).toBe("");
    expect(html).toContain('<script defer src="./app.js"></script>');
    expect(html).toContain('href="./styles.css"');
    expect(html).not.toContain("initial.js");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    for (const directive of ["default-src 'none'", "connect-src 'none'", "script-src 'self'", "style-src 'self'", "base-uri 'none'"]) {
      expect(html).toContain(directive);
    }
    expect(/unsafe-|<script[^>]*>\s*[^<\s]|(?:href|src)="https?:/i.test(html)).toBe(false);
    expect(/@import|url\(\s*["']?https?:/i.test(css)).toBe(false);
  });

  it("bundles the core without runtime dependencies or network clients", () => {
    expect(bundle.length).toBeGreaterThan(1000);
    expect(/["']node:[a-z]|\brequire\(/i.test(bundle)).toBe(false);
    expect(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/.test(bundle)).toBe(false);
    for (const name of readdirSync(new URL("../src/", import.meta.url)).filter(n => n.endsWith(".ts"))) {
      expect(/["']node:[a-z]|\brequire\(/i.test(read("src/" + name))).toBe(false);
    }
  });

  it("keeps optical effects, responsive overrides and single native-select replacement", () => {
    for (const rule of [
      ':root[data-theme="dark"]', "--pane:", "--lens:", "--mx", "--my", "-webkit-backdrop-filter: blur(28px) saturate(195%)",
      "backdrop-filter: blur(28px) saturate(195%)", "inset 0 1.5px 0 rgba(255,255,255,0.92)",
      "-webkit-appearance: none;", "appearance: none;", "select::picker-icon { display: none; }",
      "top: 50%; transform: translateY(-50%)", ":last-child:nth-child(odd)", "grid-column: 1 / -1",
      "prefers-reduced-motion: reduce", ".scroll-hint", "max-width: 640px"
    ]) expect(css.includes(rule), rule).toBe(true);
    expect(css.match(/{/g)?.length).toBe(css.match(/}/g)?.length);
  });

  it("bounds the topology canvas and wraps unbroken Diff values on both sides", () => {
    expect(css).toMatch(/\.canvas\s*\{[^}]*max-height:\s*min\(56vh,\s*560px\)/);
    expect(css).toMatch(/\.change del,\s*\.change ins\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });
});

describe("browser controller in the production bundle", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it("boots the default audit, changes locale and theme, and keeps the privacy links", () => {
    const { root, document, click } = browser(bundle);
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

  it("boots a preloaded workspace at index zero, honors format overrides and switches files", () => {
    const { root, click } = browser(bundle, { files: [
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

  it("falls back safely when CLI data is malformed", () => {
    expect(browser(bundle, { files: [{ path: "test.json" }] }).root.innerHTML).toContain("claude_desktop_config.json");
  });

  it("returns to the selected local file after previewing presets", () => {
    const b = browser(bundle, { files: [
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
    const b = browser(bundle, { files });
    expect(b.root.innerHTML.includes('value="" selected>本地已加载 · 2 份配置</option>')).toBe(true);
    b.click("locale");
    expect(b.root.innerHTML.includes('value="" selected>Local preloaded · 2 files</option>')).toBe(true);
    const dataTransfer = { files: [{ name: "extra.json", text: async () => "{}" }] };
    b.events.drop!({ dataTransfer, preventDefault: vi.fn(), target: { closest: () => null } });
    await vi.advanceTimersByTimeAsync(1);
    expect(b.root.innerHTML.includes("Local preloaded")).toBe(false);
    expect(b.root.innerHTML.includes('value="" selected>Custom workspace</option>')).toBe(true);
  });

  it("selects hardening directly from the studio and supports exchanging the diff inputs", () => {
    const b = browser(bundle);
    b.change("preset", "hardening");
    expect(b.root.innerHTML).toContain('data-view="diff"');
    expect(b.root.innerHTML).toContain("28 → 100");
    b.click("swap");
    expect(b.root.innerHTML).toContain("100 → 28");
    expect(b.root.innerHTML).toContain("新增高风险 · 2");
  });

  it("uses clipboard error feedback without exposing the copied content", async () => {
    const b = browser(bundle);
    b.clipboard.writeText.mockRejectedValueOnce(new Error("denied"));
    b.click("audit-copy");
    await vi.advanceTimersByTimeAsync(1);
    expect(b.toast.textContent).toBe("无法复制，请检查剪贴板权限");
    vi.advanceTimersByTime(2400);
    expect(b.toast.textContent).toBe("");
  });

  it("filters, jumps to source, copies snippets and Markdown, and downloads redacted JSON", async () => {
    const b = browser(bundle);
    b.change("severity", "error");
    b.change("category", "security");
    b.events.input!({ target: { dataset: { field: "search" }, value: "filesystem" } });
    expect(b.panels["#findings"].innerHTML).toContain("匹配 1 / 8");
    b.click("fix", "0");
    expect(b.copied()).toContain("./workspace");
    b.click("jump", "0");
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

  it("adds, renames and deletes a TOML file while preserving the workspace", () => {
    const b = browser(bundle);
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
    const b = browser(bundle);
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

  it("keeps typing in place and only shows the horizontal hint while text is clipped", () => {
    const { input, events, panels } = browser(bundle, { files: [{ path: "sample.json", content: "{}" }] });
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

  it.each(CLIENT_FORMATS)("copies and downloads merged $label output with its target filename", async c => {
    const b = browser(bundle);
    b.change("preset", "windows");
    b.click("view", "convert");
    b.click("target", c.id);
    b.click("platform", "windows");
    b.change("includeDisabled", false);
    b.click("output-copy");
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

  it.each([false, true])("reveals the rendered inspector only on node selection (reduced motion %s)", reduced => {
    const b = browser(bundle);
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
    const b = browser(bundle);
    b.click("view", "topology");
    b.click("theme");
    b.click("zoom-in");
    expect(b.root.innerHTML).toContain('width="125%"');
    expect(b.style.setProperty).toHaveBeenCalledWith("--graph-min-width", "775px");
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
    expect(b.root.innerHTML).toContain('width="100%"');
    b.click("mermaid");
    expect(b.copied()).toContain("flowchart LR");
    b.click("svg");
    expect(b.link.download).toBe("mcp-prism-topology.svg");
    const svg = await b.download();
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg.includes("data-action")).toBe(false);
  });

  it("loads and swaps a hardened pair, compares edits locally and copies a masked report", () => {
    const b = browser(bundle);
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

  it("batches the pointer sheen and skips it for reduced motion", () => {
    const b = browser(bundle);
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

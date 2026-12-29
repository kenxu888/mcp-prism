import { once } from "node:events";
import { request } from "node:http";
import { createServer } from "node:net";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { loadWebAssets } from "../src/assets.js";
import { runCli, type CliIO } from "../src/index.js";
import { clean, run, workspace } from "./support.js";

const app = '<script defer src="./app.js"></script>';
const preload = '<script defer src="./initial.js"></script>';
const assets = {
  "/index.html": '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'">' + app,
  "/styles.css": "body { color: navy }",
  "/app.js": "/* workbench */"
};

beforeEach(() => { vi.stubGlobal("__MCP_PRISM_WEB_ASSETS__", assets); });
afterEach(() => { vi.unstubAllGlobals(); });

async function launch(cwd: string, args: string[], openBrowser = vi.fn<NonNullable<CliIO["openBrowser"]>>()) {
  const controller = new AbortController();
  let ready!: (url: string) => void;
  const started = new Promise<string>(resolve => { ready = resolve; });
  let stdout = "";
  let stderr = "";
  const done = runCli(["ui", ...args], {
    cwd, signal: controller.signal, openBrowser,
    stdout: chunk => {
      stdout += chunk;
      const url = chunk.match(/http:\/\/\S+/)?.[0];
      if (url) ready(url);
    },
    stderr: chunk => { stderr += chunk; }
  });
  onTestFinished(async () => {
    controller.abort();
    await done;
  });
  const url = await Promise.race([started, done.then(code => {
    throw new Error("Workbench exited before listening (" + code + ") " + stderr);
  })]);
  return {
    url, openBrowser, stdout, warnings: () => stderr,
    async stop() { controller.abort(); return done; }
  };
}

// Send raw paths, including dot segments, without browser URL normalization.
function get(url: string, path: string, method = "GET") {
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>((resolve, reject) => {
    const req = request(url, { path, method, agent: false }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

it.each([
  ["en", "No local MCP configs found", "built-in presets", "Preloaded 2 MCP config files", "Press Ctrl+C to stop"],
  ["zh", "未发现本地 MCP 配置", "内置预设", "已预加载 2 个 MCP 配置文件", "按 Ctrl+C 停止"]
])("reports the actual preload count or preset fallback and shutdown instructions in %s", async (locale, empty, presets, count, stop) => {
  const { cwd, write } = workspace();
  const args = ["--port=0", "--no-open", "--locale", locale];
  write("mcp.json", "  ");
  const first = await launch(cwd, args);
  expect(first.stdout).toContain(empty);
  expect(first.stdout).toContain(presets);
  expect(first.stdout).toContain(stop);
  await first.stop();

  write("one/mcp.json", clean);
  write("two/mcp.json", clean);
  const second = await launch(cwd, args);
  expect(second.stdout).toContain(count);
  expect(second.stdout).toContain(stop);
  expect(second.stdout).not.toContain(presets);
});

it("serves only the embedded allowlist, preserving presets when nothing was found", async () => {
  const { cwd } = workspace();
  const ui = await launch(cwd, ["--port=0", "--no-open", "--lang=zh"]);
  expect(ui.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
  expect(ui.stdout).toContain("本地工作台");
  expect(ui.warnings()).toBe("");
  expect(ui.openBrowser).not.toHaveBeenCalled();
  const home = await get(ui.url, "/");
  expect(home.status).toBe(200);
  expect(home.body).toBe(assets["/index.html"]);
  expect(home.headers["content-security-policy"]).toContain("connect-src 'none'");
  expect(home.headers["content-type"]).toContain("text/html");
  for (const [path, body] of Object.entries(assets)) {
    const page = await get(ui.url, path + "?v=one");
    expect(page).toMatchObject({ status: 200, body });
    const head = await get(ui.url, path, "HEAD");
    expect(head).toMatchObject({ status: 200, body: "" });
    expect(head.headers["content-length"]).toBe(String(Buffer.byteLength(body)));
  }
  for (const path of ["/initial.js", "/mcp.json", "/../app.js", "/%2e%2e/app.js", "//app.js", "/constructor", "/app.js/"]) {
    expect((await get(ui.url, path)).status).toBe(404);
  }
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    expect(await get(ui.url, "/app.js", method)).toMatchObject({ status: 405, headers: { allow: "GET, HEAD" } });
  }
  expect(await ui.stop()).toBe(0);
  await expect(get(ui.url, "/")).rejects.toMatchObject({ code: "ECONNREFUSED" });
});

it("preloads discovered files with the exact frozen script contract and all five escapes", async () => {
  const { cwd, write } = workspace();
  const content = JSON.stringify({ mcpServers: { demo: { command: "node", args: ["</script>&\u2028\u2029正文"] } } });
  write("sub/mcp.json", content);
  const ui = await launch(cwd, ["--port=0"]);
  expect(ui.stdout).toContain("Preloaded 1 MCP config file\n");
  expect(ui.openBrowser).toHaveBeenCalledExactlyOnceWith(ui.url);
  const home = await get(ui.url, "/index.html");
  expect(home.body).toBe(assets["/index.html"].replace(app, preload + "\n" + app));
  expect(home.body).toContain("connect-src 'none'");
  expect((await get(ui.url, "/")).body).toBe(home.body);
  const initial = await get(ui.url, "/initial.js");
  expect(initial.status).toBe(200);
  expect(initial.headers["content-type"]).toMatch(/javascript/);
  expect(initial.headers["cache-control"]).toBe("no-store");
  const source = initial.body.trim();
  const prefix = "globalThis.__MCP_PRISM_INITIAL__ = ";
  expect(source.startsWith(prefix)).toBe(true);
  expect(source.endsWith(";")).toBe(true);
  expect(source).not.toMatch(/[<>&\u2028\u2029]/);
  for (const hex of ["003c", "003e", "0026", "2028", "2029"]) expect(source).toContain("\\u" + hex);
  expect(JSON.parse(source.slice(prefix.length, -1))).toEqual({ files: [{ path: "sub/mcp.json", content }] });
  expect(await get(ui.url, "/initial.js", "HEAD")).toMatchObject({
    status: 200, body: "", headers: { "content-length": String(Buffer.byteLength(initial.body)) }
  });
  expect((await get(ui.url, "/sub/mcp.json")).status).toBe(404);
});

it("limits preload to explicit inputs and tolerates browser-launch failures", async () => {
  const { cwd, write } = workspace();
  write("selected.data", clean);
  write("mcp.json", clean);
  const opener = vi.fn(async () => { throw new Error("unavailable"); });
  const ui = await launch(cwd, ["selected.data", "--port", "0"], opener);
  expect(ui.warnings()).toContain("manually");
  const { body } = await get(ui.url, "/initial.js");
  expect(body).toContain("selected.data");
  expect(body).not.toContain("mcp.json");
});

it("fails for missing or empty explicit paths and invalid hosts", async () => {
  const { cwd, write } = workspace();
  write("empty.data", " \n");
  for (const arg of ["missing", ".", "empty.data", "--host=bad/host"]) {
    const result = await run(["ui", arg, "--port=0", "--no-open"], { cwd, signal: AbortSignal.timeout(1000) });
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).not.toBe("");
  }
});

it("uses assets on disk for development and bounds both search roots to five parents", async () => {
  vi.stubGlobal("__MCP_PRISM_WEB_ASSETS__", undefined);
  const { cwd, write } = workspace();
  for (const [path, body] of Object.entries(assets)) write("apps/web/dist" + path, body);
  const five = join(cwd, "a/b/c/d/e");
  const six = join(five, "f");
  write("a/b/c/d/e/f/cli.js", "");
  expect(await loadWebAssets(five, join(six, "cli.js"))).toEqual(assets);
  expect(await loadWebAssets(six, join(five, "cli.js"))).toEqual(assets);
  await expect(loadWebAssets(six, join(six, "cli.js"))).rejects.toThrow(/assets missing/);
  const ui = await launch(cwd, ["--no-open", "--port=0"]);
  expect((await get(ui.url, "/styles.css")).body).toBe(assets["/styles.css"]);
});

async function occupy(port: number) {
  const busy = createServer();
  try {
    busy.listen(port, "127.0.0.1");
    await once(busy, "listening");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  }
  onTestFinished(() => { if (busy.listening) busy.close(); });
}

it("retries a busy default port but fails on a busy explicit port", async () => {
  const { cwd } = workspace();
  await occupy(4173);
  const ui = await launch(cwd, ["--no-open"]);
  expect(new URL(ui.url).port).not.toBe("4173");
  const result = await run(["ui", "--port=4173", "--no-open"], { cwd, signal: AbortSignal.timeout(1000) });
  expect(result).toMatchObject({ code: 1, stdout: "" });
  expect(result.stderr).toContain("EADDRINUSE");
});

it("falls back to an OS-assigned port when all default candidates are busy", async () => {
  const { cwd } = workspace();
  for (let port = 4173; port <= 4183; port++) await occupy(port);
  const ui = await launch(cwd, ["--no-open"]);
  const port = Number(new URL(ui.url).port);
  expect(port > 0 && (port < 4173 || port > 4183)).toBe(true);
  expect((await get(ui.url, "/")).status).toBe(200);
});

it("can stop while waiting for the injected browser opener", async () => {
  const { cwd } = workspace();
  const ui = await launch(cwd, ["--port=0"], vi.fn(() => new Promise<void>(() => {})));
  expect(await ui.stop()).toBe(0);
});

it.each([["0.0.0.0", "127.0.0.1"], ["::", "[::1]"]])("warns and opens a loopback URL for %s", async (host, browser) => {
  const { cwd } = workspace();
  const ui = await launch(cwd, ["--port=0", "--host", host]);
  expect(ui.warnings()).toContain("non-loopback");
  expect(new URL(ui.url).hostname).toBe(browser);
  expect(ui.openBrowser).toHaveBeenCalledExactlyOnceWith(ui.url);
});

it("honors cancellation before startup and synchronously during the startup message", async () => {
  const { cwd } = workspace();
  const controller = new AbortController();
  const openBrowser = vi.fn();
  const io = { cwd, signal: controller.signal, openBrowser };
  expect(await runCli(["ui", "--port=0"], { ...io, stdout: () => controller.abort() })).toBe(0);
  expect(await run(["ui"], io)).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(openBrowser).not.toHaveBeenCalled();
});

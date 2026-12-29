import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { isIP } from "node:net";
import type { McpFileInput } from "@mcp-prism/core";
import type { CliArgs } from "./args.js";
import { loadWebAssets, workbenchRoutes } from "./assets.js";
import type { RuntimeIO } from "./io.js";

type UiArgs = Extract<CliArgs, { command: "ui" }>;

function serve(routes: ReturnType<typeof workbenchRoutes>): Server {
  return createServer((request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    response.setHeader("Content-Security-Policy", "connect-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    // Match the raw path. URL normalization could turn a traversal into an allowed route.
    const path = (request.url ?? "").split("?", 1)[0]!;
    const route = routes.get(path);
    if (!route) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": route.type + "; charset=utf-8",
      "Content-Length": Buffer.byteLength(route.body)
    });
    response.end(request.method === "HEAD" ? undefined : route.body);
  });
}

async function listen(server: Server, host: string, port?: number): Promise<number> {
  // Explicit ports, including ephemeral port 0, are always tried exactly once.
  for (let attempt = 0; ; attempt++) {
    const candidate = port ?? (attempt <= 10 ? 4173 + attempt : 0);
    try {
      server.listen(candidate, host);
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No TCP address for workbench");
      return address.port;
    } catch (error) {
      if (port !== undefined || !candidate || (error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    }
  }
}

function openBrowser(url: string): Promise<void> {
  const windows = process.platform === "win32";
  const app = windows ? "rundll32.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  return new Promise((resolve, reject) => {
    const child = spawn(app, windows ? ["url.dll,FileProtocolHandler", url] : [url],
      { detached: true, windowsHide: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

function normalizeHost(value: string): string {
  const host = value.replace(/^\[(.*)\]$/, "$1");
  if (isIP(host) === 6) return new URL("http://[" + host + "]").hostname.slice(1, -1);
  if (!/^[\w.-]+$/.test(host)) throw new Error("Invalid --host");
  return host.toLowerCase();
}

function startupBanner(url: string, count: number, zh: boolean): string {
  if (zh) {
    const status = count ? `已预加载 ${count} 个 MCP 配置文件` : "未发现本地 MCP 配置，使用内置预设。";
    return `MCP Prism 本地工作台 ${url}\n${status}\n按 Ctrl+C 停止工作台。\n`;
  }
  const status = count ? `Preloaded ${count} MCP config file${count === 1 ? "" : "s"}` :
    "No local MCP configs found. Using built-in presets.";
  return `MCP Prism Workbench ${url}\n${status}\nPress Ctrl+C to stop.\n`;
}

export async function runUi(args: UiArgs, files: McpFileInput[], io: RuntimeIO): Promise<void> {
  if (io.signal?.aborted) return;
  const host = normalizeHost(args.host);
  const zh = args.locale === "zh";
  const preload = files.filter(file => file.content.trim());
  if (args.paths.length && preload.length !== files.length) {
    throw new Error(zh ? "输入配置为空。" : "Empty MCP configuration.");
  }
  const routes = workbenchRoutes(await loadWebAssets(io.cwd), preload);
  const server = serve(routes);
  const port = await listen(server, host, args.port);
  const browserHost = host === "0.0.0.0" ? "127.0.0.1" :
    host === "::" ? "[::1]" : isIP(host) === 6 ? "[" + host + "]" : host;
  const url = "http://" + browserHost + ":" + port + "/";

  const closed = once(server, "close");
  function stop() {
    server.close();
    server.closeAllConnections();
  }
  if (io.signal) io.signal.addEventListener("abort", stop, { once: true });
  else {
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  }
  try {
    if (io.signal?.aborted) return;
    if (host !== "localhost" && host !== "::1" && !(isIP(host) === 4 && host.startsWith("127."))) {
      io.stderr(zh ? "警告：非回环地址，其他设备可能访问本地配置。\n" :
        "Warning: non-loopback host. Other devices may be able to read local configurations.\n");
    }
    io.stdout(startupBanner(url, preload.length, zh));
    if (args.open && !io.signal?.aborted) {
      try {
        await Promise.race([(io.openBrowser ?? openBrowser)(url), closed]);
      } catch {
        io.stderr(zh ? "无法启动浏览器，请手动打开以上地址。\n" : "Could not launch browser. Open the URL manually.\n");
      }
    }
    await closed;
  } finally {
    io.signal?.removeEventListener("abort", stop);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    if (server.listening) stop();
  }
}

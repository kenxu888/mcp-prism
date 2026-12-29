import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { McpFileInput } from "@mcp-prism/core";

type WebAssets = Record<"/index.html" | "/styles.css" | "/app.js", string>;

declare global {
  var __MCP_PRISM_WEB_ASSETS__: WebAssets | undefined;
}

export async function loadWebAssets(cwd: string, entry = process.argv[1]): Promise<WebAssets> {
  if (globalThis.__MCP_PRISM_WEB_ASSETS__) return globalThis.__MCP_PRISM_WEB_ASSETS__;
  const roots = [cwd];
  if (entry) roots.push(dirname(resolve(entry)));
  const visited = new Set<string>();
  for (let depth = 0; depth <= 5; depth++) {
    for (const [i, root] of roots.entries()) {
      roots[i] = dirname(root);
      if (visited.has(root)) continue;
      visited.add(root);
      const dist = join(root, "apps", "web", "dist");
      let html: string;
      try {
        html = await readFile(join(dist, "index.html"), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      return {
        "/index.html": html,
        "/styles.css": await readFile(join(dist, "styles.css"), "utf8"),
        "/app.js": await readFile(join(dist, "app.js"), "utf8")
      };
    }
  }
  throw new Error("Workbench assets missing. Run npm run -w @mcp-prism/web build.");
}

export function workbenchRoutes(assets: WebAssets, files: McpFileInput[]) {
  let html = assets["/index.html"];
  const routes = new Map<string, { type: string; body: string }>();
  routes.set("/styles.css", { type: "text/css", body: assets["/styles.css"] });
  routes.set("/app.js", { type: "text/javascript", body: assets["/app.js"] });
  if (files.length) {
    const app = '<script defer src="./app.js"></script>';
    if (!html.includes(app)) throw new Error("Missing workbench app script in index.html");
    html = html.replace(app, '<script defer src="./initial.js"></script>\n' + app);
    const json = JSON.stringify({ files }).replace(/[<>&\u2028\u2029]/g,
      ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
    routes.set("/initial.js", { type: "text/javascript", body: "globalThis.__MCP_PRISM_INITIAL__ = " + json + ";\n" });
  }
  const index = { type: "text/html", body: html };
  routes.set("/", index);
  routes.set("/index.html", index);
  return routes;
}

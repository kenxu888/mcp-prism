import { mount } from "./controller.js";
import type { PreloadedMcpWorkspace } from "./state.js";

declare global {
  var __MCP_PRISM_INITIAL__: PreloadedMcpWorkspace | undefined;
}

if (typeof document !== "undefined") {
  const root = document.getElementById("app");
  if (root) mount(root, globalThis.__MCP_PRISM_INITIAL__);
}

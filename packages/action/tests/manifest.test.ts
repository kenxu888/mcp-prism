import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_FORMATS } from "@mcp-prism/core";
import { ACTION_INPUT_NAMES, ACTION_MANIFEST, ACTION_OUTPUT_NAMES, ACTION_VERSION } from "../src/index.js";

describe("action manifest", () => {
  it("keeps the published description within the Marketplace limit and in sync with core", () => {
    const manifest = readFileSync(resolve(process.cwd(), "../../action.yml"), "utf8");
    expect(ACTION_VERSION).toBe("0.3.0");
    expect(manifest.match(/^description: (.+)$/m)?.[1]).toBe(ACTION_MANIFEST.description);
    expect(ACTION_MANIFEST.description.length).toBeLessThanOrEqual(125);
    expect(ACTION_MANIFEST.description).toContain(`${CLIENT_FORMATS.length} MCP clients`);
  });

  it("declares the node20 entrypoint and complete contract", () => {
    const manifest = readFileSync(resolve(process.cwd(), "../../action.yml"), "utf8");
    expect(manifest).toContain(`name: ${ACTION_MANIFEST.name}`);
    expect(manifest).toContain("using: node20");
    expect(manifest).toContain(`main: ${ACTION_MANIFEST.main}`);
    for (const name of ACTION_INPUT_NAMES) expect(manifest).toContain(`${name}:`);
    for (const name of ACTION_OUTPUT_NAMES) expect(manifest).toContain(`${name}:`);
  });

  it("keeps the published branding and runner defaults", () => {
    const manifest = readFileSync(resolve(process.cwd(), "../../action.yml"), "utf8");
    expect(manifest).toContain("icon: shield");
    expect(manifest).toContain("color: blue");
    expect(manifest).toContain("default: auto");
    expect(manifest).toContain("default: en");
    expect(manifest).toContain('default: "40"');
  });
});

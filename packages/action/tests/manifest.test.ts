import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTION_INPUT_NAMES, ACTION_MANIFEST, ACTION_OUTPUT_NAMES } from "../src/manifest.js";

describe("action manifest", () => {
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

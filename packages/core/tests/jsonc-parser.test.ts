import { describe, expect, it } from "vitest";
import { parseJsonc } from "../src/jsonc-parser.js";

describe("parseJsonc", () => {
  it("tracks original lines through comments and trailing commas", () => {
    const result = parseJsonc([
      "\uFEFF{ // config", ' "mcpServers": {', " /* multi", " line */",
      ' "a": {"args": ["a", "b",],', ' "env": {', ' "LABEL": "hello",', "},},},}"
    ].join("\r\n"), "client.json");
    expect(result.diagnostics).toEqual([]);
    expect(result.hasJsoncFeatures).toBe(true);
    expect(result.lineMap.get("mcpServers.a")).toBe(5);
    expect(result.lineMap.get("mcpServers.a.env.LABEL")).toBe(7);
    expect(result.data).toEqual({ mcpServers: { a: { args: ["a", "b"], env: { LABEL: "hello" } } } });
  });

  it("leaves comment syntax, escapes, and commas inside strings intact", () => {
    const data = { x: ['"//', "/* */", ",}", "https://example.org/a", "\\", null, false, -1.4e-7] };
    expect(parseJsonc(JSON.stringify(data))).toMatchObject({ data, hasJsoncFeatures: false, diagnostics: [] });
  });

  it.each([
    ['{\n "a": ]}', 2], ["{\n/* missing", 2], ['{\n "a": "bad\n"}', 2],
    ['{\n "a": 1\n "b": 2}', 3], ['{"x":01}', 1], ["{}\nextra", 2], ["[]", 1],
    ['{"a":"\\q"}', 1], ["", 1], ['{"a":[1,,]}', 1]
  ] as const)("reports malformed input at its original line (%#)", (input, line) => {
    expect(parseJsonc(input, "bad.json").diagnostics[0]).toMatchObject({ severity: "error", line, file: "bad.json" });
  });

  it("keeps special keys local and warns on duplicates", () => {
    const result = parseJsonc('{"__proto__":{"x":1},"a":1,\n"a":2}');
    expect(result.data.a).toBe(2);
    expect(result.data.x).toBeUndefined();
    expect(result.diagnostics[0]).toMatchObject({ line: 2, severity: "warning" });
  });
});

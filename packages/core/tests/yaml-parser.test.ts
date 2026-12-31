import { describe, expect, it } from "vitest";
import { parseYaml, serializeYaml } from "../src/index.js";

describe("YAML configurations", () => {
  it("tracks block and flow paths through comments, escapes and quoted keys", () => {
    const result = parseYaml([
      "\uFEFF# settings", "extensions:", '  "git.hub/tool":', "    cmd: npx # launch", "    args:",
      "      - '-y'", "      - 'it''s # literal'", '      - "a\\n\\t\\\\\\"\\u0062"',
      "      - { values: [true, false, null, ~, -2, 1.25, 2e3] }",
      "      - name: sample", "        index: 2", "    envs: { LABEL: 'a,b', OTHER: demo#fragment }"
    ].join("\r\n"));
    expect(result.diagnostics).toEqual([]);
    expect(result.data).toEqual({ extensions: { "git.hub/tool": {
      cmd: "npx", args: ["-y", "it's # literal", 'a\n\t\\"b',
        { values: [true, false, null, null, -2, 1.25, 2000] }, { name: "sample", index: 2 }],
      envs: { LABEL: "a,b", OTHER: "demo#fragment" }
    } } });
    const base = "extensions.git.hub/tool";
    expect(result.lineMap.get("extensions")).toBe(2);
    expect(result.lineMap.get(base)).toBe(3);
    for (const [path, line] of [["cmd", 4], ["args", 5], ["args.0", 6], ["args.3.values.2", 9],
      ["args.4.index", 11], ["envs.LABEL", 12]] as const) expect(result.lineMap.get(base + "." + path)).toBe(line);
  });

  it("ends an indentless sequence at its next sibling", () => {
    const ref = "$" + "{LABEL}";
    expect(parseYaml("args:\n- a\n- b\nenv: { LABEL: " + ref + " }"))
      .toMatchObject({ data: { args: ["a", "b"], env: { LABEL: ref } }, diagnostics: [] });
  });

  it("reads multiline flow values with source lines", () => {
    const parsed = parseYaml("my-server: {args: [a, # first\n b],\n enabled: false}");
    expect(parsed.data).toEqual({ "my-server": { args: ["a", "b"], enabled: false } });
    expect(parsed.lineMap.get("my-server.args.1")).toBe(2);
    expect(parsed.lineMap.get("my-server.enabled")).toBe(3);
  });

  it("isolates prototype keys in flow and block mappings", () => {
    const result = parseYaml("__proto__:\n  constructor: {prototype: 1}");
    expect(result.diagnostics).toEqual([]);
    expect(Object.getPrototypeOf(result.data)).toBeNull();
    expect(Object.getPrototypeOf((result.data.__proto__ as Record<string, unknown>).constructor)).toBeNull();
    expect(result.data.prototype).toBeUndefined();
  });

  it("quotes ambiguous scalars and preserves nested values", () => {
    const values = ["yes", "True", "null", "0.2", "123", "", ":", "#", "a b", "$" + "{VAR}", "C:\\", "'\"", "@pkg"];
    const entry = { args: values, env: Object.fromEntries(values.map(v => [v, v])), timeout: 1, enabled: false };
    const output = serializeYaml("extensions", new Map([["a:b", entry]]));
    expect(parseYaml(output)).toMatchObject({ data: { extensions: { "a:b": entry } }, diagnostics: [] });
  });

  it.each(["\tbad: 1", "  bad", "  bad: [a, b", "  bad: {x: 1", "  bad: 'oops", '  bad: "oops',
    "  bad: {a: 1, a: 2}", "  bad: [1,,2]"])("reports invalid input on the source line (%#)", line => {
    expect(parseYaml("root:\n" + line, "bad.yml").diagnostics[0]).toMatchObject({
      severity: "error", file: "bad.yml", line: 2
    });
  });

  it.each(["root:\n  x: 1\n y: 2", "root:\n  x: 1\n  x: 2", "root:\n  x: 1\n    y: 2"])(
    "rejects inconsistent indentation and duplicate keys (%#)", content => {
      expect(parseYaml(content).diagnostics[0]?.line).toBe(3);
    }
  );
});

describe("YAML documents", () => {
  it.each([
    ["|", "one\ntwo\n"], ["|-", "one\ntwo"], ["|+", "one\ntwo\n\n"],
    [">", "one two\n"], [">-", "one two"], [">+", "one two\n\n"]
  ])("reads %s through dedent", (indicator, value) => {
    const parsed = parseYaml("description: " + indicator + " # note\n  one\n  two\n\nhost:v2: https://example.org/mcp\n... # end");
    expect(parsed).toMatchObject({ diagnostics: [], data: { description: value, "host:v2": "https://example.org/mcp" } });
    expect(parsed.lineMap.get("host:v2")).toBe(5);
  });

  it("keeps paragraphs, indented code and literal comments", () => {
    expect(parseYaml("items:\n  - >-\n    one\n\n    two\n      code\n    # text\n...").data)
      .toEqual({ items: ["one\ntwo\n  code\n# text"] });
    expect(parseYaml("# comment\n  # more\n")).toMatchObject({ data: {}, diagnostics: [] });
    expect(parseYaml("...\nx: 2").diagnostics[0]?.line).toBe(2);
  });
});

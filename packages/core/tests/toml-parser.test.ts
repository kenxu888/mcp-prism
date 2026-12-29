import { describe, expect, it } from "vitest";
import { parseToml } from "../src/toml-parser.js";

describe("parseToml", () => {
  it("parses quoted tables, dotted keys, literal text, and arrays with comments", () => {
    const result = parseToml([
      "# settings", '[mcp_servers."a-b"]', "command = 'npx'", "args = [",
      '  "-y", # option', '  "some#thing",', "]", "enabled = true",
      'extra."one.two" = { label = "x", count = 1_000, values = [1.25, -2e2] }',
      "[mcp_servers.'a-b'.env]", "DIR = 'D:\\data'"
    ].join("\r\n"));
    expect(result.diagnostics).toEqual([]);
    expect(result.data).toEqual({ mcp_servers: { "a-b": {
      command: "npx", args: ["-y", "some#thing"], enabled: true,
      extra: { "one.two": { label: "x", count: 1000, values: [1.25, -200] } },
      env: { DIR: "D:\\data" }
    } } });
    expect(result.lineMap.get("mcp_servers.a-b")).toBe(2);
    expect(result.lineMap.get("mcp_servers.a-b.args.1")).toBe(6);
    expect(result.lineMap.get("mcp_servers.a-b.extra.one.two.count")).toBe(9);
    expect(result.lineMap.get("mcp_servers.a-b.env.DIR")).toBe(11);
  });

  it("decodes basic and multiline strings, preserving literal strings", () => {
    const result = parseToml([
      'a = """', 'hello\\', '    world\\n\\u0061\\U0001f642"""',
      "b = '''", "x\\ny", "z'''", "c = [0xFF, 0b10, 0o7, false]"
    ].join("\n"));
    expect(result.data).toEqual({ a: "helloworld\na🙂", b: "x\\ny\nz", c: [255, 2, 7, false] });
    expect(result.lineMap.get("c")).toBe(7);
  });

  it("locates implicit tables and other Codex config sections", () => {
    const result = parseToml("mcp_servers.a.command = 'tool'\n[[plugins]]\nx = 1\n[[plugins]]\nx = 2");
    expect(result.lineMap.get("mcp_servers.a")).toBe(1);
    expect(result.data.plugins).toEqual([{ x: 1 }, { x: 2 }]);
    expect(result.diagnostics).toEqual([]);
  });

  it.each(["[unclosed", "a = 'oops", "a = [1 2]", "a = { k = }", "a = 01", 'a = "\\q"', "x = 2", "x.y = 3"])(
    "recovers after incorrect syntax (%#)", entry => {
      const result = parseToml("x = 1\n" + entry + "\ny = 3", "bad.toml");
      expect(result.diagnostics[0]).toMatchObject({ file: "bad.toml", line: 2, severity: "error" });
      expect(result.data.y).toBe(3);
    }
  );

  it("does not inherit keys or extend an inline table", () => {
    const result = parseToml("__proto__.item = 4\nnested = {x = 2}\nnested.y = 3");
    expect(result.data.item).toBeUndefined();
    expect(result.diagnostics[0]?.line).toBe(3);
  });
});

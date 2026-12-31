import { CLIENT_FORMATS } from "@mcp-prism/core";
import { describe, expect, it } from "vitest";
import { help, parseArgs } from "../src/args.js";

describe("command line grammar", () => {
  it("accepts and lists every core format for both client flags in both locales", () => {
    expect(CLIENT_FORMATS).toHaveLength(24);
    const en = help("en");
    const zh = help("zh");
    expect(en).toContain("Clients (24)");
    expect(zh).toContain("客户端 (24)");
    for (const text of [en, zh]) {
      expect(text).toContain("templates");
      expect(text).toContain("init <template...>");
    }
    for (const { id } of CLIENT_FORMATS) {
      expect(parseArgs(["convert", "--client", id, "--to", id])).toMatchObject({ client: id, to: id });
      for (const text of [en, zh]) expect(text.split(/[,\s]+/)).toContain(id);
    }
  });

  it("short-circuits help and version before validating commands and flags", () => {
    expect(parseArgs([]).command).toBe("help");
    expect(parseArgs(["unknown", "--lang=zh", "--missing", "-h"])).toEqual({ command: "help", locale: "zh" });
    expect(parseArgs(["convert", "--to", "--help"]).command).toBe("help");
    expect(parseArgs(["ui", "--port", "bad", "--version"]).command).toBe("version");
    expect(parseArgs(["-v", "--bad"]).command).toBe("version");
  });

  it("preserves input order, supports short flags, aliases and a terminator", () => {
    expect(parseArgs(["audit", "a", "--lang", "en", "-fjson", "--stdin", "--locale=zh",
      "--ignore", "one, two", "--ignore=three", "--", "--help", "-v"])).toMatchObject({
      command: "audit", paths: ["a", "-", "--help", "-v"], format: "json", locale: "zh",
      ignoreRules: ["one", "two", "three"], failOn: "error", minSeverity: "info", platform: "auto"
    });
  });

  it("sets per-command defaults and distinguishes explicit port zero", () => {
    expect(parseArgs(["graph"])).toMatchObject({ format: "mermaid" });
    expect(parseArgs(["ui"])).toMatchObject({ host: "127.0.0.1", port: undefined, open: true });
    expect(parseArgs(["ui", "--port=0", "--no-open"])).toMatchObject({ port: 0, open: false });
    expect(parseArgs(["merge", "--to", "codex-cli"])).toMatchObject({
      includeDisabled: true, redactSecrets: false, failOnConflict: false
    });
  });

  it("accepts positional, repeated and comma-separated diff inputs", () => {
    expect(parseArgs(["diff", "a", "b"])).toMatchObject({ base: ["a"], head: ["b"] });
    expect(parseArgs(["diff", "--base", "a,b", "--head=c", "--head", "d"])).toMatchObject({
      base: ["a", "b"], head: ["c", "d"]
    });
    expect(parseArgs(["diff", "--base", "a", "b", "--head", "c", "d"])).toMatchObject({
      base: ["a", "b"], head: ["c", "d"]
    });
  });

  it("parses comma-separated positional diff sets just like named sets", () => {
    const base = "a.json, b.json";
    const head = "c.json,d.json";
    const positional = parseArgs(["diff", base, head]);
    expect(positional).toEqual(parseArgs(["diff", "--base", base, "--head", head]));
    expect(positional).toMatchObject({ base: ["a.json", "b.json"], head: ["c.json", "d.json"] });
    expect(() => parseArgs(["diff", ",", head])).toThrow();
    expect(() => parseArgs(["diff", base, " , "])).toThrow();
  });

  it.each([
    "other", "constructor", "rules file", "rules -f markdown", "graph -f text", "audit --format xml",
    "audit --lang fr", "audit --fail-on fatal", "audit --min-severity none", "audit --ignore",
    "audit --out=", "audit --platform linux", "audit --fake", "audit --client unknown",
    "convert", "merge --to wrong", "convert --to cursor --fail-on-conflict", "ui --stdin",
    "diff a", "diff a b c", "diff --head x", "diff a --base b --head c",
    "ui --port=65536", "ui --port=-1", "ui --port=3.5", "ui --port=1e2"
  ])("rejects %s", line => {
    expect(() => parseArgs(line.split(" "))).toThrow();
  });
});

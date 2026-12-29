import { describe, expect, it } from "vitest";
import { getInput, InputError, parseInputs, parseList } from "../src/inputs.js";

describe("action inputs", () => {
  it("parses comma and newline lists and defaults", () => {
    expect(parseList(" one, two\nthree ")).toEqual(["one", "two", "three"]);
    const inputs = parseInputs({ INPUT_FILES: "a.json\nb.json", INPUT_MAX_FINDINGS: "7" });
    expect(inputs.files).toEqual(["a.json", "b.json"]);
    expect(inputs.maxFindings).toBe(7);
    expect(inputs.includeMermaid).toBe(true);
  });

  it("uses the environment token only when the input is unset", () => {
    expect(parseInputs({ GITHUB_TOKEN: "local-value" }).githubToken).toBe("local-value");
    expect(parseInputs({ INPUT_GITHUB_TOKEN: "explicit-value", GITHUB_TOKEN: "fallback-value" }).githubToken).toBe("explicit-value");
  });

  it("reads the runner's hyphen-preserving input names first", () => {
    const env = {
      "INPUT_FAIL-ON": "warning",
      "INPUT_BASE-FILES": "base.json",
      "INPUT_MIN-SEVERITY": "warning",
      "INPUT_COMMENT-PR": "true",
      "INPUT_WORKING-DIRECTORY": "configs",
      INPUT_FAIL_ON: "none"
    };
    const inputs = parseInputs(env);
    expect(inputs.failOn).toBe("warning");
    expect(inputs.baseFiles).toEqual(["base.json"]);
    expect(inputs.minSeverity).toBe("warning");
    expect(inputs.commentPr).toBe(true);
    expect(inputs.workingDirectory).toBe("configs");
    expect(getInput("fail-on", env)).toBe("warning");
  });

  it("falls back to the legacy underscore spelling only when standard is absent", () => {
    expect(getInput("base-files", { INPUT_BASE_FILES: "legacy.json" })).toBe("legacy.json");
    expect(getInput("base-files", { "INPUT_BASE-FILES": "", INPUT_BASE_FILES: "legacy.json" })).toBeUndefined();
  });

  it("parses every fail-on option", () => {
    for (const value of ["error", "warning", "info", "none"] as const) {
      expect(parseInputs({ "INPUT_FAIL-ON": value }).failOn).toBe(value);
    }
  });

  it("rejects invalid enum, boolean and count values", () => {
    expect(() => parseInputs({ INPUT_PLATFORM: "other" })).toThrow(InputError);
    expect(() => parseInputs({ INPUT_ANNOTATE: "yes" })).toThrow(InputError);
    expect(() => parseInputs({ INPUT_MAX_FINDINGS: "0" })).toThrow(InputError);
  });
});

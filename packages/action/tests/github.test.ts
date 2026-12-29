import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { annotationCommand, truncateComment, updatePullRequestComment, writeOutputs } from "../src/github.js";

function testDirectory(): string {
  const parent = join(process.cwd(), "tests", ".tmp");
  mkdirSync(parent, { recursive: true });
  return mkdtempSync(join(parent, "github-"));
}

describe("GitHub integration helpers", () => {
  it("emits a structured annotation with a title", () => {
    const command = annotationCommand({
      ruleId: "MP-TEST-001", severity: "error", title: "Unsafe value", titleZh: "Unsafe value",
      message: "line one\nline two", messageZh: "line one", recommendation: "fix", recommendationZh: "fix",
      location: { file: "config.json", line: 3 }
    });
    expect(command).toContain("::error file=config.json,line=3,title=MP-TEST-001%3A Unsafe value::line one%0Aline two");
  });

  it("escapes message newlines without escaping message punctuation", () => {
    const command = annotationCommand({
      ruleId: "MP-TEST-002", severity: "warning", title: "Comma, colon: title", titleZh: "title",
      message: "percent% comma, colon: line\nnext", messageZh: "message", recommendation: "fix", recommendationZh: "fix",
      location: { file: "a,b.json", line: 2 }
    });
    expect(command).toContain("title=MP-TEST-002%3A Comma%2C colon%3A title::percent%25 comma, colon: line%0Anext");
  });

  it("closes an open fence when a comment is truncated", () => {
    const result = truncateComment("```json\n" + "x".repeat(70_000), 65_536);
    expect(result.length).toBeLessThanOrEqual(65_536);
    expect(result.endsWith("\n```")).toBe(true);
  });

  it("updates an existing marked comment after at most twenty pages", async () => {
    const directory = testDirectory();
    const event = join(directory, "event.json");
    writeFileSync(event, JSON.stringify({ pull_request: { number: 4 } }));
    const calls: string[] = [];
    const response = async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (!init?.method) {
        const page = Number(new URL(url).searchParams.get("page"));
        if (page === 20) return { ok: true, status: 200, json: async () => [{ id: 99, body: "<!-- mcp-prism-comment -->" }] };
        return { ok: true, status: 200, json: async () => Array.from({ length: 100 }, (_, index) => ({ id: index, body: "other" })) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };
    expect(await updatePullRequestComment("<!-- mcp-prism-comment -->\nreport", "local-value", {
      GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY: "owner/repository"
    }, response)).toBe(true);
    expect(calls.length).toBe(21);
    expect(calls.at(-1)).toContain("PATCH");
    expect(calls.at(-1)).toContain("/issues/comments/99");
    rmSync(directory, { recursive: true, force: true });
  });

  it("uses an enterprise API root and the issue comments collection for new comments", async () => {
    const directory = testDirectory();
    const event = join(directory, "event.json");
    writeFileSync(event, JSON.stringify({ pull_request: { number: 8 } }));
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    const response = async (url: string, init?: { method?: string; body?: string }) => {
      calls.push({ url, method: init?.method, body: init?.body });
      return { ok: true, status: 200, json: async () => [] };
    };
    await updatePullRequestComment("report", "local-value", {
      GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY: "owner/repository", GITHUB_API_URL: "https://ghe.example/api/"
    }, response);
    expect(calls[0]?.url).toContain("https://ghe.example/api/repos/owner/repository/issues/8/comments");
    expect(calls.at(-1)?.url).toBe("https://ghe.example/api/repos/owner/repository/issues/8/comments");
    expect(calls.at(-1)?.method).toBe("POST");
    expect(calls.at(-1)?.body).toContain("mcp-prism-comment");
    rmSync(directory, { recursive: true, force: true });
  });

  it("stops comment pagination at twenty pages when no marker exists", async () => {
    const directory = testDirectory();
    const event = join(directory, "event.json");
    writeFileSync(event, JSON.stringify({ pull_request: { number: 9 } }));
    const pages: number[] = [];
    const response = async (url: string, init?: { method?: string }) => {
      if (!init?.method) pages.push(Number(new URL(url).searchParams.get("page")));
      return { ok: true, status: 200, json: async () => init?.method ? {} : Array.from({ length: 100 }, () => ({ body: "other" })) };
    };
    await updatePullRequestComment("report", "local-value", {
      GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY: "owner/repository"
    }, response);
    expect(pages).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    rmSync(directory, { recursive: true, force: true });
  });

  it("writes declared outputs without changing their values", () => {
    const directory = testDirectory();
    const output = join(directory, "output.txt");
    writeOutputs({ score: 100, grade: "A", "server-count": 0, "high-risk-count": 0, "conflict-count": 0,
      "error-count": 0, "warning-count": 0, "info-count": 0, passed: true, "score-delta": 0,
      "report-json-path": "report.json", "report-markdown-path": "report.md" }, { GITHUB_OUTPUT: output });
    expect(readFileSync(output, "utf8")).toContain("score=100");
    rmSync(directory, { recursive: true, force: true });
  });

  it("uses a collision-free heredoc for multiline outputs", () => {
    const directory = testDirectory();
    const output = join(directory, "output.txt");
    writeOutputs({ score: "first\nMCP_PRISM_OUTPUT_score\nlast", grade: "A", "server-count": 0,
      "high-risk-count": 0, "conflict-count": 0, "error-count": 0, "warning-count": 0, "info-count": 0,
      passed: true, "score-delta": 0, "report-json-path": "report.json", "report-markdown-path": "report.md" },
      { GITHUB_OUTPUT: output });
    const content = readFileSync(output, "utf8");
    expect(content).toContain("score<<MCP_PRISM_OUTPUT_score_1");
    expect(content).toContain("first\nMCP_PRISM_OUTPUT_score\nlast\nMCP_PRISM_OUTPUT_score_1");
    rmSync(directory, { recursive: true, force: true });
  });
});

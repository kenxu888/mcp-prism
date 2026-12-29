import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
export const releaseDir = join(root, "dist", "release");

function collectSources(sources, dir, prefix) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  )) {
    const path = join(dir, entry.name);
    const id = prefix + "/" + entry.name;
    if (entry.isDirectory()) collectSources(sources, path, id);
    else if (entry.isFile() && id.endsWith(".ts") && !id.endsWith(".d.ts") && id !== "cli/bin.ts") {
      sources.set(id.slice(0, -3) + ".js", path);
    }
  }
}

function resolveTarget(sources, id, request) {
  if (request === "@mcp-prism/core") return "core/index.js";
  if (request.startsWith("./") || request.startsWith("../")) {
    const base = posix.join(posix.dirname(id), request).replace(/\.ts$/, ".js");
    return [base, base + ".js", base + "/index.js"].find(key => sources.has(key));
  }
}

function linkImports(sources, id) {
  return context => {
    const { factory } = context;
    function visit(node) {
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== "require") {
        return ts.visitEachChild(node, visit, context);
      }
      const [arg] = node.arguments;
      if (node.arguments.length !== 1 || !ts.isStringLiteral(arg)) throw new Error("Dynamic import in " + id);
      if (arg.text.startsWith("node:") && isBuiltin(arg.text)) return node;
      const target = resolveTarget(sources, id, arg.text);
      if (!target || !sources.has(target)) throw new Error("Unresolved import " + arg.text + " in " + id);
      return factory.createCallExpression(factory.createIdentifier("__load"), undefined, [factory.createStringLiteral(target)]);
    }
    return source => ts.visitNode(source, visit);
  };
}

function transpile(sources, id, fileName) {
  const result = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      newLine: ts.NewLineKind.LineFeed,
      removeComments: true
    },
    reportDiagnostics: true,
    transformers: { after: [linkImports(sources, id)] }
  });
  for (const diagnostic of result.diagnostics ?? []) {
    if (diagnostic.category === ts.DiagnosticCategory.Error) {
      throw new Error(id + " " + ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    }
  }
  return result.outputText.trimEnd();
}

function readAssets(webDistDir) {
  const assets = {};
  for (const name of ["index.html", "styles.css", "app.js"]) {
    const path = join(webDistDir, name);
    try {
      assets["/" + name] = readFileSync(path, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      throw new Error("Missing Web asset " + path + ". Run npm run build -w @mcp-prism/web first.");
    }
  }
  return assets;
}

export function buildStandalone({ outDir = releaseDir, webDistDir = join(root, "apps", "web", "dist") } = {}) {
  const assets = readAssets(webDistDir);
  const sources = new Map();
  for (const name of ["core", "cli"]) collectSources(sources, join(root, "packages", name, "src"), name);

  const output = ['"use strict";', "const modules = {"];
  for (const [id, fileName] of sources) {
    output.push(JSON.stringify(id) + "(module, exports) {", transpile(sources, id, fileName), "},");
  }
  output.push(`};
const cache = new Map();
function __load(id) {
  if (cache.has(id)) return cache.get(id).exports;
  const module = { exports: {} };
  cache.set(id, module);
  modules[id](module, module.exports);
  return module.exports;
}
globalThis.__MCP_PRISM_WEB_ASSETS__ = ${JSON.stringify(assets)};`);

  // The CLI worktree initially contains only index.ts with CLI_VERSION.
  const placeholder = !sources.has("cli/cli.js");
  if (placeholder) {
    output.push(`if (process.argv.slice(2).some(arg => arg === "--version" || arg === "-v")) {
  console.log(__load("cli/index.js").CLI_VERSION);
} else {
  console.error("CLI implementation missing. Build again with packages/cli/src/cli.ts.");
  process.exitCode = 1;
}`);
  } else {
    output.push(`Promise.resolve(__load("cli/cli.js").runCli(process.argv.slice(2), { cwd: process.cwd() }))
.then(code => { process.exitCode = code; }).catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});`);
  }

  const bundlePath = join(outDir, "mcp-prism.cjs");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(bundlePath, output.join("\n").replace(/\r\n?/g, "\n") + "\n");
  return { bundlePath, placeholder };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(buildStandalone().bundlePath);
}

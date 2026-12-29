import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const web = fileURLToPath(new URL("../", import.meta.url));
const core = fileURLToPath(new URL("../../../packages/core/src/", import.meta.url));
const sources = new Map();

function collectSources(rootName, dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const fullPath = join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) collectSources(rootName, fullPath, rel);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      sources.set(`${rootName}/${rel.replace(/\.ts$/, ".js")}`, fullPath);
    }
  }
}

collectSources("core", core);
collectSources("web", join(web, "src"));

function resolveTarget(id, request) {
  if (request === "@mcp-prism/core") return "core/index.js";
  if (request.startsWith("./") || request.startsWith("../")) {
    const candidate = posix.join(posix.dirname(id), request);
    if (sources.has(candidate)) return candidate;
    if (sources.has(`${candidate}.js`)) return `${candidate}.js`;
    if (sources.has(`${candidate}/index.js`)) return `${candidate}/index.js`;
  }
  return undefined;
}

function linkImports(id) {
  return context => {
    const { factory } = context;
    function visit(node) {
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== "require") {
        return ts.visitEachChild(node, visit, context);
      }
      const [argument] = node.arguments;
      if (node.arguments.length !== 1 || !ts.isStringLiteral(argument)) throw new Error("Dynamic dependency in " + id);
      const request = argument.text;
      const target = resolveTarget(id, request);
      if (!target || !sources.has(target)) throw new Error("Unsupported browser import " + request + " in " + id);
      return factory.createCallExpression(factory.createIdentifier("__load"), undefined, [factory.createStringLiteral(target)]);
    }
    return source => ts.visitNode(source, visit);
  };
}

const output = ["(() => {", '"use strict";', "const modules = {"];
for (const [id, fileName] of sources) {
  const result = ts.transpileModule(readFileSync(fileName, "utf8"), {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      newLine: ts.NewLineKind.LineFeed,
      removeComments: true
    },
    reportDiagnostics: true,
    transformers: { after: [linkImports(id)] }
  });
  for (const diagnostic of result.diagnostics ?? []) {
    if (diagnostic.category === ts.DiagnosticCategory.Error) {
      throw new Error(id + " " + ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    }
  }
  if (/["']node:[a-z]/i.test(result.outputText)) throw new Error("Node reference in " + id);
  output.push(JSON.stringify(id) + "(module, exports) {", result.outputText.trimEnd(), "},");
}

const entryLoad = sources.has("web/entry.js") ? '__load("web/entry.js");\n' : "";
output.push(`};
const cache = new Map();
function __load(id) {
  if (cache.has(id)) return cache.get(id).exports;
  const module = { exports: {} };
  cache.set(id, module);
  modules[id](module, module.exports);
  return module.exports;
}
${entryLoad}return __load("web/index.js");
})();
`);

const dist = join(web, "dist");
mkdirSync(dist, { recursive: true });
for (const name of ["index.html", "styles.css"]) {
  const srcPath = join(web, "src", name);
  if (existsSync(srcPath)) copyFileSync(srcPath, join(dist, name));
}
writeFileSync(join(dist, "app.js"), output.join("\n"));
writeFileSync(join(dist, ".nojekyll"), "");
console.log("Built apps/web/dist");

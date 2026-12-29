import { runAction } from "./action.js";

runAction().then(result => {
  if (!result.outputs.passed) process.exitCode = 1;
}).catch(error => {
  const message = error instanceof Error ? error.message : "Action failed";
  console.error(`MCP Prism action failed: ${message}`);
  process.exitCode = 1;
});

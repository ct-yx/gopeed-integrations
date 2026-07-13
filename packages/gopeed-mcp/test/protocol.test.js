import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const server = fileURLToPath(new URL("../src/index.js", import.meta.url));

test("implements MCP initialization and publishes Gopeed tools", () => {
  const input = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
  ].map(JSON.stringify).join("\n");
  const child = spawnSync(process.execPath, [server], { input, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  const replies = child.stdout.trim().split("\n").map(JSON.parse);
  assert.equal(replies[0].result.serverInfo.name, "gopeed-mcp");
  assert.ok(replies[1].result.tools.some((item) => item.name === "gopeed_list_tasks"));
  assert.ok(replies[1].result.tools.some((item) => item.name === "gopeed_list_extensions"));
});

#!/usr/bin/env node
import readline from "node:readline";
import { GopeedApiError, GopeedClient } from "./gopeed-client.js";
import { redactSensitive } from "./redact.js";

const client = new GopeedClient();

const tools = [
  tool("gopeed_status", "Read Gopeed version, runtime and connection state.", { type: "object", properties: {} }, () => client.request("GET", "/api/v1/info")),
  tool("gopeed_get_config", "Read Gopeed's downloader configuration, including the default download directory.", { type: "object", properties: {} }, () => client.request("GET", "/api/v1/config")),
  tool("gopeed_list_tasks", "Read tasks from the Gopeed task screen. Optionally filter by status.", { type: "object", properties: { status: { type: "array", items: { type: "string", enum: ["ready", "running", "pause", "wait", "error", "done"] }, description: "One or more Gopeed task statuses." } } }, ({ status }) => client.request("GET", "/api/v1/tasks", { query: status?.length ? { status: status.join(",") } : undefined })),
  tool("gopeed_get_task", "Read one Gopeed task, including its progress, URL, headers and destination.", required({ task_id: string("Gopeed task ID.") }, ["task_id"]), ({ task_id }) => client.request("GET", `/api/v1/tasks/${encodeURIComponent(task_id)}`)),
  tool("gopeed_create_download", "Create one or more download tasks in Gopeed. Matches the create-task screen: URLs, folder, filename, connections and HTTP headers.", required({ urls: { type: "array", items: { type: "string" }, minItems: 1, description: "Download URLs. A separate task is created for each URL." }, download_dir: string("Destination directory; defaults to Gopeed's configured directory."), name: string("Optional output filename for a single URL."), connections: { type: "integer", minimum: 1, maximum: 256, description: "HTTP connections for each task, such as 64." }, headers: { type: "object", additionalProperties: { type: "string" }, description: "HTTP request headers, e.g. Cookie or Referer." }, labels: { type: "object", additionalProperties: { type: "string" }, description: "Optional task labels." }, skip_verify_cert: { type: "boolean", description: "Allow invalid TLS certificates." }, direct_download: { type: "boolean", description: "Start tasks immediately. Defaults to true; false creates paused tasks." } }, ["urls"]), createDownloads),
  tool("gopeed_pause_task", "Pause one Gopeed task.", required({ task_id: string("Gopeed task ID.") }, ["task_id"]), ({ task_id }) => client.request("PUT", `/api/v1/tasks/${encodeURIComponent(task_id)}/pause`)),
  tool("gopeed_resume_task", "Resume one paused Gopeed task.", required({ task_id: string("Gopeed task ID.") }, ["task_id"]), ({ task_id }) => client.request("PUT", `/api/v1/tasks/${encodeURIComponent(task_id)}/continue`)),
  tool("gopeed_delete_task", "Delete one task. Set delete_files to true only when downloaded files should also be removed.", required({ task_id: string("Gopeed task ID."), delete_files: { type: "boolean", default: false, description: "Also remove downloaded files (irreversible)." } }, ["task_id"]), ({ task_id, delete_files }) => client.request("DELETE", `/api/v1/tasks/${encodeURIComponent(task_id)}`, { query: { force: String(Boolean(delete_files)) } })),
  tool("gopeed_list_extensions", "Read all installed Gopeed extensions from the Extensions screen.", { type: "object", properties: {} }, () => client.request("GET", "/api/v1/extensions")),
  tool("gopeed_get_extension", "Read a Gopeed extension including its settings.", required({ identity: string("Extension identity." ) }, ["identity"]), ({ identity }) => client.request("GET", `/api/v1/extensions/${encodeURIComponent(identity)}`)),
  tool("gopeed_set_extension_enabled", "Enable or disable an installed Gopeed extension.", required({ identity: string("Extension identity."), enabled: { type: "boolean", description: "Whether the extension should be enabled." } }, ["identity", "enabled"]), ({ identity, enabled }) => client.request("PUT", `/api/v1/extensions/${encodeURIComponent(identity)}/switch`, { body: { status: !enabled } })),
  tool("gopeed_update_extension_settings", "Update values exposed by an installed Gopeed extension.", required({ identity: string("Extension identity."), settings: { type: "object", additionalProperties: true, description: "Setting-name to value map." } }, ["identity", "settings"]), ({ identity, settings }) => client.request("PUT", `/api/v1/extensions/${encodeURIComponent(identity)}/settings`, { body: { settings } })),
  tool("gopeed_install_extension", "Install a Gopeed extension from a Git repository URL, or a local folder when dev_mode is true.", required({ source: string("Git repository URL, or local extension folder in dev mode."), dev_mode: { type: "boolean", default: false } }, ["source"]), ({ source, dev_mode }) => client.request("POST", "/api/v1/extensions", { body: { url: source, devMode: Boolean(dev_mode) } })),
];

const byName = new Map(tools.map((item) => [item.name, item]));

async function createDownloads({ urls, download_dir, name, connections, headers, labels, skip_verify_cert = false, direct_download = true }) {
  if (name && urls.length > 1) throw new Error("name can only be used with one URL");
  const makeRequest = (url, index) => ({
    req: { url, rawUrl: url, labels, skipVerifyCert: Boolean(skip_verify_cert), extra: Object.keys(headers || {}).length ? { method: "GET", header: headers, body: "" } : undefined },
    opts: { name: index === 0 ? name || "" : "", path: download_dir || "", selectFiles: [], extra: connections ? { connections } : undefined },
  });
  const result = urls.length === 1
    ? await client.request("POST", "/api/v1/tasks", { body: makeRequest(urls[0], 0) })
    : await client.request("POST", "/api/v1/tasks/batch", { body: { reqs: urls.map(makeRequest), opts: { extra: connections ? { connections } : undefined } } });
  const taskIds = Array.isArray(result) ? result : [result];
  if (!direct_download) await Promise.all(taskIds.map((taskId) => client.request("PUT", `/api/v1/tasks/${encodeURIComponent(taskId)}/pause`)));
  return result;
}

function tool(name, description, inputSchema, handler) { return { name, description, inputSchema, handler }; }
function string(description) { return { type: "string", description }; }
function required(properties, requiredKeys) { return { type: "object", properties, required: requiredKeys, additionalProperties: false }; }

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let pendingRequests = 0;
let inputClosed = false;
rl.on("line", async (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (request.method === "notifications/initialized") return;
  pendingRequests += 1;
  const response = { jsonrpc: "2.0", id: request.id };
  try {
    response.result = await handle(request.method, request.params || {});
  } catch (error) {
    response.error = { code: -32000, message: error instanceof GopeedApiError ? error.message : `Gopeed MCP error: ${error.message}` };
  } finally {
    if (request.id !== undefined) process.stdout.write(`${JSON.stringify(response)}\n`);
    pendingRequests -= 1;
    if (inputClosed && pendingRequests === 0) setImmediate(() => process.exit(0));
  }
});
rl.on("close", () => {
  inputClosed = true;
  if (pendingRequests === 0) process.exit(0);
});

async function handle(method, params) {
  if (method === "initialize") return { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "gopeed-mcp", version: "0.1.0" } };
  if (method === "tools/list") return { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
  if (method === "tools/call") {
    const selected = byName.get(params.name);
    if (!selected) throw new Error(`unknown tool: ${params.name}`);
    const data = await selected.handler(params.arguments || {});
    const safeData = redactSensitive(data ?? { ok: true });
    return { content: [{ type: "text", text: JSON.stringify(safeData, null, 2) }], structuredContent: safeData };
  }
  throw new Error(`unsupported method: ${method}`);
}

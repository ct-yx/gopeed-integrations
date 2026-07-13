# Gopeed MCP

An MCP server that exposes the official Gopeed REST API to an MCP client. It can read the task screen, create downloads with the same fields exposed by Gopeed's create screen, and read/manage installed extensions.

## Connection

The server chooses its transport in this order:

1. `GOPEED_BASE_URL` — a Gopeed web/Docker server or a desktop instance configured for TCP (for example `http://127.0.0.1:9999`).
2. `GOPEED_SOCKET_PATH` — an explicit path to Gopeed's desktop Unix socket.
3. `<system temp directory>/gopeed.sock` — the default macOS/Linux Gopeed desktop socket.

Set `GOPEED_API_TOKEN` when Gopeed's API token is enabled. The token remains in the process environment and is never included in tool output.

Sensitive values returned by Gopeed (such as extension cookies, client secrets and request authorization headers) are automatically replaced with `[REDACTED]`. Update them through Gopeed directly when needed.

To let the desktop MCP read its data, open Gopeed's **Settings → Server**, select **TCP**, set a loopback address such as `127.0.0.1:9999`, and restart Gopeed. Unix sockets also work when Gopeed is using its default socket path.

## Tools

- `gopeed_status`, `gopeed_get_config`
- `gopeed_list_tasks`, `gopeed_get_task`, `gopeed_create_download`
- `gopeed_pause_task`, `gopeed_resume_task`, `gopeed_delete_task`
- `gopeed_list_extensions`, `gopeed_get_extension`, `gopeed_set_extension_enabled`, `gopeed_update_extension_settings`, `gopeed_install_extension`

`gopeed_create_download` supports multiple URLs, output directory, rename, number of connections, request headers, labels, and certificate verification. It sends the same `req` and `opts` structure used by Gopeed's native UI and official browser extension.

## Development

```sh
npm test
npm run start:gopeed
```

The implementation intentionally has no runtime npm dependencies; Node 18+ is enough.

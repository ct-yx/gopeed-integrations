# Gopeed integrations

This repository is a workspace for integrations built around [Gopeed](https://github.com/GopeedLab/gopeed).

| Package | Purpose |
| --- | --- |
| [`packages/gopeed-mcp`](packages/gopeed-mcp) | MCP server for inspecting and controlling a local or remote Gopeed instance. |

Each integration belongs in its own directory under `packages/`, so adding a future Gopeed plugin or automation does not mix its code with the MCP server.

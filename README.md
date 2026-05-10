# uuid-mcp

[![npm](https://img.shields.io/npm/v/@mukundakatta/uuid-mcp.svg)](https://www.npmjs.com/package/@mukundakatta/uuid-mcp)
[![mcp](https://img.shields.io/badge/protocol-MCP-blue.svg)](https://modelcontextprotocol.io)

MCP server: generate, validate, and decode UUID v4 and v7.

## Tools

- `generate` — emit one or more UUIDs (`v4` random or `v7` time-ordered).
- `validate` — check format + extract version + variant.

```json
{ "version": "v7", "count": 3 }
```

→ `{ "uuids": ["01928a3c-...", "01928a3c-...", "01928a3c-..."] }`

```json
{ "uuid": "01928a3c-9aef-7000-8000-000000000000" }
```

→ `{ "valid": true, "version": 7, "variant": "rfc4122", "timestamp_ms": 1729536000000 }`

MIT.

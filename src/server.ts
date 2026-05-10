#!/usr/bin/env node
import { randomBytes, randomUUID } from 'node:crypto';

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const VERSION = '0.1.0';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function generateV4(): string {
  return randomUUID();
}

/** Generate a UUID v7 (time-ordered, 48-bit ms timestamp + 74 random bits). */
export function generateV7(now = Date.now()): string {
  const ts = BigInt(now);
  const buf = randomBytes(16);
  // Bytes 0-5: 48-bit big-endian unix-ms timestamp.
  buf[0] = Number((ts >> 40n) & 0xffn);
  buf[1] = Number((ts >> 32n) & 0xffn);
  buf[2] = Number((ts >> 24n) & 0xffn);
  buf[3] = Number((ts >> 16n) & 0xffn);
  buf[4] = Number((ts >> 8n) & 0xffn);
  buf[5] = Number(ts & 0xffn);
  // Byte 6: high nibble = version (7), low nibble = random.
  buf[6] = (buf[6] & 0x0f) | 0x70;
  // Byte 8: top two bits = variant (10).
  buf[8] = (buf[8] & 0x3f) | 0x80;
  return [
    buf.subarray(0, 4).toString('hex'),
    buf.subarray(4, 6).toString('hex'),
    buf.subarray(6, 8).toString('hex'),
    buf.subarray(8, 10).toString('hex'),
    buf.subarray(10, 16).toString('hex'),
  ].join('-');
}

export interface ValidationResult {
  valid: boolean;
  version?: number;
  variant?: 'rfc4122' | 'reserved' | 'microsoft' | 'future' | 'nil';
  timestamp_ms?: number;
  error?: string;
}

export function validate(uuid: string): ValidationResult {
  if (!UUID_RE.test(uuid)) return { valid: false, error: 'not a UUID' };
  if (uuid === '00000000-0000-0000-0000-000000000000') {
    return { valid: true, variant: 'nil' };
  }
  const hex = uuid.replace(/-/g, '');
  const versionNibble = parseInt(hex[12], 16);
  const variantNibble = parseInt(hex[16], 16);
  let variant: ValidationResult['variant'];
  if ((variantNibble & 0x8) === 0) variant = 'reserved';
  else if ((variantNibble & 0xc) === 0x8) variant = 'rfc4122';
  else if ((variantNibble & 0xe) === 0xc) variant = 'microsoft';
  else variant = 'future';
  const out: ValidationResult = { valid: true, version: versionNibble, variant };
  if (versionNibble === 7) {
    out.timestamp_ms = parseInt(hex.slice(0, 12), 16);
  }
  return out;
}

const server = new Server({ name: 'uuid', version: VERSION }, { capabilities: { tools: {} } });

const TOOLS = [
  {
    name: 'generate',
    description: 'Generate one or more UUIDs. Versions: v4 (random) or v7 (time-ordered, sortable by creation time).',
    inputSchema: {
      type: 'object',
      properties: {
        version: { type: 'string', enum: ['v4', 'v7'], default: 'v4' },
        count: { type: 'integer', minimum: 1, maximum: 1000, default: 1 },
      },
    },
  },
  {
    name: 'validate',
    description: 'Validate a UUID and extract its version, variant, and (for v7) embedded timestamp.',
    inputSchema: {
      type: 'object',
      properties: { uuid: { type: 'string', description: 'UUID to validate.' } },
      required: ['uuid'],
    },
  },
] as const;

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  try {
    if (name === 'generate') {
      const a = args as unknown as { version?: 'v4' | 'v7'; count?: number };
      const version = a.version ?? 'v4';
      const count = a.count ?? 1;
      const uuids = Array.from({ length: count }, () =>
        version === 'v7' ? generateV7() : generateV4(),
      );
      return jsonResult({ version, uuids });
    }
    if (name === 'validate') {
      const a = args as unknown as { uuid: string };
      return jsonResult(validate(a.uuid));
    }
    return errorResult('unknown tool: ' + name);
  } catch (err) {
    return errorResult('internal error: ' + (err as Error).message);
  }
});

function jsonResult(value: unknown) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}
function errorResult(message: string) {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

// Only start the stdio server when run as a script — not when imported by tests.
if (import.meta.url === `file://${process.argv[1]}`) {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(`uuid MCP server v${VERSION} ready on stdio\n`);
}

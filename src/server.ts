#!/usr/bin/env node
import { randomBytes, randomUUID } from 'node:crypto';

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const VERSION = '0.1.1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COUNT = 1000;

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

/**
 * Validate and normalize `generate` arguments. The MCP SDK does not enforce a
 * tool's declared inputSchema, so the server must guard its own bounds — an
 * unchecked `count` would otherwise allow an unbounded array allocation (DoS).
 */
export function parseGenerateArgs(args: unknown): { version: 'v4' | 'v7'; count: number } {
  const a = (args ?? {}) as { version?: unknown; count?: unknown };

  let version: 'v4' | 'v7' = 'v4';
  if (a.version !== undefined) {
    if (a.version !== 'v4' && a.version !== 'v7') {
      throw new Error("version must be 'v4' or 'v7'");
    }
    version = a.version;
  }

  let count = 1;
  if (a.count !== undefined) {
    if (typeof a.count !== 'number' || !Number.isInteger(a.count)) {
      throw new Error('count must be an integer');
    }
    if (a.count < 1 || a.count > MAX_COUNT) {
      throw new Error(`count must be between 1 and ${MAX_COUNT}`);
    }
    count = a.count;
  }

  return { version, count };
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
      const { version, count } = parseGenerateArgs(args);
      const uuids = Array.from({ length: count }, () =>
        version === 'v7' ? generateV7() : generateV4(),
      );
      return jsonResult({ version, uuids });
    }
    if (name === 'validate') {
      const a = (args ?? {}) as { uuid?: unknown };
      if (typeof a.uuid !== 'string') {
        return errorResult('uuid must be a string');
      }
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

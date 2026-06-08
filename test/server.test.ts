import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { generateV4, generateV7, parseGenerateArgs, validate } from '../src/server.js';

test('v4 has version 4 and rfc4122 variant', () => {
  const u = generateV4();
  const r = validate(u);
  assert.equal(r.valid, true);
  assert.equal(r.version, 4);
  assert.equal(r.variant, 'rfc4122');
});

test('v7 has version 7 and rfc4122 variant', () => {
  const u = generateV7();
  const r = validate(u);
  assert.equal(r.version, 7);
  assert.equal(r.variant, 'rfc4122');
});

test('v7 timestamp matches generation time', () => {
  const t = 1729536000000;
  const u = generateV7(t);
  const r = validate(u);
  assert.equal(r.timestamp_ms, t);
});

test('v7s generated in sequence sort lexicographically by time', () => {
  const a = generateV7(1000);
  const b = generateV7(2000);
  const c = generateV7(3000);
  assert.ok(a < b);
  assert.ok(b < c);
});

test('invalid UUID rejected', () => {
  const r = validate('not-a-uuid');
  assert.equal(r.valid, false);
});

test('nil UUID detected', () => {
  const r = validate('00000000-0000-0000-0000-000000000000');
  assert.equal(r.variant, 'nil');
});

test('many generated v4s are unique', () => {
  const set = new Set();
  for (let i = 0; i < 100; i++) set.add(generateV4());
  assert.equal(set.size, 100);
});

test('variant detection: microsoft, future, reserved', () => {
  assert.equal(validate('00000000-0000-4000-c000-000000000001').variant, 'microsoft');
  assert.equal(validate('00000000-0000-4000-e000-000000000001').variant, 'future');
  assert.equal(validate('00000000-0000-4000-0000-000000000001').variant, 'reserved');
});

test('parseGenerateArgs defaults to v4, count 1', () => {
  assert.deepEqual(parseGenerateArgs(undefined), { version: 'v4', count: 1 });
  assert.deepEqual(parseGenerateArgs({}), { version: 'v4', count: 1 });
});

test('parseGenerateArgs accepts valid version and count', () => {
  assert.deepEqual(parseGenerateArgs({ version: 'v7', count: 5 }), { version: 'v7', count: 5 });
});

test('parseGenerateArgs rejects out-of-range count', () => {
  assert.throws(() => parseGenerateArgs({ count: 0 }), /between 1 and 1000/);
  assert.throws(() => parseGenerateArgs({ count: 1001 }), /between 1 and 1000/);
  assert.throws(() => parseGenerateArgs({ count: -1 }), /between 1 and 1000/);
});

test('parseGenerateArgs rejects non-integer count', () => {
  assert.throws(() => parseGenerateArgs({ count: 2.5 }), /integer/);
  assert.throws(() => parseGenerateArgs({ count: 'many' }), /integer/);
});

test('parseGenerateArgs rejects unknown version', () => {
  assert.throws(() => parseGenerateArgs({ version: 'v1' }), /v4.*v7/);
});

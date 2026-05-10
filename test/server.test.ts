import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { generateV4, generateV7, validate } from '../src/server.js';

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

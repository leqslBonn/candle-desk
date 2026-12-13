import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register('./ts-resolve-hook.mjs', import.meta.url);
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.document ??= { documentElement: { lang: 'th', dataset: {} } };
const { addBars, barsBetween, candleClose, isInterval } = await import('../src/timeframes.ts');

const utc = (...parts) => Date.UTC(...parts) / 1_000;

test('1M is its own interval, distinct from 1m', () => {
  assert.equal(isInterval('1M'), true);
  assert.equal(isInterval('1m'), true);
});

test('monthly candles close on the first of the next UTC month, whatever its length', () => {
  assert.equal(candleClose(utc(2026, 1, 1), '1M'), utc(2026, 2, 1));
  assert.equal(candleClose(utc(2026, 11, 1), '1M'), utc(2027, 0, 1));
  assert.equal(candleClose(utc(2026, 0, 1), '1y'), utc(2027, 0, 1));
  assert.equal(candleClose(utc(2026, 0, 1, 5), '1h'), utc(2026, 0, 1, 6));
});

test('calendar bar counting and projection agree', () => {
  assert.equal(barsBetween(utc(2025, 10, 1), utc(2026, 2, 1), '1M'), 4);
  assert.equal(addBars(utc(2025, 10, 1), 4, '1M'), utc(2026, 2, 1));
  assert.equal(addBars(utc(2026, 0, 1), -2, '1M'), utc(2025, 10, 1));
  assert.equal(barsBetween(utc(2026, 0, 1), utc(2026, 0, 1, 3), '1h'), 3);
});

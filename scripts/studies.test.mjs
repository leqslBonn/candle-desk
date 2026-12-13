import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register('./ts-resolve-hook.mjs', import.meta.url);
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.document ??= { documentElement: { lang: 'th', dataset: {} } };
const { studyRow } = await import('../src/market-studies.ts');

const settings = { fast: 12, slow: 26, source: 'close' };
const day = 86_400 * 20_000;

function rowsFor(candles, cdc = settings) {
  const rows = [];
  candles.forEach((candle, index) => rows.push(studyRow(candle, rows, index, cdc)));
  return rows;
}

test('VWAP bands are one volume-weighted standard deviation around VWAP and restart each UTC day', () => {
  const rows = rowsFor([
    { time: day, open: 10, high: 10, low: 10, close: 10, volume: 1 },
    { time: day + 3_600, open: 20, high: 20, low: 20, close: 20, volume: 3 },
    { time: day + 86_400, open: 50, high: 50, low: 50, close: 50, volume: 2 },
  ]);
  // Mean 17.5, variance (100·1 + 400·3)/4 − 17.5² = 18.75.
  assert.equal(rows[1].vwap, 17.5);
  assert.ok(Math.abs(rows[1].vwapUpper - (17.5 + Math.sqrt(18.75))) < 1e-9);
  assert.ok(Math.abs(rows[1].vwapLower - (17.5 - Math.sqrt(18.75))) < 1e-9);
  assert.equal(rows[2].vwap, 50);
  assert.equal(rows[2].vwapUpper, 50);
});

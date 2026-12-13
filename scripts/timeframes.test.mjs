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

test('custom intervals are accepted only when they divide a day or are whole days or weeks', async () => {
  const { intervals, sourceInterval, bucketOpen } = await import('../src/timeframes.ts');
  assert.equal(isInterval('45m'), true);
  assert.equal(intervals['45m'].seconds, 2_700);
  assert.equal(sourceInterval('45m'), '15m');
  assert.equal(isInterval('7m'), false);
  assert.equal(isInterval('60m'), false);
  assert.equal(isInterval('2d'), true);
  assert.equal(sourceInterval('2d'), '1d');
  assert.equal(isInterval('2w'), true);
  assert.equal(sourceInterval('2w'), '1w');
  // Two-week buckets start on a Monday.
  assert.equal(new Date(bucketOpen(utc(2026, 11, 13), '2w') * 1_000).getUTCDay(), 1);
  assert.equal(bucketOpen(utc(2026, 0, 1, 1, 50), '45m'), utc(2026, 0, 1, 1, 30));
});

test('merged buckets drop a partial first bucket and close only when complete', async () => {
  const { mergeIntoBuckets } = await import('../src/custom-candles.ts');
  const start = utc(2026, 0, 1);
  const candle = (minutes, closed = true) => ({ time: start + minutes * 60, open: minutes, high: minutes + 1, low: minutes - 1, close: minutes, volume: 1, closed });
  const source = [candle(15), candle(30), candle(45), candle(60), candle(75, false)];
  const buckets = mergeIntoBuckets(source, '45m', '15m', false);
  assert.deepEqual(buckets.map((bar) => (bar.time - start) / 60), [45]);
  assert.equal(buckets[0].volume, 3);
  assert.equal(buckets[0].open, 45);
  assert.equal(buckets[0].close, 75);
  assert.equal(buckets[0].closed, false);
  const kept = mergeIntoBuckets(source, '45m', '15m', true);
  assert.deepEqual(kept.map((bar) => (bar.time - start) / 60), [0, 45]);
  assert.equal(kept[0].closed, true);
});

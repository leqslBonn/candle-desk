import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateMvrv, dailyPointAtCandle } from '../src/mvrv.ts';

const day = 86_400;
const january1 = Date.UTC(2024, 0, 1) / 1_000;
const row = (date, market, ratio) => ({
  asset: 'btc', time: `2024-01-0${date}T00:00:00.000000000Z`,
  CapMrktCurUSD: String(market), CapMVRVCur: ratio === null ? null : String(ratio),
});

test('MVRV uses population variance through each date, even if a past ratio is missing', () => {
  const rows = [row(3, 400, 0.5), row(1, 100, null), row(2, 200, 2)];
  const scores = calculateMvrv(rows);
  assert.equal(scores.length, 2);
  assert.equal(scores[0].day, january1 + day);
  assert.equal(scores[0].value, 2);
  assert.deepEqual(scores.map(({ ratio }) => ratio), [2, 0.5]);
  const values = [100, 200, 400];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
  assert.ok(Math.abs(scores[1].value - (-400 / deviation)) < 1e-12);
  assert.deepEqual(calculateMvrv([...rows, row(4, 10_000, 2)]).slice(0, 2), scores);
});

test('the chart and Replay only see observations whose UTC days have ended', () => {
  const early = { day: january1, value: 2.2 };
  const later = { day: january1 + day, value: 4.1 };
  const points = [early, later];
  assert.equal(dailyPointAtCandle(points, january1, 3_600, false, january1 + 2 * day), undefined);
  assert.equal(dailyPointAtCandle(points, january1, day, false, january1 + day - 60), undefined);
  assert.equal(dailyPointAtCandle(points, january1, day, false, january1 + 2 * day), early);
  assert.equal(dailyPointAtCandle(points, january1 + day, day, false, january1 + 2 * day), later);
  const yearEnd = { day: Date.UTC(2024, 11, 31) / 1_000, value: 1.3 };
  assert.equal(dailyPointAtCandle([yearEnd], january1, 365 * day, true, Date.UTC(2025, 0, 1) / 1_000), yearEnd);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBtcCosts } from '../src/btc-costs.ts';

const utc = (date) => Date.parse(date + 'T00:00:00Z') / 1_000;

test('Bitview prices are aligned by index and exclude the unfinished UTC day', () => {
  const result = parseBtcCosts([
    { start: 12, data: ['2024-01-01', '2024-01-02', '2024-01-03'] },
    { start: 12, data: [40, 41, 42] },
    { start: 13, data: [50, 51] },
    { start: 12, data: [30, null, 31] },
  ], Date.parse('2024-01-03T15:00:00Z'));
  assert.deepEqual(result, {
    mean: [{ day: utc('2024-01-01'), value: 40 }, { day: utc('2024-01-02'), value: 41 }],
    sth: [{ day: utc('2024-01-02'), value: 50 }],
    lth: [{ day: utc('2024-01-01'), value: 30 }],
  });
});

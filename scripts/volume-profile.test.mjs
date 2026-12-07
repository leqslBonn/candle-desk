import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVolumeProfile, defaultVolumeProfile } from '../src/volume-profile.ts';

test('price rows conserve up and down volume, including a flat candle at the highest boundary', () => {
  const bars = [
    { low: 10, high: 14, open: 10, close: 14, volume: 80 },
    { low: 12, high: 14, open: 14, close: 12, volume: 40 },
    { low: 14, high: 14, open: 14, close: 14, volume: 10 },
  ];
  const result = buildVolumeProfile(bars, 1, defaultVolumeProfile);
  assert.deepEqual(result.rows.map(({ up, down }) => [up, down]), [[20, 0], [20, 0], [20, 20], [20, 30]]);
  assert.equal(result.peak, 3);
  assert.equal(result.valueLow, 2);
  assert.equal(result.valueHigh, 3);
});

test('a changed chart window recalculates the range and single-price profiles keep their volume', () => {
  const south = { low: 20, high: 20, open: 20, close: 20, volume: 1 };
  const north = { low: 75, high: 75, open: 75, close: 75, volume: 20 };
  const whole = buildVolumeProfile([south, north], 0.01, defaultVolumeProfile);
  const cropped = buildVolumeProfile([south], 0.01, defaultVolumeProfile);
  assert.equal(whole.peakVolume, 20);
  assert.equal(cropped.rows.length, 1);
  assert.equal(cropped.rows[0].down, 1);
  assert.equal((cropped.rows[0].low + cropped.rows[0].high) / 2, 20);
  assert.equal(buildVolumeProfile([{ ...south, volume: 0 }], 0.01, defaultVolumeProfile), undefined);
});

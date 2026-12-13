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

function series(count) {
  return Array.from({ length: count }, (_, index) => {
    const close = 100 + 10 * Math.sin(index / 5) + index / 3;
    return { time: day + index * 3_600, open: close - 1, high: close + 2, low: close - 2, close, volume: 1 };
  });
}

test('CDC settings saved before smoothing existed give the same rows as smoothing 1', () => {
  const candles = series(80);
  const old = rowsFor(candles);
  const smoothed = rowsFor(candles, { ...settings, smoothing: 1 });
  assert.deepEqual(smoothed.map((row) => [row.cdcFast, row.cdcSlow, row.zone]), old.map((row) => [row.cdcFast, row.cdcSlow, row.zone]));
});

test('CDC smoothing feeds an EMA of the source into both EMAs and the zone test', () => {
  const rows = rowsFor(series(80), { ...settings, smoothing: 3 });
  assert.equal(rows[1].xPrice, undefined);
  assert.ok(rows[2].xPrice !== undefined);
  // The fast EMA seeds once 12 smoothed prices exist: bars 2..13.
  assert.equal(rows[12].cdcFast, undefined);
  assert.ok(rows[13].cdcFast !== undefined);
});

test('CDC fixed timeframe uses the supplied higher-timeframe EMAs as they are when smoothing is 1', () => {
  const rows = [];
  series(3).forEach((candle, index) => rows.push(studyRow(candle, rows, index, { ...settings, timeframe: '1d' }, { fast: 105, slow: 100 })));
  assert.equal(rows[2].cdcFast, 105);
  assert.equal(rows[2].cdcSlow, 100);
});

test('saved CDC settings without smoothing or timeframe still validate', async () => {
  const { validCdcSettings } = await import('../src/state-schema.ts');
  assert.equal(validCdcSettings({ fast: 12, slow: 26, source: 'close' }), true);
  assert.equal(validCdcSettings({ fast: 12, slow: 26, source: 'close', smoothing: 3, timeframe: '1d' }), true);
  assert.equal(validCdcSettings({ fast: 12, slow: 26, source: 'close', smoothing: 0 }), false);
  assert.equal(validCdcSettings({ fast: 12, slow: 26, source: 'close', timeframe: '2d' }), false);
});

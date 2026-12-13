import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register('./ts-resolve-hook.mjs', import.meta.url);
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.document ??= { documentElement: { lang: 'th', dataset: {} } };
const { crossedRange, expectedDirection } = await import('../src/price-alerts.ts');

test('a wick between two price samples triggers the alert', () => {
  const up = { direction: 'up', price: 100 };
  const down = { direction: 'down', price: 90 };
  assert.equal(crossedRange(95, 94, 101, up), true, 'high touched 100 although the latest price is back below it');
  assert.equal(crossedRange(95, 94, 99.9, up), false);
  assert.equal(crossedRange(100, 94, 105, up), false, 'already at the level before this sample');
  assert.equal(crossedRange(95, 89.5, 96, down), true, 'low touched 90');
  assert.equal(crossedRange(95, 90.1, 96, down), false);
});

test('the expected side follows the current price', () => {
  assert.equal(expectedDirection(100, 110), 'up');
  assert.equal(expectedDirection(100, 90), 'down');
  assert.equal(expectedDirection(100, 100), undefined);
});

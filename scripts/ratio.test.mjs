import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  combineRatio, olderStatus, parseRatioQuery, ratioCandle, ratioDigits, ratioLegs, ratioMarket, worstStatus,
} from '../src/ratio.ts';

const bar = (time, open, high, low, close, closed = true) => ({ time, open, high, low, close, volume: 10, closed });

test('search accepts short and full ratio forms and leaves ordinary USDT pairs alone', () => {
  assert.deepEqual(parseRatioQuery('eth/btc'), ['ETHUSDT', 'BTCUSDT']);
  assert.deepEqual(parseRatioQuery(' ETHUSDT / BTCUSDT '), ['ETHUSDT', 'BTCUSDT']);
  assert.deepEqual(parseRatioQuery('1000sats/btc'), ['1000SATSUSDT', 'BTCUSDT']);
  for (const query of ['ETH/USDT', 'USDT/ETH', 'ETH/', '/BTC', 'ETH/ETH', 'ETH', 'A/B/C', 'ETH:BTC']) {
    assert.equal(parseRatioQuery(query), undefined, query);
  }
});

test('saved ratio keys stay short enough for every state key', () => {
  assert.deepEqual(ratioLegs('ETHUSDT/BTCUSDT'), ['ETHUSDT', 'BTCUSDT']);
  assert.equal(ratioLegs('ETHUSDT'), undefined);
  assert.equal(ratioLegs(`${'A'.repeat(16)}USDT/BTCUSDT`), undefined);
  const longest = `${'A'.repeat(15)}USDT/${'B'.repeat(15)}USDT`;
  assert.ok(ratioLegs(longest));
  assert.ok(`drawing-style:${longest}:15m:00000000-0000-0000-0000-000000000000`.length <= 112);
});

test('ratio bars divide open and close exactly and keep high and low around them', () => {
  const candle = ratioCandle(bar(60, 3000, 3100, 2950, 3050), bar(60, 100000, 101000, 99000, 100500));
  assert.equal(candle.open, 0.03);
  assert.equal(candle.close, 3050 / 100500);
  assert.equal(candle.high, Math.max(candle.open, candle.close, 3100 / 101000));
  assert.equal(candle.low, Math.min(candle.open, candle.close, 2950 / 99000));
  assert.ok(candle.high >= Math.max(candle.open, candle.close) && candle.low <= Math.min(candle.open, candle.close));
  assert.equal(candle.volume, 0);
  assert.equal(ratioCandle(bar(60, 1, 2, 1, 2, true), bar(60, 1, 2, 1, 2, false)).closed, false);
  assert.equal(ratioCandle(bar(60, 1, 1, 1, 1), bar(120, 1, 1, 1, 1)), undefined);
});

test('legs are joined only where both have a bar', () => {
  const first = new Map([[60, bar(60, 2, 2, 2, 2)], [120, bar(120, 4, 4, 4, 4)], [180, bar(180, 6, 6, 6, 6)]]);
  const second = new Map([[120, bar(120, 2, 2, 2, 2)], [180, bar(180, 3, 3, 3, 3)], [240, bar(240, 1, 1, 1, 1)]]);
  assert.deepEqual(combineRatio(first, second).map(({ time, close }) => [time, close]), [[120, 2], [180, 2]]);
});

test('price precision keeps about five significant figures', () => {
  assert.equal(ratioDigits(0.0345), 6);
  assert.equal(ratioDigits(30.12), 3);
  assert.equal(ratioDigits(1500), 2);
  assert.equal(ratioDigits(1.2e-10), 14);
  assert.equal(ratioDigits(0), 8);
  const market = ratioMarket({ symbol: 'ETHUSDT', base: 'ETH', name: 'Ethereum', tick: 0.01, digits: 2 },
    { symbol: 'BTCUSDT', base: 'BTC', name: 'Bitcoin', tick: 0.01, digits: 2 }, 0.0345);
  assert.equal(market.symbol, 'ETHUSDT/BTCUSDT');
  assert.equal(market.quote, 'BTC');
  assert.equal(market.digits, 6);
  assert.equal(market.tick, 1e-6);
});

test('feed state reports the weaker leg and ends with the later-starting leg', () => {
  assert.equal(worstStatus('live', 'polling'), 'polling');
  assert.equal(worstStatus('error', 'live'), 'error');
  assert.equal(worstStatus('live', 'live'), 'live');
  assert.equal(olderStatus([{ first: 100, older: 'end' }, { first: 50, older: 'idle' }]), 'end');
  assert.equal(olderStatus([{ first: 50, older: 'end' }, { first: 100, older: 'idle' }]), 'idle');
  assert.equal(olderStatus([{ first: 50, older: 'loading' }, { first: 100, older: 'end' }]), 'loading');
  assert.equal(olderStatus([{ older: 'end' }, { first: 100, older: 'idle' }]), 'idle');
});

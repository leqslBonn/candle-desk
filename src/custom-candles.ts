import type { UTCTimestamp } from 'lightweight-charts';
import type { Candle } from './binance';
import { bucketOpen, candleClose, type Interval } from './timeframes';

/**
 * Merges Binance candles into a custom interval's buckets. A page can start mid-bucket, so its first bucket is
 * dropped unless the page reaches the start of the listing. A bucket is closed once its last source candle is.
 */
export function mergeIntoBuckets(source: readonly Candle[], interval: Interval, base: Interval, listingStart: boolean) {
  const buckets: Candle[] = [];
  for (const candle of source) {
    const time = bucketOpen(candle.time, interval) as UTCTimestamp;
    const current = buckets.at(-1);
    const complete = candleClose(candle.time, base) >= candleClose(time, interval);
    if (current?.time === time) {
      current.high = Math.max(current.high, candle.high);
      current.low = Math.min(current.low, candle.low);
      current.close = candle.close;
      current.volume += candle.volume;
      current.closed = complete && candle.closed === true;
    } else {
      buckets.push({ ...candle, time, closed: complete && candle.closed === true });
    }
  }
  if (!listingStart && buckets.length && source[0].time !== buckets[0].time) buckets.shift();
  return buckets;
}

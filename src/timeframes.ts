import { uiText } from './language';
const baseIntervals = {
  '1m': { seconds: 60, label: uiText('1 นาที', "1 minute") },
  '3m': { seconds: 180, label: uiText('3 นาที', "3 minutes") },
  '5m': { seconds: 300, label: uiText('5 นาที', "5 minutes") },
  '15m': { seconds: 900, label: uiText('15 นาที', "15 minutes") },
  '30m': { seconds: 1_800, label: uiText('30 นาที', "30 minutes") },
  '1h': { seconds: 3_600, label: uiText('1 ชม.', "1 hour") },
  '2h': { seconds: 7_200, label: uiText('2 ชม.', "2 hours") },
  '4h': { seconds: 14_400, label: uiText('4 ชม.', "4 hours") },
  '6h': { seconds: 21_600, label: uiText('6 ชม.', "6 hours") },
  '8h': { seconds: 28_800, label: uiText('8 ชม.', "8 hours") },
  '12h': { seconds: 43_200, label: uiText('12 ชม.', "12 hours") },
  '1d': { seconds: 86_400, label: uiText('1 วัน', "1 day") },
  '3d': { seconds: 259_200, label: uiText('3 วัน', "3 days") },
  '1w': { seconds: 604_800, label: uiText('1 สัปดาห์', "1 week") },
  // Months and years vary in length: `seconds` is only an average, use candleClose() for boundaries.
  '1M': { seconds: 2_592_000, label: uiText('1 เดือน', "1 month") },
  '1y': { seconds: 31_536_000, label: uiText('1 ปี', "1 year") },
};
/** The intervals Binance serves directly. */
export type BaseInterval = keyof typeof baseIntervals;
/** A custom interval such as 45m, 2d or 2w, built by merging Binance candles. */
export type CustomInterval = `${number}${'m' | 'h' | 'd' | 'w'}`;
export type Interval = BaseInterval | CustomInterval;
interface IntervalInfo { seconds: number; label: string }
// Custom intervals are added here the first time isInterval() accepts them.
export const intervals: Record<Interval, IntervalInfo> = { ...baseIntervals };

const unitSeconds = { m: 60, h: 3_600, d: 86_400, w: 604_800 } as const;
const unitLabels = {
  m: (n: number) => uiText(`${n} นาที`, `${n} minutes`),
  h: (n: number) => uiText(`${n} ชม.`, `${n} hours`),
  d: (n: number) => uiText(`${n} วัน`, `${n} days`),
  w: (n: number) => uiText(`${n} สัปดาห์`, `${n} weeks`),
};
// Binance intervals a custom one may be merged from, largest first. 3d is skipped: its buckets follow Binance's own anchor.
const sources: BaseInterval[] = ['1w', '1d', '12h', '8h', '6h', '4h', '2h', '1h', '30m', '15m', '5m', '3m', '1m'];

/**
 * Parses a custom interval. Intraday sizes must divide a day so buckets restart at 00:00 UTC as on TradingView;
 * days go up to 30 and weeks up to 12. Sizes Binance already serves are not custom.
 */
function customInfo(value: string) {
  const match = /^([1-9]\d{0,3})([mhdw])$/.exec(value);
  if (!match) return;
  const count = Number(match[1]);
  const unit = match[2] as keyof typeof unitSeconds;
  const seconds = count * unitSeconds[unit];
  const limit = { m: 1_440, h: 24, d: 30, w: 12 }[unit];
  if (count > limit || (seconds < 86_400 && 86_400 % seconds !== 0)) return;
  if (Object.values(baseIntervals).some((info) => info.seconds === seconds)) return;
  const base = sources.find((source) => seconds % baseIntervals[source].seconds === 0);
  return base && { seconds, label: unitLabels[unit](count), base };
}

/** The Binance interval a custom interval is merged from, or the interval itself when Binance serves it. */
export function sourceInterval(interval: Interval): BaseInterval {
  return Object.hasOwn(baseIntervals, interval) ? interval as BaseInterval : customInfo(interval)!.base;
}
export function isCustomInterval(interval: Interval) {
  return !Object.hasOwn(baseIntervals, interval);
}

/** Where the custom-interval bucket holding `time` opens: weeks from Monday, everything else from 00:00 UTC. */
export function bucketOpen(time: number, interval: Interval) {
  const size = intervals[interval].seconds;
  const anchor = size % 604_800 === 0 ? 345_600 : 0;
  return anchor + Math.floor((time - anchor) / size) * size;
}
export const quickIntervals: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1y'];
export function isInterval(value: unknown): value is Interval {
  if (typeof value !== 'string') return false;
  if (Object.hasOwn(intervals, value)) return true;
  const info = customInfo(value);
  if (info) intervals[value as CustomInterval] = { seconds: info.seconds, label: info.label };
  return Boolean(info);
}

/** Calendar intervals (1M, 1y) open on the first of a UTC month or year rather than at a fixed step. */
export function calendarInterval(interval: Interval) {
  return interval === '1y' ? 'year' : interval === '1M' ? 'month' : undefined;
}

/** When the candle that opened at `open` closes, which is also when the next candle opens. */
export function candleClose(open: number, interval: Interval) {
  const unit = calendarInterval(interval);
  if (!unit) return open + intervals[interval].seconds;
  const date = new Date(open * 1_000);
  return unit === 'year' ? Date.UTC(date.getUTCFullYear() + 1, 0, 1) / 1_000
    : Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / 1_000;
}

/** How many candles separate two open times; fractional for fixed-step intervals between bars. */
export function barsBetween(from: number, to: number, interval: Interval) {
  const unit = calendarInterval(interval);
  if (!unit) return (to - from) / intervals[interval].seconds;
  const start = new Date(from * 1_000);
  const end = new Date(to * 1_000);
  const years = end.getUTCFullYear() - start.getUTCFullYear();
  return unit === 'year' ? years : years * 12 + end.getUTCMonth() - start.getUTCMonth();
}

/** The open time `count` candles after (or before, when negative) `open`. */
export function addBars(open: number, count: number, interval: Interval) {
  const unit = calendarInterval(interval);
  if (!unit) return open + count * intervals[interval].seconds;
  const date = new Date(open * 1_000);
  return unit === 'year' ? Date.UTC(date.getUTCFullYear() + count, 0, 1) / 1_000
    : Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1) / 1_000;
}

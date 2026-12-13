import { uiText } from './language';
export const intervals = {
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
export type Interval = keyof typeof intervals;
export const quickIntervals: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1y'];
export function isInterval(value: unknown): value is Interval {
  return typeof value === 'string' && Object.hasOwn(intervals, value);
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

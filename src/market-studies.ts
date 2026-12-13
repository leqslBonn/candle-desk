import { uiText } from './language';
import type { Candle } from './binance';

export const zones = {
  green: { name: uiText('เขียว', "Green"), color: '#38d887' },
  yellow: { name: uiText('เหลือง', "Yellow"), color: '#f5d45f' },
  orange: { name: uiText('ส้ม', "Orange"), color: '#f19a50' },
  red: { name: uiText('แดง', "Red"), color: '#f36a75' },
  aqua: { name: uiText('ฟ้าอ่อน', "Aqua"), color: '#5bdce8' },
  blue: { name: uiText('น้ำเงิน', "Blue"), color: '#658fff' },
} as const;
type Zone = keyof typeof zones;
type CdcSignal = 'buy' | 'sell';
export interface CdcSettings { fast: number; slow: number; source: 'close' | 'hl2' | 'ohlc4' }

export interface StudyRow {
  time: Candle['time'];
  sum: number;
  squares: number;
  day: number;
  dayReady: boolean;
  dayVolume: number;
  dayValue: number;
  daySquares: number;
  sma20?: number;
  sma50?: number;
  sma200?: number;
  upper?: number;
  lower?: number;
  vwap?: number;
  // TradingView VWAP band #1: one volume-weighted standard deviation either side.
  vwapUpper?: number;
  vwapLower?: number;
  baseSum: number;
  macdSum: number;
  ema12?: number;
  ema26?: number;
  macd?: number;
  signal?: number;
  histogram?: number;
  cdcFast?: number;
  cdcSlow?: number;
  zone?: Zone;
  cdcBias?: CdcSignal;
  cdcSignal?: CdcSignal;
}

/**
 * TradingView's ta.ema: nothing until `period` values exist, then the simple average of
 * those values, then the usual exponential step. `count` is how many values exist so far and
 * `windowSum` is the sum of the latest `period` of them.
 */
function nextEma(value: number, period: number, count: number, windowSum: () => number, previous?: number) {
  if (previous !== undefined) return previous + (value - previous) * 2 / (period + 1);
  return count === period ? windowSum() / period : undefined;
}

const macdStart = 25;

// Public CDC ActionZone V3 method by piriya33: compare price with both EMAs.
export function cdcZone(value: number, fast: number, slow: number): Zone | undefined {
  if (fast > slow) {
    if (value > fast) return 'green';
    if (value < slow) return 'orange';
    if (value > slow && value < fast) return 'yellow';
  }
  if (fast < slow) {
    if (value < fast) return 'red';
    if (value > slow) return 'blue';
    if (value > fast && value < slow) return 'aqua';
  }
}

export function studyRow(candle: Candle, rows: StudyRow[], index: number, settings: CdcSettings): StudyRow {
  const previous = rows[index - 1];
  const { close, open, high, low, time, volume } = candle;
  const sum = (previous?.sum ?? 0) + close;
  const squares = (previous?.squares ?? 0) + close * close;
  const mean = (period: number) => index + 1 >= period
    ? (sum - (rows[index - period]?.sum ?? 0)) / period : undefined;
  const sma20 = mean(20);
  const dev = sma20 === undefined ? undefined
    : 2 * Math.sqrt(Math.max(0, (squares - (rows[index - 20]?.squares ?? 0)) / 20 - sma20 * sma20));
  const day = Math.floor(time / 86_400);
  const dayReady = previous?.day === day ? previous.dayReady : time % 86_400 === 0;
  const dayVolume = (previous?.day === day ? previous.dayVolume : 0) + volume;
  const typical = (high + low + close) / 3;
  const dayValue = (previous?.day === day ? previous.dayValue : 0) + typical * volume;
  const daySquares = (previous?.day === day ? previous.daySquares : 0) + typical * typical * volume;
  const vwap = dayReady && dayVolume ? dayValue / dayVolume : undefined;
  const vwapDev = vwap === undefined ? undefined : Math.sqrt(Math.max(0, daySquares / dayVolume - vwap * vwap));
  const count = index + 1;
  const closeWindow = (period: number) => () => sum - (rows[index - period]?.sum ?? 0);
  const ema12 = nextEma(close, 12, count, closeWindow(12), previous?.ema12);
  const ema26 = nextEma(close, 26, count, closeWindow(26), previous?.ema26);
  const macd = ema12 === undefined || ema26 === undefined ? undefined : ema12 - ema26;
  const macdSum = (previous?.macdSum ?? 0) + (macd ?? 0);
  const signal = macd === undefined ? undefined
    : nextEma(macd, 9, index - macdStart + 1, () => macdSum - (rows[index - 9]?.macdSum ?? 0), previous?.signal);
  const base = settings.source === 'ohlc4' ? (open + high + low + close) / 4
    : settings.source === 'hl2' ? (high + low) / 2 : close;
  const baseSum = (previous?.baseSum ?? 0) + base;
  const baseWindow = (period: number) => () => baseSum - (rows[index - period]?.baseSum ?? 0);
  const cdcFast = nextEma(base, settings.fast, count, baseWindow(settings.fast), previous?.cdcFast);
  const cdcSlow = nextEma(base, settings.slow, count, baseWindow(settings.slow), previous?.cdcSlow);
  const zone = cdcFast === undefined || cdcSlow === undefined ? undefined : cdcZone(base, cdcFast, cdcSlow);
  // Transitional zones retain the previous directional signal.
  const cdcBias = zone === 'green' ? 'buy' : zone === 'red' ? 'sell' : previous?.cdcBias;
  return {
    time, sum, squares, day, dayReady, dayVolume, dayValue, daySquares, sma20, sma50: mean(50), sma200: mean(200),
    upper: dev === undefined || sma20 === undefined ? undefined : sma20 + dev,
    lower: dev === undefined || sma20 === undefined ? undefined : sma20 - dev,
    vwap,
    vwapUpper: vwap === undefined || vwapDev === undefined ? undefined : vwap + vwapDev,
    vwapLower: vwap === undefined || vwapDev === undefined ? undefined : vwap - vwapDev,
    baseSum, macdSum, ema12, ema26, macd, signal,
    histogram: macd === undefined || signal === undefined ? undefined : macd - signal, cdcFast, cdcSlow,
    // The first zone is a starting state, not a crossover: CDC signals need an earlier opposite bias.
    zone, cdcBias, cdcSignal: previous?.cdcBias && cdcBias !== previous.cdcBias ? cdcBias : undefined,
  };
}

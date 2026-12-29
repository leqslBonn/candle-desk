import { isInterval, type Interval } from './timeframes';
import { forexMarket } from './fx-markets';
import type { CdcSettings } from './market-studies';

/** Timeframes offered for CDC ActionZone's fixed timeframe mode. */
export const cdcTimeframes = ['1h', '4h', '1d', '1w'] as const;
export type CdcTimeframe = typeof cdcTimeframes[number];
import { validVolumeProfile, type VolumeProfileSettings } from './volume-profile';
import { btcCostKeys, type BtcCostKey } from './btc-costs';
import { treasuryCostKeys, type TreasuryCostKey } from './treasury-cost-keys';
import { ratioLegs } from './ratio';
import { capMarket } from './market-cap';
import { thaiMarket } from './thai-markets';

export const drawingKinds = ['trend', 'horizontal', 'vertical', 'ray', 'rectangle', 'fibonacci', 'channel', 'extension', 'measure'] as const;
export type DrawingKind = typeof drawingKinds[number];
export function drawingNamespace(kind: DrawingKind) {
  return kind === 'channel' || kind === 'extension' || kind === 'measure' ? 'drawing-v2' : 'drawing';
}
export interface Anchor { time: number; price: number }
export interface Drawing { id: string; kind: DrawingKind; anchors: Anchor[] }
export interface DrawingStyle {
  drawingId: string;
  name?: string;
  color?: string;
  width?: number;
  pattern?: 'solid' | 'dash' | 'dot';
  locked?: boolean;
  hidden?: boolean;
  shared?: boolean;
  levels?: number[];
}
export interface PriceAlert {
  id: string;
  symbol: string;
  direction: 'up' | 'down';
  price: number;
  firedAt?: number;
  background?: boolean;
  createdAt?: number;
  source?: 'live' | 'history';
}
export interface WatchlistOrder { bigcap: string[]; fast: string[] }
export const advancedStudyKeys = ['sma', 'bands', 'vwap', 'macd', 'cdc'] as const;
export type AdvancedStudyKey = typeof advancedStudyKeys[number];
export interface StudySetup {
  ema: boolean;
  rsi: boolean;
  mvrv?: boolean;
  btcCosts?: BtcCostKey[];
  treasuryCosts?: TreasuryCostKey[];
  volumeProfile?: VolumeProfileSettings;
  enabled: AdvancedStudyKey[];
  settings: CdcSettings;
  markers: boolean;
}
export interface StudyPreset extends StudySetup { presetId: string; name: string }
export interface ActiveStudies {
  studies: StudySetup;
  volume: boolean;
  volumeProfileSettings?: VolumeProfileSettings;
  script?: { source: string; active: boolean };
}
export const activeStudiesKey = 'studies:active';
export interface ChartPreferences {
  style: 'candles' | 'heikin' | 'bars' | 'line' | 'area';
  scale: 'normal' | 'log' | 'percent';
  grid: boolean;
  inverted: boolean;
}
export interface LayoutChart { symbol: string; interval: Interval }
export interface SavedLayout extends LayoutChart {
  layoutId: string;
  name: string;
  chart: ChartPreferences;
  studies: StudySetup;
  volume: boolean;
  second?: LayoutChart;
}
export type StateValue = Drawing | DrawingStyle | PriceAlert | WatchlistOrder | StudyPreset | ActiveStudies | SavedLayout | true;
export interface Operation { id: string; key: string; value: StateValue | null }
export interface StateSnapshot { owner: string; items: Record<string, StateValue> }

export function anchorCount(kind: DrawingKind) {
  if (kind === 'channel' || kind === 'extension') return 3;
  return kind === 'horizontal' || kind === 'vertical' ? 1 : 2;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const symbol = /^[\p{L}\p{N}]{1,30}USDT$/u;
/** A Binance Futures stock or commodity contract, such as `NVDAUSDT.P`. */
const futuresSymbol = /^[\p{L}\p{N}]{1,30}USDT\.P$/u;
/** Favorites, drawings and the main layout chart may also use a ratio key such as `ETHUSDT/BTCUSDT`. */
const chartSymbol = (pair: string) => symbol.test(pair) || futuresSymbol.test(pair)
  || ratioLegs(pair) !== undefined || capMarket(pair)?.symbol === pair;

export function isDrawing(value: StateValue): value is Drawing {
  return typeof value === 'object' && value !== null && 'anchors' in value;
}

export function isPriceAlert(value: StateValue): value is PriceAlert {
  return typeof value === 'object' && value !== null && 'direction' in value;
}

export function isDrawingStyle(value: StateValue): value is DrawingStyle {
  return typeof value === 'object' && value !== null && 'drawingId' in value;
}

export function validFibLevels(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 16
    && value.every((ratio) => Number.isFinite(ratio) && ratio >= -10 && ratio <= 10)
    && new Set(value).size === value.length;
}

export function isWatchlistOrder(value: StateValue): value is WatchlistOrder {
  return typeof value === 'object' && value !== null && 'bigcap' in value && 'fast' in value;
}

export function isStudyPreset(value: StateValue): value is StudyPreset {
  return typeof value === 'object' && value !== null && 'presetId' in value;
}

export function isSavedLayout(value: StateValue): value is SavedLayout {
  return typeof value === 'object' && value !== null && 'layoutId' in value;
}

export function validCdcSettings(value: unknown): value is CdcSettings {
  if (!value || typeof value !== 'object') return false;
  const { fast, slow, source, smoothing, timeframe } = value as CdcSettings;
  // smoothing and timeframe arrived later; settings saved before them stay valid.
  return Number.isInteger(fast) && fast >= 1 && fast <= 100 && Number.isInteger(slow)
    && slow > fast && slow <= 300 && ['close', 'hl2', 'ohlc4'].includes(source)
    && (smoothing === undefined || (Number.isInteger(smoothing) && smoothing >= 1 && smoothing <= 100))
    && (timeframe === undefined || (cdcTimeframes as readonly string[]).includes(timeframe));
}

function validStudySetup(value: unknown): value is StudySetup {
  if (!value || typeof value !== 'object') return false;
  const { ema, rsi, mvrv, volumeProfile, btcCosts, treasuryCosts, enabled, settings, markers } = value as StudySetup;
  return typeof ema === 'boolean' && typeof rsi === 'boolean' && typeof markers === 'boolean'
    && (mvrv === undefined || typeof mvrv === 'boolean')
    && (btcCosts === undefined || (Array.isArray(btcCosts) && btcCosts.length <= btcCostKeys.length
      && new Set(btcCosts).size === btcCosts.length && btcCosts.every((metric) => btcCostKeys.includes(metric))))
    && (treasuryCosts === undefined || (Array.isArray(treasuryCosts) && treasuryCosts.length <= treasuryCostKeys.length
      && new Set(treasuryCosts).size === treasuryCosts.length && treasuryCosts.every((metric) => treasuryCostKeys.includes(metric))))
    && (volumeProfile === undefined || validVolumeProfile(volumeProfile))
    && Array.isArray(enabled) && enabled.length <= advancedStudyKeys.length && new Set(enabled).size === enabled.length
    && enabled.every((study) => advancedStudyKeys.includes(study)) && validCdcSettings(settings);
}

export function validActiveStudies(value: unknown): value is ActiveStudies {
  if (!value || typeof value !== 'object') return false;
  const { studies, volume, volumeProfileSettings, script } = value as ActiveStudies;
  return validStudySetup(studies) && typeof volume === 'boolean'
    && (volumeProfileSettings === undefined || validVolumeProfile(volumeProfileSettings))
    && (script === undefined || (script !== null && typeof script.source === 'string'
      && script.source.length <= 8_000 && typeof script.active === 'boolean'));
}

export function validChartPreferences(value: unknown): value is ChartPreferences {
  if (!value || typeof value !== 'object') return false;
  const { style, scale, grid, inverted } = value as ChartPreferences;
  return ['candles', 'heikin', 'bars', 'line', 'area'].includes(style) && ['normal', 'log', 'percent'].includes(scale)
    && typeof grid === 'boolean' && typeof inverted === 'boolean';
}

function validLayoutChart(value: unknown, primary: boolean): value is LayoutChart {
  if (!value || typeof value !== 'object') return false;
  const { symbol: pair, interval } = value as LayoutChart;
  if (typeof pair !== 'string' || !isInterval(interval)) return false;
  return symbol.test(pair) || futuresSymbol.test(pair) || (primary && (ratioLegs(pair) !== undefined || capMarket(pair)?.symbol === pair || Boolean(thaiMarket(pair))
    || ((interval === '1d' || interval === '1y') && Boolean(forexMarket(pair)))));
}

export function validOperation(op: unknown): op is Operation {
  if (!op || typeof op !== 'object') return false;
  const { id, key, value } = op as Partial<Operation>;
  if (typeof id !== 'string' || !uuid.test(id) || typeof key !== 'string' || key.length > 112) return false;
  if (key === activeStudiesKey) return validActiveStudies(value);
  if (key === 'watchlist:config') {
    if (value === null) return true;
    if (!value || !isWatchlistOrder(value) || !Array.isArray(value.bigcap) || !Array.isArray(value.fast)) return false;
    const pairs = [...value.bigcap, ...value.fast];
    return pairs.length <= 200 && new Set(pairs).size === pairs.length
      && pairs.every((pair) => typeof pair === 'string' && symbol.test(pair));
  }
  const [type, pair, period, drawingId, extra] = key.split(':');
  if (type === 'layout') {
    if (!pair || !uuid.test(pair) || period !== undefined) return false;
    if (value === null) return true;
    return Boolean(value && isSavedLayout(value) && value.layoutId === pair
      && typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 64
      && validLayoutChart(value, true) && (value.second === undefined || validLayoutChart(value.second, false))
      && validChartPreferences(value.chart) && validStudySetup(value.studies) && typeof value.volume === 'boolean');
  }
  if (type === 'study-preset') {
    if (!pair || !uuid.test(pair) || period !== undefined) return false;
    if (value === null) return true;
    return Boolean(value && isStudyPreset(value) && value.presetId === pair
      && typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 64
      && validStudySetup(value));
  }
  if (!pair || (!chartSymbol(pair) && !forexMarket(pair) && !thaiMarket(pair))) return false;
  if (type === 'favorite') return !period && key === `favorite:${pair}` && (value === true || value === null);
  if (type === 'alert') {
    if (!symbol.test(pair)) return false;
    if (!period || !uuid.test(period) || drawingId !== undefined) return false;
    if (value === null) return true;
    return Boolean(value && isPriceAlert(value) && value.id === period && value.symbol === pair
      && (value.direction === 'up' || value.direction === 'down')
      && Number.isFinite(value.price) && value.price > 0 && value.price <= 1e12
      && (value.background === undefined || (typeof value.background === 'boolean'
        && (!value.background || typeof value.createdAt === 'number')))
      && (value.createdAt === undefined || (Number.isSafeInteger(value.createdAt)
        && value.createdAt > 0 && value.createdAt < 32_503_680_000_000))
      && (value.source === undefined || (value.firedAt !== undefined && (value.source === 'live' || value.source === 'history')))
      && (value.firedAt === undefined || (Number.isSafeInteger(value.firedAt)
        && value.firedAt > 0 && value.firedAt < 32_503_680_000_000)));
  }
  if (type === 'drawing-style') {
    if (!isInterval(period) || !drawingId || !uuid.test(drawingId) || extra !== undefined) return false;
    if (value === null) return true;
    if (!value || !isDrawingStyle(value) || value.drawingId !== drawingId) return false;
    const { name, color, width, pattern, locked, hidden, levels, shared } = value;
    return (name === undefined || (typeof name === 'string' && name.length <= 64))
      && (color === undefined || (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)))
      && (width === undefined || (Number.isInteger(width) && width >= 1 && width <= 4))
      && (pattern === undefined || pattern === 'solid' || pattern === 'dash' || pattern === 'dot')
      && (locked === undefined || typeof locked === 'boolean')
      && (hidden === undefined || typeof hidden === 'boolean')
      && (shared === undefined || typeof shared === 'boolean')
      && (levels === undefined || validFibLevels(levels));
  }
  if ((type !== 'drawing' && type !== 'drawing-v2') || !isInterval(period) || !drawingId || !uuid.test(drawingId)
      || extra !== undefined) return false;
  if (value === null) return true;
  if (!value || !isDrawing(value) || value.id !== drawingId || !drawingKinds.includes(value.kind)
      || drawingNamespace(value.kind) !== type
      || !Array.isArray(value.anchors) || value.anchors.length !== anchorCount(value.kind)) return false;
  return value.anchors.every((anchor) => anchor && Number.isSafeInteger(anchor.time)
    && anchor.time > 0 && anchor.time < 32_503_680_000
    && Number.isFinite(anchor.price) && anchor.price > 0 && anchor.price <= 1e12);
}

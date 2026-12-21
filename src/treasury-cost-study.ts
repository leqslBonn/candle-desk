import { uiText } from './language';
import { LineSeries, LineStyle, LineType, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import type { Candle } from './binance';
import { etfCostKeys, parseEtfCostFile } from './etf-costs';
import { dailyPointAtCandle, type DailyPoint } from './mvrv';
import { validStrategyRows } from './strategy-costs';
import { candleClose, intervals, type Interval } from './timeframes';
import { treasuryCostKeys, type TreasuryCostKey } from './treasury-cost-keys';

interface HeldPoint extends DailyPoint { held: number }
type Points = Partial<Record<TreasuryCostKey, HeldPoint[]>>;

const cacheKey = 'candle-desk.treasury-cost-data.v1';
const ttl = 2 * 60 * 60_000;
const retryAfter = 5 * 60_000;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const colors: Record<TreasuryCostKey, string> = {
  strategy: '#f7931a', etf: '#c77dff', ibit: '#2ea8d6', fbtc: '#2fbf71', gbtc: '#8d99ae',
};
const dashed = new Set<TreasuryCostKey>(['ibit', 'fbtc', 'gbtc']);
const toDay = (iso: string) => Date.parse(iso + 'T00:00:00Z') / 1_000;
const toPoints = (rows: readonly [string, number, number][]): HeldPoint[] =>
  rows.map(([day, value, held]) => ({ day: toDay(day), value, held }));

// A GitHub workflow commits fresh ETF flows each morning, so the repository copy is newer than the
// one bundled with the last deploy. Whichever has the later flow day wins.
const etfSources = ['https://raw.githubusercontent.com/leqslBonn/candle-desk/main/public/btc-etf-costs.json', '/btc-etf-costs.json'];

async function loadEtf() {
  const files = (await Promise.allSettled(etfSources.map(async (source) => parseEtfCostFile(await getJson(source)))))
    .flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  if (!files.length) throw new Error('No ETF cost file');
  return files.reduce((best, file) => (file.lastFlow > best.lastFlow ? file : best));
}

async function getJson(path: string) {
  const response = await fetch(path, { signal: AbortSignal.timeout(15_000), credentials: 'omit' });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

function parsePayload(payload: { strategy?: unknown; etf?: unknown }): Points {
  const points: Points = {};
  // An 8-K reports holdings as of the day before it is filed, so each figure is dated that day.
  if (validStrategyRows(payload.strategy)) {
    points.strategy = toPoints(payload.strategy).map((point) => ({ ...point, day: point.day - 86_400 }));
  }
  if (payload.etf) {
    const file = parseEtfCostFile(payload.etf);
    for (const key of etfCostKeys) points[key] = toPoints(file.series[key]);
  }
  return points;
}

export function bindTreasuryCosts(chart: IChartApi) {
  const legend = document.getElementById('treasury-cost-legend')!;
  const status = document.getElementById('treasury-cost-status')!;
  const retry = document.getElementById('treasury-cost-retry')!;
  const controls = treasuryCostKeys.map((key) => ({
    key,
    input: document.querySelector<HTMLInputElement>(`#study-treasury-${key}`)!,
    item: document.getElementById(`treasury-cost-${key}`)!,
    value: document.getElementById(`treasury-cost-${key}-value`)!,
    detail: document.getElementById(`treasury-cost-${key}-detail`)!,
    series: undefined as ISeriesApi<'Line'> | undefined,
    byTime: new Map<Time, HeldPoint>(),
  }));
  let selected = new Set<TreasuryCostKey>();
  let supported = false;
  let interval: Interval = '1d';
  let candles: readonly Candle[] = [];
  let cursor: Time | undefined;
  let points: Points = {};
  let payload: { strategy?: unknown; etf?: unknown } = {};
  let fetched = 0;
  let attempted = 0;
  let failed = false;
  let loading = false;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
    if (Number.isFinite(cached?.at) && cached.at <= Date.now() && cached.payload) {
      points = parsePayload(cached.payload);
      payload = cached.payload;
      fetched = cached.at;
    }
  } catch { /* Fetch the data when a study is selected. */ }

  function paintLegend() {
    legend.hidden = !supported || !selected.size;
    if (legend.hidden) return;
    const time = cursor ?? candles.at(-1)?.time;
    for (const control of controls) {
      control.item.hidden = !selected.has(control.key);
      if (control.item.hidden) continue;
      const point = time === undefined ? undefined : control.byTime.get(time);
      const price = point ? usd.format(point.value) : '—';
      const detail = point ? `${count.format(point.held)} BTC · ${date.format(point.day * 1_000)}` : '';
      if (control.value.textContent !== price) control.value.textContent = price;
      if (control.detail.textContent !== detail) control.detail.textContent = detail;
    }
    const missing = [...selected].some((key) => !points[key]);
    const note = failed ? (missing ? uiText('โหลดข้อมูลต้นทุนไม่ได้', 'Could not load cost data.') : uiText('กำลังแสดงข้อมูลที่บันทึกไว้', 'Showing cached data'))
      : loading && missing ? uiText('กำลังโหลดข้อมูล…', 'Loading data…') : '';
    if (status.textContent !== note) status.textContent = note;
    retry.hidden = !failed || loading;
  }

  function project(key: TreasuryCostKey, candle: Candle, now: number) {
    return dailyPointAtCandle(points[key] ?? [], candle.time, candleClose(candle.time, interval) - candle.time, false, now);
  }

  function render() {
    const now = Date.now() / 1_000;
    for (const control of controls) {
      control.byTime.clear();
      control.series?.setData(candles.flatMap((candle) => {
        const point = project(control.key, candle, now);
        if (!point) return [];
        control.byTime.set(candle.time, point);
        return [{ time: candle.time, value: point.value }];
      }));
    }
    paintLegend();
  }

  async function refresh(force = false) {
    const now = Date.now();
    if (!supported || !selected.size || loading || !navigator.onLine
      || (!force && (now - fetched < ttl || now - attempted < retryAfter))) return;
    attempted = now;
    loading = true;
    paintLegend();
    const [strategy, etf] = await Promise.allSettled([getJson('/api/strategy-cost'), loadEtf()]);
    const next = { ...payload };
    if (strategy.status === 'fulfilled') next.strategy = strategy.value?.rows;
    if (etf.status === 'fulfilled') next.etf = etf.value;
    try {
      points = { ...points, ...parsePayload(next) };
      payload = next;
      failed = strategy.status === 'rejected' || etf.status === 'rejected';
      if (!failed) fetched = Date.now();
      // The stamp only advances when both sources loaded, so a reload retries a failed one at once.
      try { localStorage.setItem(cacheKey, JSON.stringify({ at: fetched, payload })); }
      catch { /* Keep observations for the current page. */ }
    } catch { failed = true; }
    finally {
      loading = false;
      render();
    }
  }

  function updateLines() {
    const lineType = intervals[interval].seconds < 86_400 ? LineType.WithSteps : LineType.Simple;
    for (const control of controls) {
      control.input.checked = selected.has(control.key);
      if (supported && control.input.checked) {
        if (!control.series) {
          control.series = chart.addSeries(LineSeries, {
            color: colors[control.key], lineWidth: control.key === 'strategy' || control.key === 'etf' ? 2 : 1,
            lineStyle: dashed.has(control.key) ? LineStyle.Dashed : LineStyle.Solid,
            // Strategy's cost only changes at each filing, so it is always drawn as steps.
            lineType: control.key === 'strategy' ? LineType.WithSteps : lineType,
            priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 3,
          });
        } else if (control.key !== 'strategy') control.series.applyOptions({ lineType });
      } else if (control.series) {
        chart.removeSeries(control.series);
        control.series = undefined;
      }
    }
    render();
    void refresh();
  }

  function apply(keys: TreasuryCostKey[] = []) {
    selected = new Set(keys);
    updateLines();
  }

  for (const { input } of controls) input.addEventListener('change', () => {
    apply(controls.filter(({ input: option }) => option.checked).map(({ key }) => key));
  });
  chart.subscribeCrosshairMove(({ time }) => {
    cursor = time;
    if (supported && selected.size) paintLegend();
  });
  retry.addEventListener('click', () => void refresh(true));
  window.addEventListener('online', () => void refresh());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh();
  });
  window.setInterval(() => {
    if (!document.hidden) void refresh();
  }, retryAfter);

  return {
    setup: () => [...selected],
    apply,
    setMarket(symbol: string, nextInterval: Interval) {
      supported = symbol === 'BTCUSDT';
      interval = nextInterval;
      candles = [];
      cursor = undefined;
      updateLines();
    },
    setData(nextCandles: readonly Candle[]) {
      candles = nextCandles;
      if (cursor !== undefined && !candles.some(({ time }) => time === cursor)) cursor = undefined;
      if (supported && selected.size) render();
    },
    update(candle: Candle, nextCandles: readonly Candle[]) {
      candles = nextCandles;
      if (!supported || !selected.size) return;
      const now = Date.now() / 1_000;
      for (const control of controls) {
        if (!control.series) continue;
        const point = project(control.key, candle, now);
        if (!point || control.byTime.get(candle.time) === point) continue;
        control.byTime.set(candle.time, point);
        control.series.update({ time: candle.time, value: point.value });
      }
      paintLegend();
    },
  };
}

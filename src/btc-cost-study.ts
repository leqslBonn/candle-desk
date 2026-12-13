import { uiText } from './language';
import { LineSeries, LineType, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import type { Candle } from './binance';
import { btcCostKeys, loadBtcCosts, parseBtcCosts, type BtcCostKey, type BtcCosts } from './btc-costs';
import { dailyPointAtCandle, type DailyPoint } from './mvrv';
import { candleClose, intervals, type Interval } from './timeframes';

const settingsKey = 'candle-desk.btc-costs.v1';
const cacheKey = 'candle-desk.btc-cost-data.v1';
const ttl = 4 * 60 * 60_000;
const retryAfter = 5 * 60_000;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const colors = { mean: '#f0b957', sth: '#ff836e', lth: '#70a9ff' };

export function bindBtcCosts(chart: IChartApi) {
  const group = document.getElementById('btc-onchain-studies')!;
  const legend = document.getElementById('btc-cost-legend')!;
  const status = document.getElementById('btc-cost-status')!;
  const retry = document.getElementById('btc-cost-retry')!;
  const controls = btcCostKeys.map((key) => ({
    key,
    input: document.querySelector<HTMLInputElement>(`#study-btc-${key}`)!,
    item: document.getElementById(`btc-cost-${key}`)!,
    value: document.getElementById(`btc-cost-${key}-value`)!,
    date: document.getElementById(`btc-cost-${key}-date`)!,
    series: undefined as ISeriesApi<'Line'> | undefined,
    byTime: new Map<Time, DailyPoint>(),
  }));
  let selected = new Set<BtcCostKey>();
  let supported = false;
  let interval: Interval = '1d';
  let candles: readonly Candle[] = [];
  let cursor: Time | undefined;
  let points: BtcCosts | undefined;
  let fetched = 0;
  let attempted = 0;
  let failed = false;
  let loading = false;
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? 'null');
    if (Array.isArray(saved)) selected = new Set(btcCostKeys.filter((key) => saved.includes(key)));
    const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
    if (Number.isFinite(cached?.at) && cached.at <= Date.now()) {
      points = parseBtcCosts(cached.payload);
      fetched = cached.at;
    }
  } catch { /* Fetch the public feed when a study is selected. */ }

  function paintLegend() {
    legend.hidden = !supported || !selected.size;
    if (legend.hidden) return;
    const time = cursor ?? candles.at(-1)?.time;
    for (const control of controls) {
      control.item.hidden = !selected.has(control.key);
      if (control.item.hidden) continue;
      const point = time === undefined ? undefined : control.byTime.get(time);
      const price = point ? usd.format(point.value) : '—';
      const day = point ? `${date.format(point.day * 1_000)} UTC` : '';
      if (control.value.textContent !== price) control.value.textContent = price;
      if (control.date.textContent !== day) control.date.textContent = day;
    }
    const note = failed ? (points ? uiText('กำลังแสดงข้อมูลที่บันทึกไว้', "Showing cached data") : uiText('โหลดข้อมูล Bitview ไม่ได้', "Could not load Bitview data."))
      : loading && !points ? uiText('กำลังโหลดข้อมูลรายวัน…', "Loading daily data…") : '';
    if (status.textContent !== note) status.textContent = note;
    retry.hidden = !failed || loading;
  }

  function project(key: BtcCostKey, candle: Candle, now: number) {
    return dailyPointAtCandle(points?.[key] ?? [], candle.time, candleClose(candle.time, interval) - candle.time, false, now);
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
    try {
      const received = await loadBtcCosts();
      if (points && btcCostKeys.some((key) => received.points[key].at(-1)!.day < points![key].at(-1)!.day)) {
        throw new Error('Bitview data moved backwards');
      }
      points = received.points;
      fetched = Date.now();
      failed = false;
      try { localStorage.setItem(cacheKey, JSON.stringify({ at: fetched, payload: received.payload })); }
      catch { /* Keep observations for the current page. */ }
    } catch { failed = true; }
    finally {
      loading = false;
      render();
    }
  }

  function updateLines() {
    group.hidden = !supported;
    const lineType = intervals[interval].seconds < 86_400 ? LineType.WithSteps : LineType.Simple;
    for (const control of controls) {
      control.input.checked = selected.has(control.key);
      if (supported && control.input.checked) {
        if (!control.series) {
          control.series = chart.addSeries(LineSeries, {
            color: colors[control.key], lineWidth: 1, lineType,
            priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 3,
          });
        } else control.series.applyOptions({ lineType });
      } else if (control.series) {
        chart.removeSeries(control.series);
        control.series = undefined;
      }
    }
    render();
    void refresh();
  }

  function apply(keys: BtcCostKey[] = []) {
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

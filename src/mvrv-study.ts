import { LineSeries, LineStyle, LineType, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import type { Candle } from './binance';
import { dailyPointAtCandle, loadMvrv, type DailyPoint } from './mvrv';
import { balanceStudyPanes } from './study-panes';
import { intervals, type Interval } from './timeframes';

const preferenceKey = 'candle-desk.study-mvrv.v1';
const cacheKey = 'candle-desk.mvrv-data.v1';
const ttl = 60 * 60_000;
const retryDelay = 5 * 60_000;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function bindMvrvStudy(chart: IChartApi) {
  const setting = document.querySelector<HTMLInputElement>('#study-mvrv')!;
  const legend = document.getElementById('mvrv-legend')!;
  const label = document.getElementById('mvrv-value')!;
  const asOf = document.getElementById('mvrv-as-of')!;
  const retry = document.getElementById('mvrv-retry')!;
  let enabled = false;
  let supported = false;
  let interval: Interval = '1d';
  let bars: readonly Candle[] = [];
  let points: DailyPoint[] = [];
  let fetchedAt = 0;
  let attemptedAt = 0;
  let loading = false;
  let failed = false;
  let series: ISeriesApi<'Line'> | undefined;
  let cursor: Time | undefined;
  const mapped = new Map<Time, DailyPoint>();

  try {
    enabled = localStorage.getItem(preferenceKey) === 'true';
    const saved = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
    if (Number.isFinite(saved?.fetchedAt) && saved.fetchedAt <= Date.now() && Array.isArray(saved?.points)) {
      const cached: DailyPoint[] = saved.points;
      if (cached.length && cached.every((point, index) =>
        Number.isSafeInteger(point?.day) && Number.isFinite(point?.value) && (!index || cached[index - 1].day < point.day))) {
        points = cached;
        fetchedAt = saved.fetchedAt;
      }
    }
  } catch { /* The public feed remains available without storage. */ }

  function paintLegend() {
    const visible = enabled && supported;
    legend.hidden = !visible;
    if (!visible) return;
    const time = cursor ?? bars.at(-1)?.time;
    const point = time === undefined ? undefined : mapped.get(time);
    const value = point ? point.value.toFixed(2) : '—';
    const text = point ? `${date.format(point.day * 1_000)} UTC${failed ? ' · ใช้ข้อมูลที่บันทึกไว้' : ''}`
      : loading ? 'กำลังโหลดข้อมูลรายวัน…'
      : failed ? 'โหลดข้อมูล Coin Metrics ไม่ได้' : 'ยังไม่มีข้อมูลสำหรับช่วงเวลานี้';
    if (label.textContent !== value) label.textContent = value;
    if (asOf.textContent !== text) asOf.textContent = text;
    retry.hidden = !failed || loading;
  }

  function project(candle: Candle, now: number) {
    return dailyPointAtCandle(points, candle.time, intervals[interval].seconds, interval === '1y', now);
  }

  function render() {
    mapped.clear();
    if (series) {
      const now = Date.now() / 1_000;
      series.setData(bars.flatMap((bar) => {
        const point = project(bar, now);
        if (!point) return [];
        mapped.set(bar.time, point);
        return [{ time: bar.time, value: point.value }];
      }));
    }
    paintLegend();
  }

  async function refresh(force = false) {
    const now = Date.now();
    if (!enabled || !supported || loading || !navigator.onLine
      || (!force && (now - fetchedAt < ttl || now - attemptedAt < retryDelay))) return;
    attemptedAt = now;
    loading = true;
    paintLegend();
    try {
      const latest = await loadMvrv();
      if (points.length && latest.at(-1)!.day < points.at(-1)!.day) throw new Error('BTC metric feed moved backwards');
      points = latest;
      fetchedAt = Date.now();
      failed = false;
      try { localStorage.setItem(cacheKey, JSON.stringify({ fetchedAt, points })); }
      catch { /* Keep data in memory until the page closes. */ }
    } catch { failed = true; }
    finally {
      loading = false;
      render();
    }
  }

  function updatePane() {
    setting.checked = enabled && supported;
    setting.disabled = !supported;
    if (enabled && supported) {
      const lineType = intervals[interval].seconds < 86_400 ? LineType.WithSteps : LineType.Simple;
      if (!series) {
        const pane = chart.panes().length;
        series = chart.addSeries(LineSeries, {
          color: '#a976e8', lineWidth: 1, lineType,
          priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 3,
          priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        }, pane);
        series.createPriceLine({
          price: 0, color: '#7b7882', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false,
        });
        balanceStudyPanes(chart, pane);
      } else series.applyOptions({ lineType });
      void refresh();
    } else if (series) {
      chart.removeSeries(series);
      series = undefined;
      balanceStudyPanes(chart);
    }
    render();
  }

  function setEnabled(on: boolean) {
    if (enabled === on) return;
    enabled = on;
    try { localStorage.setItem(preferenceKey, String(on)); } catch { /* Keep the choice for this session. */ }
    updatePane();
  }

  setting.addEventListener('change', () => setEnabled(setting.checked));
  retry.addEventListener('click', () => void refresh(true));
  chart.subscribeCrosshairMove(({ time }) => {
    cursor = time;
    if (series) paintLegend();
  });
  window.addEventListener('online', () => void refresh());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refresh();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void refresh();
  }, retryDelay);

  return {
    enabled: () => enabled,
    setEnabled,
    setMarket(symbol: string, currentInterval: Interval) {
      supported = symbol === 'BTCUSDT';
      interval = currentInterval;
      bars = [];
      cursor = undefined;
      updatePane();
    },
    setData(candles: readonly Candle[]) {
      bars = candles;
      if (cursor !== undefined && !candles.some(({ time }) => time === cursor)) cursor = undefined;
      if (series) render();
    },
    update(candle: Candle, candles: readonly Candle[]) {
      bars = candles;
      if (!series) return;
      const point = project(candle, Date.now() / 1_000);
      if (point && mapped.get(candle.time) !== point) {
        mapped.set(candle.time, point);
        series.update({ time: candle.time, value: point.value });
      }
      paintLegend();
    },
  };
}

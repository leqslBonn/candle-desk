import { uiText } from './language';
import { BaselineSeries, LineSeries, LineStyle, LineType, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import type { Candle } from './binance';
import { dailyPointAtCandle, loadMvrv, type MvrvObservation } from './mvrv';
import { balanceStudyPanes } from './study-panes';
import { candleClose, intervals, type Interval } from './timeframes';

const preferenceKey = 'candle-desk.study-mvrv.v1';
const cacheKey = 'candle-desk.mvrv-data.v2';
const ttl = 60 * 60_000;
const retryDelay = 5 * 60_000;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const lowerReference = 0.1;
const upperReference = 7;
const lowLine = '#37b875';
const highLine = '#e05766';
const clear = 'transparent';
const priceFormat = { type: 'price', precision: 2, minMove: 0.01 } as const;

interface MvrvPane {
  score: ISeriesApi<'Line'>;
  ratio: ISeriesApi<'Line'>;
  lowZone: ISeriesApi<'Baseline'>;
  highZone: ISeriesApi<'Baseline'>;
}

function lineColors() {
  const style = getComputedStyle(document.documentElement);
  return {
    score: style.getPropertyValue('--mvrv-score').trim(),
    ratio: style.getPropertyValue('--mvrv-ratio').trim(),
  };
}

export function bindMvrvStudy(chart: IChartApi) {
  const setting = document.querySelector<HTMLInputElement>('#study-mvrv')!;
  const legend = document.getElementById('mvrv-legend')!;
  const scoreLabel = document.getElementById('mvrv-value')!;
  const ratioLabel = document.getElementById('mvrv-ratio-value')!;
  const asOf = document.getElementById('mvrv-as-of')!;
  const retry = document.getElementById('mvrv-retry')!;
  let enabled = false;
  let supported = false;
  let interval: Interval = '1d';
  let bars: readonly Candle[] = [];
  let points: MvrvObservation[] = [];
  let fetchedAt = 0;
  let attemptedAt = 0;
  let loading = false;
  let failed = false;
  let pane: MvrvPane | undefined;
  let cursor: Time | undefined;
  const mapped = new Map<Time, MvrvObservation>();

  try {
    enabled = localStorage.getItem(preferenceKey) === 'true';
    const saved = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
    if (Number.isFinite(saved?.fetchedAt) && saved.fetchedAt <= Date.now() && Array.isArray(saved?.points)) {
      const cached: MvrvObservation[] = saved.points;
      if (cached.length && cached.every((point, index) =>
        Number.isSafeInteger(point?.day) && Number.isFinite(point?.value) && Number.isFinite(point?.ratio) && point.ratio > 0
        && (!index || cached[index - 1].day < point.day))) {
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
    const score = point ? point.value.toFixed(2) : '—';
    const ratio = point ? point.ratio.toFixed(2) : '—';
    const text = point ? `${date.format(point.day * 1_000)} UTC${failed ? uiText(' · ใช้ข้อมูลที่บันทึกไว้', " · Using cached data") : ''}`
      : loading ? uiText('กำลังโหลดข้อมูลรายวัน…', "Loading daily data…")
      : failed ? uiText('โหลดข้อมูล Coin Metrics ไม่ได้', "Could not load Coin Metrics data.") : uiText('ยังไม่มีข้อมูลสำหรับช่วงเวลานี้', "No data for this timeframe");
    if (scoreLabel.textContent !== score) scoreLabel.textContent = score;
    if (ratioLabel.textContent !== ratio) ratioLabel.textContent = ratio;
    if (asOf.textContent !== text) asOf.textContent = text;
    retry.hidden = !failed || loading;
  }

  function project(candle: Candle, now: number) {
    return dailyPointAtCandle(points, candle.time, candleClose(candle.time, interval) - candle.time, false, now);
  }

  function render() {
    mapped.clear();
    if (pane) {
      const now = Date.now() / 1_000;
      const chartPoints = bars.flatMap((bar) => {
        const point = project(bar, now);
        if (!point) return [];
        mapped.set(bar.time, point);
        return [{ time: bar.time, point }];
      });
      const scores = chartPoints.map(({ time, point }) => ({ time, value: point.value }));
      pane.lowZone.setData(scores);
      pane.highZone.setData(scores);
      pane.ratio.setData(chartPoints.map(({ time, point }) => ({ time, value: point.ratio })));
      pane.score.setData(scores);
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
      if (!pane) {
        const index = chart.panes().length;
        const common = { lineType, priceFormat, priceLineVisible: false, lastValueVisible: false } as const;
        const band = { ...common, topLineColor: clear, bottomLineColor: clear, crosshairMarkerVisible: false,
          autoscaleInfoProvider: () => null };
        const lowZone = chart.addSeries(BaselineSeries, {
          ...band, baseValue: { type: 'price', price: lowerReference },
          topFillColor1: clear, topFillColor2: clear, bottomFillColor1: '#37b87535', bottomFillColor2: '#37b87560',
        }, index);
        const highZone = chart.addSeries(BaselineSeries, {
          ...band, baseValue: { type: 'price', price: upperReference },
          topFillColor1: '#e0576655', topFillColor2: '#e0576622', bottomFillColor1: clear, bottomFillColor2: clear,
        }, index);
        const colors = lineColors();
        const ratio = chart.addSeries(LineSeries, { ...common, color: colors.ratio, lineWidth: 1, crosshairMarkerRadius: 3 }, index);
        const score = chart.addSeries(LineSeries, { ...common, color: colors.score, lineWidth: 2, crosshairMarkerRadius: 3 }, index);
        score.createPriceLine({
          price: lowerReference, color: lowLine, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false,
        });
        score.createPriceLine({
          price: upperReference, color: highLine, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false,
        });
        pane = { score, ratio, lowZone, highZone };
        balanceStudyPanes(chart, index);
      } else for (const series of Object.values(pane)) series.applyOptions({ lineType });
      void refresh();
    } else if (pane) {
      for (const series of Object.values(pane)) chart.removeSeries(series);
      pane = undefined;
      balanceStudyPanes(chart);
    }
    render();
  }

  function setEnabled(on: boolean) {
    if (enabled === on) return;
    enabled = on;
    updatePane();
  }

  setting.addEventListener('change', () => setEnabled(setting.checked));
  retry.addEventListener('click', () => void refresh(true));
  chart.subscribeCrosshairMove(({ time }) => {
    cursor = time;
    if (pane) paintLegend();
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
    applyTheme() {
      if (!pane) return;
      const colors = lineColors();
      pane.score.applyOptions({ color: colors.score });
      pane.ratio.applyOptions({ color: colors.ratio });
    },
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
      if (pane) render();
    },
    update(candle: Candle, candles: readonly Candle[]) {
      bars = candles;
      if (!pane) return;
      const point = project(candle, Date.now() / 1_000);
      if (point && mapped.get(candle.time) !== point) {
        mapped.set(candle.time, point);
        const score = { time: candle.time, value: point.value };
        pane.lowZone.update(score);
        pane.highZone.update(score);
        pane.ratio.update({ time: candle.time, value: point.ratio });
        pane.score.update(score);
      }
      paintLegend();
    },
  };
}

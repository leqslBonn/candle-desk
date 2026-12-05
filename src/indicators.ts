import { LineSeries, LineStyle, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import type { Candle } from './binance';
import { balanceStudyPanes } from './study-panes';
import { chartColors } from './chart-theme';

interface IndicatorRow {
  time: Candle['time'];
  count: number;
  close: number;
  seed20: number;
  seed50: number;
  ema20?: number;
  ema50?: number;
  gain: number;
  loss: number;
  rsi?: number;
}

function ema(period: number, count: number, close: number, seed: number, previous?: number) {
  if (previous !== undefined) return previous + 2 / (period + 1) * (close - previous);
  return count === period ? seed / period : undefined;
}

function nextRow(candle: Candle, previous?: IndicatorRow): IndicatorRow {
  const { time, close } = candle;
  const count = (previous?.count ?? 0) + 1;
  const seed20 = (previous?.seed20 ?? 0) + (count <= 20 ? close : 0);
  const seed50 = (previous?.seed50 ?? 0) + (count <= 50 ? close : 0);
  const difference = previous ? close - previous.close : 0;
  const rawGain = Math.max(0, difference);
  const rawLoss = Math.max(0, -difference);
  const sumGain = (previous?.gain ?? 0) + rawGain;
  const sumLoss = (previous?.loss ?? 0) + rawLoss;
  const gain = count < 15 ? sumGain : count === 15 ? sumGain / 14 : ((previous?.gain ?? 0) * 13 + rawGain) / 14;
  const loss = count < 15 ? sumLoss : count === 15 ? sumLoss / 14 : ((previous?.loss ?? 0) * 13 + rawLoss) / 14;
  const rsi = count < 15 ? undefined : loss ? 100 - 100 / (1 + gain / loss) : gain ? 100 : 50;
  return {
    time, close, count, seed20, seed50, gain, loss, rsi,
    ema20: ema(20, count, close, seed20, previous?.ema20),
    ema50: ema(50, count, close, seed50, previous?.ema50),
  };
}

export function bindIndicators(chart: IChartApi, format: (value: number) => string) {
  const emaButton = document.querySelector<HTMLButtonElement>('#ema')!;
  const rsiButton = document.querySelector<HTMLButtonElement>('#rsi')!;
  const legend = document.getElementById('indicator-legend')!;
  const emaValues = document.getElementById('ema-values')!;
  const rsiValues = document.getElementById('rsi-values')!;
  const ema20Text = document.getElementById('ema20')!;
  const ema50Text = document.getElementById('ema50')!;
  const rsiText = document.getElementById('rsi14')!;
  const common = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
  let fast: ISeriesApi<'Line'> | undefined;
  let slow: ISeriesApi<'Line'> | undefined;
  let rsi: ISeriesApi<'Line'> | undefined;
  let rows: IndicatorRow[] = [];
  let rowByTime = new Map<Time, IndicatorRow>();
  let selected: Time | undefined;

  function updateLegend() {
    const row = (selected && rowByTime.get(selected)) || rows.at(-1);
    ema20Text.textContent = row?.ema20 === undefined ? '—' : format(row.ema20);
    ema50Text.textContent = row?.ema50 === undefined ? '—' : format(row.ema50);
    rsiText.textContent = row?.rsi === undefined ? '—' : row.rsi.toFixed(2);
    emaValues.hidden = !fast;
    rsiValues.hidden = !rsi;
    legend.hidden = !fast && !rsi;
  }

  function data(field: 'ema20' | 'ema50' | 'rsi') {
    return rows.flatMap((row) => row[field] === undefined ? [] : [{ time: row.time, value: row[field] }]);
  }

  emaButton.addEventListener('click', () => {
    if (fast && slow) {
      chart.removeSeries(fast);
      chart.removeSeries(slow);
      fast = slow = undefined;
    } else {
      fast = chart.addSeries(LineSeries, { ...common, color: chartColors.blue, lineWidth: 1 });
      slow = chart.addSeries(LineSeries, { ...common, color: chartColors.gold, lineWidth: 1 });
      fast.setData(data('ema20'));
      slow.setData(data('ema50'));
    }
    emaButton.setAttribute('aria-pressed', String(Boolean(fast)));
    updateLegend();
  });

  rsiButton.addEventListener('click', () => {
    if (rsi) {
      chart.removeSeries(rsi);
      rsi = undefined;
      balanceStudyPanes(chart);
    } else {
      const pane = chart.panes().length;
      rsi = chart.addSeries(LineSeries, {
        ...common,
        color: chartColors.violet,
        lineWidth: 1,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
      }, pane);
      rsi.setData(data('rsi'));
      for (const price of [30, 70]) {
        rsi.createPriceLine({ price, color: '#7d6d8d', lineStyle: LineStyle.Dashed, lineWidth: 1 });
      }
      balanceStudyPanes(chart, pane);
    }
    rsiButton.setAttribute('aria-pressed', String(Boolean(rsi)));
    updateLegend();
  });

  chart.subscribeCrosshairMove(({ time }) => {
    if (!fast && !rsi) return;
    selected = time;
    updateLegend();
  });

  return {
    setData(candles: readonly Candle[]) {
      if (!candles.length) selected = undefined;
      rows = [];
      for (const candle of candles) rows.push(nextRow(candle, rows.at(-1)));
      rowByTime = new Map(rows.map((row) => [row.time, row]));
      fast?.setData(data('ema20'));
      slow?.setData(data('ema50'));
      rsi?.setData(data('rsi'));
      updateLegend();
    },
    update(candle: Candle) {
      const same = candle.time === rows.at(-1)?.time;
      const row = nextRow(candle, rows.at(same ? -2 : -1));
      if (same) rows[rows.length - 1] = row;
      else rows.push(row);
      rowByTime.set(row.time, row);
      if (row.ema20 !== undefined) fast?.update({ time: row.time, value: row.ema20 });
      if (row.ema50 !== undefined) slow?.update({ time: row.time, value: row.ema50 });
      if (row.rsi !== undefined) rsi?.update({ time: row.time, value: row.rsi });
      if (fast || rsi) updateLegend();
    },
  };
}

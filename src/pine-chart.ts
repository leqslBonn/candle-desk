import { uiText } from './language';
import { HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import { compilePine, evaluatePine, type PineOutput, type PinePlot } from './pine';
import type { Candle } from './binance';
import { balanceStudyPanes } from './study-panes';
import { chartColors } from './chart-theme';
import { readoutActions } from './readout-actions';

const storageKey = 'candle-desk.pine-script.v1';
const defaults = [chartColors.blue, chartColors.gold, chartColors.violet, chartColors.teal, chartColors.down];
const examples: Record<string, string> = {
  ema: uiText(`//@version=6
indicator("EMA 20 / 50", overlay=true)
fast = input.int(20, "EMA เร็ว")
slow = input.int(50, "EMA ช้า")
plot(ta.ema(close, fast), "EMA 20", color=color.aqua)
plot(ta.ema(close, slow), "EMA 50", color=color.orange)`, "//@version=6\nindicator(\"EMA 20 / 50\", overlay=true)\nfast = input.int(20, \"Fast EMA\")\nslow = input.int(50, \"Slow EMA\")\nplot(ta.ema(close, fast), \"EMA 20\", color=color.aqua)\nplot(ta.ema(close, slow), \"EMA 50\", color=color.orange)"),
  rsi: `//@version=6
indicator("RSI", overlay=false)
length = input.int(14)
plot(ta.rsi(close, length), "RSI 14", color=color.purple)
hline(70, "70", color=color.gray)
hline(30, "30", color=color.gray)`,
  change: uiText(`//@version=6
indicator("ผลตอบแทนรายแท่ง", overlay=false)
returns = 100 * (close / close[1] - 1)
shade = returns >= 0 ? color.teal : color.red
plot(returns, "ผลตอบแทน (%)", color=shade, style=plot.style_histogram)`, "//@version=6\nindicator(\"Return per bar\", overlay=false)\nreturns = 100 * (close / close[1] - 1)\nshade = returns >= 0 ? color.teal : color.red\nplot(returns, \"Return (%)\", color=shade, style=plot.style_histogram)"),
};

function colorAt(plot: PinePlot, index: number, fallback: string) {
  const value = plot.colors?.[index];
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function bindPineChart(chart: IChartApi, format: (value: number) => string, onChange: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#pine-dialog')!;
  const textarea = document.querySelector<HTMLTextAreaElement>('#pine-source')!;
  const example = document.querySelector<HTMLSelectElement>('#pine-example')!;
  const feedback = document.getElementById('pine-feedback')!;
  const legend = document.getElementById('pine-legend')!;
  // Values repaint into their own span so the hover buttons stay put.
  const legendValues = document.createElement('span');
  legendValues.className = 'study-values';
  legend.replaceChildren(legendValues, readoutActions(uiText('สคริปต์กราฟ', "Chart script"), {
    settings: () => dialog.showModal(),
    remove: () => document.getElementById('pine-clear')?.click(),
  }));
  let program: ReturnType<typeof compilePine> | undefined;
  let candles: readonly Candle[] = [];
  let rows: readonly Candle[] = [];
  let referenceRates = false;
  let selected: Time | undefined;
  let output: PineOutput | undefined;
  let renderer: ISeriesApi<'Line' | 'Histogram'>[] = [];
  let signature = '';
  let active = false;
  let source = '';
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (typeof saved?.source === 'string' && saved.source.length <= 8_000) textarea.value = source = saved.source;
    if (saved?.active && textarea.value.trim()) {
      program = compilePine(textarea.value);
      active = true;
    }
  } catch { /* The editor can still be opened. */ }

  function clearChart() {
    for (const series of renderer) chart.removeSeries(series);
    if (renderer.length) balanceStudyPanes(chart);
    renderer = [];
    signature = '';
    output = undefined;
    legend.hidden = true;
    legendValues.replaceChildren();
  }
  function paintLegend() {
    if (!output) return;
    const selection = typeof selected === 'number' ? rows.findIndex(({ time }) => time === selected) : -1;
    const index = selection < 0 ? rows.length - 1 : selection;
    const heading = document.createElement('span');
    heading.textContent = output.title;
    legendValues.replaceChildren(heading, ...output.plots.map((plot, i) => {
      const item = document.createElement('span');
      const value = plot.values[index];
      item.textContent = `${plot.title} ${typeof value === 'number' ? format(value) : '—'}`;
      item.style.color = colorAt(plot, index, defaults[i % defaults.length]);
      return item;
    }));
    legend.hidden = false;
  }
  function paint(result: PineOutput, input: readonly Candle[]) {
    const next = JSON.stringify([result.overlay, result.plots.map(({ kind, width }) => [kind, width])]);
    if (signature !== next) {
      clearChart();
      const pane = result.overlay ? 0 : chart.panes().length;
      renderer = result.plots.map((plot, index) => {
        const color = defaults[index % defaults.length];
        const shared = { color, priceLineVisible: false, lastValueVisible: false };
        return plot.kind === 'histogram' ? chart.addSeries(HistogramSeries, shared, pane)
          : chart.addSeries(LineSeries, { ...shared, lineWidth: plot.width, crosshairMarkerVisible: false }, pane);
      });
      if (!result.overlay) balanceStudyPanes(chart, pane);
      signature = next;
    }
    renderer.forEach((series, i) => {
      const plot = result.plots[i];
      series.setData(input.map(({ time }, index) => {
        const value = plot.values[index];
        return typeof value === 'number' && Number.isFinite(value)
          ? { time, value, color: colorAt(plot, index, defaults[i % defaults.length]) } : { time };
      }));
    });
    rows = input;
    output = result;
    paintLegend();
  }

  function render() {
    if (!program || !active) return;
    if (!candles.length) { clearChart(); return; }
    const input = candles.slice(-6_000);
    try {
      paint(evaluatePine(program, input, referenceRates), input);
      if (!dialog.open) feedback.textContent = '';
    } catch (error) {
      clearChart();
      feedback.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  document.getElementById('pine-open')!.addEventListener('click', () => dialog.showModal());
  document.getElementById('pine-run')!.addEventListener('click', () => {
    if (!candles.length) { feedback.textContent = uiText('รอข้อมูลกราฟก่อนรันสคริปต์', "Wait for chart data before running the script."); return; }
    try {
      const candidate = compilePine(textarea.value);
      const input = candles.slice(-6_000);
      const result = evaluatePine(candidate, input, referenceRates);
      paint(result, input);
      program = candidate;
      active = true;
      source = textarea.value;
      onChange();
      feedback.textContent = uiText(`แสดง ${result.plots.length} เส้นแล้ว`, `Showing ${result.plots.length} plots.`);
      dialog.close();
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : String(error);
    }
  });
  document.getElementById('pine-clear')!.addEventListener('click', () => {
    active = false;
    clearChart();
    onChange();
    feedback.textContent = uiText('เอาสคริปต์ออกจากกราฟแล้ว', "Script removed from the chart.");
  });
  example.addEventListener('change', () => {
    if (Object.hasOwn(examples, example.value)) {
      textarea.value = examples[example.value];
      feedback.textContent = '';
    }
  });
  chart.subscribeCrosshairMove(({ time }) => {
    if (!active) return;
    selected = time;
    paintLegend();
  });
  return {
    setup: () => source ? { source, active } : undefined,
    apply(value?: { source: string; active: boolean }, resetEditor = false) {
      const nextSource = value?.source ?? '';
      const nextActive = value?.active === true;
      if (!resetEditor && source === nextSource && active === nextActive) return;
      source = textarea.value = nextSource;
      active = false;
      program = undefined;
      feedback.textContent = '';
      clearChart();
      if (nextActive && source) {
        try {
          program = compilePine(source);
          active = true;
          render();
        } catch (error) {
          feedback.textContent = error instanceof Error ? error.message : String(error);
        }
      }
    },
    setData(data: readonly Candle[], rateOnly: boolean) {
      candles = data;
      referenceRates = rateOnly;
      if (!data.length) selected = undefined;
      render();
    },
  };
}

import { HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import { studyRow, zones, type CdcSettings, type StudyRow } from './market-studies';
import type { Candle } from './binance';
import { balanceStudyPanes } from './study-panes';

type Study = 'sma' | 'bands' | 'vwap' | 'macd' | 'cdc';
type Field = 'sma20' | 'sma50' | 'sma200' | 'upper' | 'lower' | 'vwap' | 'macd' | 'signal' | 'cdcFast' | 'cdcSlow';
type Line = { field: Field; color: string; series: ISeriesApi<'Line'> };
const groups: Record<Study, [Field, string][]> = {
  sma: [['sma20', '#a4d5ff'], ['sma50', '#e5bf70'], ['sma200', '#d9b1fa']],
  bands: [['upper', '#78a9f4'], ['lower', '#78a9f4']],
  vwap: [['vwap', '#6de3d2']],
  macd: [['macd', '#79bdff'], ['signal', '#f2b55d']],
  cdc: [['cdcFast', '#2fca83'], ['cdcSlow', '#fa747d']],
};
const settingsKey = 'candle-desk.advanced-studies.v1';
const common = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
const defaults: CdcSettings = { fast: 12, slow: 26, source: 'close' };
const validSettings = ({ fast, slow, source }: CdcSettings) => (
  Number.isInteger(fast) && fast >= 1 && fast <= 100 && Number.isInteger(slow)
  && slow > fast && slow <= 300 && ['close', 'hl2', 'ohlc4'].includes(source)
);

export function bindAdvancedStudies(chart: IChartApi, redrawPrice: () => void, format: (price: number) => string) {
  const dialog = document.querySelector<HTMLDialogElement>('#study-dialog')!;
  const legend = document.getElementById('advanced-legend')!;
  const cdcSettings = document.getElementById('cdc-settings')!;
  const cdcFast = document.querySelector<HTMLInputElement>('#cdc-fast')!;
  const cdcSlow = document.querySelector<HTMLInputElement>('#cdc-slow')!;
  const cdcSource = document.querySelector<HTMLSelectElement>('#cdc-source')!;
  const error = document.getElementById('cdc-error')!;
  const studies = Object.keys(groups) as Study[];
  const enabled = new Map<Study, Line[]>();
  const basic = ['ema', 'rsi'].map((key) => ({
    button: document.querySelector<HTMLButtonElement>(`#${key}`)!,
    input: document.querySelector<HTMLInputElement>(`#study-${key}`)!,
  }));
  let settings = defaults;
  let history: Candle[] = [];
  let rows: StudyRow[] = [];
  let byTime = new Map<Time, StudyRow>();
  let histogram: ISeriesApi<'Histogram'> | undefined;
  let selected: Time | undefined;
  let intraday = true;
  let referenceOnly = false;
  let saved: Study[] = [];
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey) ?? 'null');
    if (value?.settings && validSettings(value.settings)) settings = value.settings;
    if (Array.isArray(value?.enabled)) saved = value.enabled.filter((key: Study) => studies.includes(key));
  } catch { /* Use defaults. */ }
  cdcFast.value = String(settings.fast);
  cdcSlow.value = String(settings.slow);
  cdcSource.value = settings.source;

  function save() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ settings, enabled: Array.from(enabled.keys()) }));
    } catch { /* Keep the settings for this session. */ }
  }

  function paintLegend() {
    const row = (selected && byTime.get(selected)) || rows.at(-1);
    const spans: HTMLElement[] = [];
    function item(text: string, color?: string) {
      const span = document.createElement('span');
      span.textContent = text;
      if (color) span.style.color = color;
      spans.push(span);
    }
    if (row) {
      if (enabled.has('sma')) {
        for (const period of [20, 50, 200] as const) {
          const value = row[`sma${period}`];
          if (value !== undefined) item(`SMA ${period} ${format(value)}`);
        }
      }
      if (enabled.has('bands') && row.upper !== undefined && row.lower !== undefined) {
        item(`BB ${format(row.lower)} – ${format(row.upper)}`, '#78a9f4');
      }
      if (enabled.has('vwap')) item(referenceOnly ? 'VWAP ต้องใช้ข้อมูล Volume' : !intraday ? 'VWAP ใช้ช่วงเวลาต่ำกว่า 1 วัน'
        : row.vwap === undefined ? 'VWAP รอแท่งตั้งแต่ 00:00 UTC' : `VWAP ${format(row.vwap)}`, '#6de3d2');
      if (enabled.has('macd')) item(`MACD ${format(row.macd)} · Signal ${format(row.signal)}`, '#a4d5ff');
      if (enabled.has('cdc')) item(
        `CDC ${settings.fast}/${settings.slow} · ${row.zone ? zones[row.zone].name : 'เส้นแตะกัน'}`,
        row.zone ? zones[row.zone].color : '#c1ced2',
      );
    }
    legend.replaceChildren(...spans);
    legend.hidden = !spans.length;
  }

  function hist(row: StudyRow) {
    return { time: row.time, value: row.histogram, color: row.histogram >= 0 ? '#3aa789' : '#c26469' };
  }
  function assign(line: Line) {
    line.series.setData(rows.flatMap((row) => {
      const value = row[line.field];
      return value === undefined || (line.field === 'vwap' && !intraday)
        ? [] : [{ time: row.time, value }];
    }));
  }
  function loadRows(candles: readonly Candle[]) {
    history = [...candles];
    rows = [];
    if (!candles.length) selected = undefined;
    const source: CdcSettings = referenceOnly ? { ...settings, source: 'close' } : settings;
    candles.forEach((candle, index) => rows.push(studyRow(candle, rows, index, source)));
    byTime = new Map(rows.map((row) => [row.time, row]));
    for (const lines of enabled.values()) lines.forEach(assign);
    histogram?.setData(rows.map(hist));
    paintLegend();
  }

  function setEnabled(study: Study, on: boolean) {
    if (on === enabled.has(study)) return;
    if (!on) {
      if (study === 'macd' && histogram) {
        chart.removeSeries(histogram);
        histogram = undefined;
      }
      enabled.get(study)?.forEach(({ series }) => chart.removeSeries(series));
      enabled.delete(study);
      if (study === 'macd') balanceStudyPanes(chart);
    } else {
      const pane = study === 'macd' ? chart.panes().length : 0;
      if (study === 'macd') {
        histogram = chart.addSeries(HistogramSeries, common, pane);
        histogram.setData(rows.map(hist));
      }
      const lines = groups[study].map(([field, color]) => ({
        field, color, series: chart.addSeries(LineSeries, { ...common, color, lineWidth: 1 }, pane),
      }));
      enabled.set(study, lines);
      lines.forEach(assign);
      if (study === 'macd') balanceStudyPanes(chart, pane);
    }
    cdcSettings.hidden = !enabled.has('cdc');
    paintLegend();
    save();
    if (study === 'cdc') redrawPrice();
  }

  for (const study of studies) {
    const field = document.querySelector<HTMLInputElement>(`#study-${study}`)!;
    field.checked = saved.includes(study);
    field.addEventListener('change', () => setEnabled(study, field.checked));
  }
  for (const { button, input } of basic) input.addEventListener('change', () => {
    if (input.checked !== (button.getAttribute('aria-pressed') === 'true')) button.click();
  });
  document.getElementById('study-options')!.addEventListener('click', () => {
    for (const { button, input } of basic) input.checked = button.getAttribute('aria-pressed') === 'true';
    dialog.showModal();
  });
  for (const field of [cdcFast, cdcSlow, cdcSource]) field.addEventListener('change', () => {
    const value = { fast: Number(cdcFast.value), slow: Number(cdcSlow.value), source: cdcSource.value as CdcSettings['source'] };
    if (!validSettings(value)) {
      error.textContent = 'EMA เร็วต้องต่ำกว่า EMA ช้า และอยู่ในช่วงที่กำหนด';
      return;
    }
    error.textContent = '';
    settings = value;
    loadRows(history);
    save();
    redrawPrice();
  });
  chart.subscribeCrosshairMove(({ time }) => {
    if (enabled.size) {
      selected = time;
      paintLegend();
    }
  });
  return {
    restore() { for (const study of saved) setEnabled(study, true); },
    setInterval(seconds: number, referenceRates = false) {
      intraday = seconds < 86_400;
      referenceOnly = referenceRates;
    },
    setData: loadRows,
    update(candle: Candle) {
      const same = history.at(-1)?.time === candle.time;
      const index = same ? history.length - 1 : history.length;
      history[index] = candle;
      const row = studyRow(candle, rows, index, referenceOnly ? { ...settings, source: 'close' } : settings);
      rows[index] = row;
      byTime.set(row.time, row);
      for (const lines of enabled.values()) for (const { field, series } of lines) {
        const value = row[field];
        if (value !== undefined && (field !== 'vwap' || intraday)) series.update({ time: row.time, value });
      }
      histogram?.update(hist(row));
      if (enabled.size) paintLegend();
    },
    barColor(time: Time) {
      if (!enabled.has('cdc')) return;
      const zone = byTime.get(time)?.zone;
      return zone ? zones[zone].color : undefined;
    },
  };
}

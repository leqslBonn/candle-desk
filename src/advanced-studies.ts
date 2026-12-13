import { uiText } from './language';
import { HistogramSeries, LineSeries, LineType, type IChartApi, type ISeriesApi, type SeriesMarker, type Time } from 'lightweight-charts';
import { studyRow, zones, type CdcSettings, type StudyRow } from './market-studies';
import { intervals, parseCandle, type Candle } from './binance';
import { fetchKlines } from './markets';
import { balanceStudyPanes } from './study-panes';
import { chartColors } from './chart-theme';
import { BandFill } from './band-fill';
import { advancedStudyKeys, validCdcSettings, type AdvancedStudyKey, type StudySetup } from './state-schema';
import { openStudySettings, readoutActions, removeStudies } from './readout-actions';

type Study = AdvancedStudyKey;
type Field = 'sma20' | 'sma50' | 'sma200' | 'upper' | 'lower' | 'vwap' | 'vwapUpper' | 'vwapLower' | 'macd' | 'signal' | 'cdcFast' | 'cdcSlow';
type Line = { field: Field; color: string; series: ISeriesApi<'Line'> };
const groups: Record<Study, [Field, string][]> = {
  sma: [['sma20', chartColors.blue], ['sma50', chartColors.gold], ['sma200', chartColors.violet]],
  // TradingView's Bollinger Bands defaults: blue upper, orange basis, teal lower, pale blue fill.
  bands: [['upper', '#2962ff'], ['sma20', '#ff6d00'], ['lower', '#089981']],
  vwap: [['vwapUpper', '#4caf50'], ['vwap', chartColors.teal], ['vwapLower', '#4caf50']],
  macd: [['macd', chartColors.blue], ['signal', chartColors.gold]],
  // CDC ActionZone V3 draws the fast EMA in red and the slow EMA in blue.
  cdc: [['cdcFast', '#ff5252'], ['cdcSlow', '#2962ff']],
};
const studyLabels: Record<Study, string> = {
  sma: 'SMA', bands: 'Bollinger Bands', vwap: 'VWAP', macd: 'MACD', cdc: 'CDC ActionZone',
};
const settingsKey = 'candle-desk.advanced-studies.v1';
const common = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
export const defaultCdcSettings: CdcSettings = { fast: 12, slow: 26, source: 'close' };

const fullPage = 500;

export function bindAdvancedStudies(chart: IChartApi, redrawPrice: () => void,
  showMarkers: (markers: SeriesMarker<Time>[]) => void, format: (price: number) => string) {
  const dialog = document.querySelector<HTMLDialogElement>('#study-dialog')!;
  const legend = document.getElementById('advanced-legend')!;
  const cdcSettings = document.getElementById('cdc-settings')!;
  const cdcFast = document.querySelector<HTMLInputElement>('#cdc-fast')!;
  const cdcSlow = document.querySelector<HTMLInputElement>('#cdc-slow')!;
  const cdcSource = document.querySelector<HTMLSelectElement>('#cdc-source')!;
  const cdcSmoothing = document.querySelector<HTMLInputElement>('#cdc-smoothing')!;
  const cdcTimeframe = document.querySelector<HTMLSelectElement>('#cdc-timeframe')!;
  const cdcMarkers = document.querySelector<HTMLInputElement>('#cdc-markers')!;
  const error = document.getElementById('cdc-error')!;
  const studies = advancedStudyKeys;
  const enabled = new Map<Study, Line[]>();
  const basic = ['ema', 'rsi'].map((key) => ({
    button: document.querySelector<HTMLButtonElement>(`#${key}`)!,
    input: document.querySelector<HTMLInputElement>(`#study-${key}`)!,
  }));
  let settings = defaultCdcSettings;
  let history: Candle[] = [];
  let rows: StudyRow[] = [];
  let byTime = new Map<Time, StudyRow>();
  let histogram: ISeriesApi<'Histogram'> | undefined;
  let selected: Time | undefined;
  let intraday = true;
  let referenceOnly = false;
  let symbol = '';
  let binance = false;
  // Fixed timeframe mode: EMA values per higher-timeframe bar, fetched from Binance for this symbol.
  let fixedBars: { time: number; fast?: number; slow?: number }[] = [];
  let fixedKey = '';
  let fixedRequest: AbortController | undefined;
  let fixedLoadedAt = 0;
  let confirmLatest = false;
  let saved: Study[] = [];
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey) ?? 'null');
    if (validCdcSettings(value?.settings)) settings = value.settings;
    if (Array.isArray(value?.enabled)) saved = value.enabled.filter((key: Study) => studies.includes(key));
    if (typeof value?.markers === 'boolean') cdcMarkers.checked = value.markers;
  } catch { /* Use defaults. */ }
  function showCdcSettings() {
    cdcFast.value = String(settings.fast);
    cdcSlow.value = String(settings.slow);
    cdcSource.value = settings.source;
    cdcSmoothing.value = String(settings.smoothing ?? 1);
    cdcTimeframe.value = settings.timeframe ?? '';
  }
  showCdcSettings();

  // Each study keeps one line element, so its hover buttons survive the values repainting on every tick.
  const lineNodes = new Map<Study, { line: HTMLElement; values: HTMLElement }>();
  function lineFor(study: Study) {
    let node = lineNodes.get(study);
    if (!node) {
      const line = document.createElement('span');
      const values = document.createElement('span');
      line.className = 'study-line';
      line.dataset.study = study;
      values.className = 'study-values';
      line.append(values, readoutActions(studyLabels[study], {
        settings: () => openStudySettings(study === 'cdc' ? 'cdc-fast' : `study-${study}`),
        remove: () => removeStudies(`study-${study}`),
      }));
      node = { line, values };
      lineNodes.set(study, node);
    }
    return node;
  }

  function paintLegend() {
    const row = (selected && byTime.get(selected)) || rows.at(-1);
    // One line per study, like the stacked readouts in the chart's top-left corner.
    const lines: HTMLElement[] = [];
    function line(study: Study, ...items: [text: string, className?: string][]) {
      if (!items.length) return;
      const node = lineFor(study);
      node.values.replaceChildren(...items.map(([text, className]) => {
        const span = document.createElement('span');
        span.textContent = text;
        if (className) span.className = className;
        return span;
      }));
      lines.push(node.line);
    }
    if (row) {
      if (enabled.has('sma')) {
        line('sma', ...([20, 50, 200] as const).flatMap((period): [string][] => {
          const value = row[`sma${period}`];
          return value === undefined ? [] : [[`SMA ${period} ${format(value)}`]];
        }));
      }
      if (enabled.has('bands') && row.upper !== undefined && row.lower !== undefined) {
        line('bands', [`BB ${row.sma20 === undefined ? '' : format(row.sma20) + ' · '}${format(row.lower)} – ${format(row.upper)}`, 'ema-fast']);
      }
      if (enabled.has('vwap')) line('vwap', [referenceOnly ? uiText('VWAP ต้องใช้ข้อมูล Volume', "VWAP requires volume data.") : !intraday ? uiText('VWAP ใช้ช่วงเวลาต่ำกว่า 1 วัน', "VWAP is available on intraday timeframes.")
        : row.vwap === undefined ? uiText('VWAP รอแท่งตั้งแต่ 00:00 UTC', "VWAP is waiting for candles from 00:00 UTC.") : `VWAP ${format(row.vwap)}${row.vwapLower === undefined || row.vwapUpper === undefined ? '' : ` · ${format(row.vwapLower)} – ${format(row.vwapUpper)}`}`]);
      if (enabled.has('macd')) line('macd', [row.macd === undefined ? uiText('MACD รอครบ 26 แท่ง', "MACD is waiting for 26 candles.")
        : `MACD ${format(row.macd)} · Signal ${row.signal === undefined ? '–' : format(row.signal)}`, 'ema-fast']);
      if (enabled.has('cdc')) {
        line('cdc', [`CDC ${settings.fast}/${settings.slow} · ${row.zone ? zones[row.zone].name : uiText('เส้นแตะกัน', "Lines touching")}`],
          ...(cdcMarkers.checked ? [[uiText('ซื้อ', "Buy"), 'cdc-key cdc-buy'], [uiText('ขาย', "Sell"), 'cdc-key cdc-sell']] as [string, string][] : []));
      }
    }
    const current = Array.from(legend.children);
    if (current.length !== lines.length || lines.some((node, index) => current[index] !== node)) legend.replaceChildren(...lines);
    legend.hidden = !lines.length;
  }

  function paintMarkers() {
    const markers: SeriesMarker<Time>[] = [];
    if (enabled.has('cdc') && cdcMarkers.checked) {
      const latestClosed = confirmLatest || referenceOnly || history.at(-1)?.closed;
      const end = latestClosed ? rows.length : rows.length - 1;
      // A full 500-bar page usually starts mid-history, where both EMAs are still settling. TradingView
      // computes from the listing, so hide signals until the EMAs have converged (about 4× the slow period).
      // A shorter page is the whole history and needs no warm-up.
      const warmUp = history.length >= fullPage ? settings.slow * 4 : 0;
      for (let i = warmUp; i < end; i++) {
        const { time, cdcSignal } = rows[i];
        if (!cdcSignal) continue;
        const buy = cdcSignal === 'buy';
        markers.push({
          time,
          position: buy ? 'belowBar' : 'aboveBar',
          color: buy ? '#12aa67' : chartColors.down,
          shape: 'circle',
        });
      }
    }
    showMarkers(markers);
  }

  // TradingView's four MACD colors: strong when the bar moves away from zero, pale when it moves back.
  function hist(row: StudyRow, previous?: StudyRow) {
    const value = row.histogram;
    if (value === undefined) return undefined;
    const rising = previous?.histogram !== undefined && value > previous.histogram;
    const color = value >= 0 ? (rising || previous?.histogram === undefined ? '#26a69a' : '#b2dfdb')
      : (rising ? '#ffcdd2' : '#ff5252');
    return { time: row.time, value, color };
  }
  const histData = () => rows.flatMap((row, index) => hist(row, rows[index - 1]) ?? []);
  function assign(line: Line) {
    line.series.setData(rows.flatMap((row) => {
      const value = row[line.field];
      return value === undefined || (line.field.startsWith('vwap') && !intraday)
        ? [] : [{ time: row.time, value }];
    }));
  }
  /** Fixed timeframe needs Binance candles; other markets fall back to the chart timeframe. */
  function fixedMode() {
    return enabled.has('cdc') && binance && !referenceOnly ? settings.timeframe : undefined;
  }
  function effectiveSettings(): CdcSettings {
    const timeframe = fixedMode();
    return { ...settings, source: referenceOnly ? 'close' : settings.source, timeframe };
  }
  // CDC V3 reads ema(src)[1] from the fixed timeframe with lookahead on: each chart bar uses the EMAs
  // of the higher-timeframe bar before the one it falls in, so values never repaint.
  function fixedAt(time: number) {
    const timeframe = fixedMode();
    if (!timeframe) return undefined;
    if (!fixedBars.length) {
      if (!fixedRequest && Date.now() - fixedLoadedAt > 60_000) void loadFixed();
      return undefined;
    }
    let low = 0;
    let high = fixedBars.length - 1;
    if (time < fixedBars[0].time) return undefined;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (fixedBars[middle].time <= time) low = middle;
      else high = middle - 1;
    }
    if (low === fixedBars.length - 1 && time >= fixedBars[low].time + intervals[timeframe].seconds
      && Date.now() - fixedLoadedAt > 60_000) void loadFixed(true);
    const { fast, slow } = fixedBars[low - 1] ?? {};
    return fast === undefined || slow === undefined ? undefined : { fast, slow };
  }
  async function loadFixed(force = false) {
    const timeframe = fixedMode();
    const key = timeframe ? `${symbol}|${timeframe}|${settings.source}|${settings.fast}|${settings.slow}` : '';
    if (!timeframe) { fixedRequest?.abort(); fixedBars = []; fixedKey = ''; return; }
    if (key === fixedKey && !force) return;
    if (fixedRequest && key === fixedKey) return;
    fixedRequest?.abort();
    const request = new AbortController();
    fixedRequest = request;
    // EMAs from another symbol or other periods must not colour this chart while the new ones load.
    if (key !== fixedKey) fixedBars = [];
    fixedKey = key;
    try {
      const rows: unknown = await fetchKlines(new URLSearchParams({ symbol, interval: timeframe, limit: '500' }),
        AbortSignal.any([request.signal, AbortSignal.timeout(9_000)]));
      if (fixedRequest !== request) return;
      if (!Array.isArray(rows)) throw new Error('Missing fixed timeframe candles');
      const candles = rows.flatMap((row) => Array.isArray(row) ? parseCandle(row) ?? [] : []);
      const pick = (candle: Candle) => settings.source === 'ohlc4' ? (candle.open + candle.high + candle.low + candle.close) / 4
        : settings.source === 'hl2' ? (candle.high + candle.low) / 2 : candle.close;
      const ema = (period: number) => {
        let value: number | undefined;
        let sum = 0;
        return candles.map((candle, index) => {
          const price = pick(candle);
          if (value !== undefined) value += (price - value) * 2 / (period + 1);
          else {
            sum += price;
            if (index + 1 === period) value = sum / period;
          }
          return value;
        });
      };
      const fast = ema(settings.fast);
      const slow = ema(settings.slow);
      fixedLoadedAt = Date.now();
      fixedBars = candles.map((candle, index) => ({ time: candle.time, fast: fast[index], slow: slow[index] }));
      loadRows(history);
      redrawPrice();
    } catch {
      // Forget the key so the next redraw or setting change tries again, at most once a minute.
      if (fixedRequest === request) {
        fixedKey = '';
        fixedLoadedAt = Date.now();
      }
    } finally {
      if (fixedRequest === request) fixedRequest = undefined;
    }
  }
  function nextRow(candle: Candle, index: number) {
    return studyRow(candle, rows, index, effectiveSettings(), fixedAt(candle.time));
  }
  function loadRows(candles: readonly Candle[]) {
    history = [...candles];
    rows = [];
    if (!candles.length) selected = undefined;
    candles.forEach((candle, index) => rows.push(nextRow(candle, index)));
    // CDC V3 draws step lines in fixed timeframe mode.
    const lineType = fixedMode() ? LineType.WithSteps : LineType.Simple;
    enabled.get('cdc')?.forEach(({ series }) => series.applyOptions({ lineType }));
    byTime = new Map(rows.map((row) => [row.time, row]));
    for (const lines of enabled.values()) lines.forEach(assign);
    histogram?.setData(histData());
    paintLegend();
    if (enabled.has('cdc')) paintMarkers();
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
        histogram.setData(histData());
      }
      const lines = groups[study].map(([field, color]) => ({
        field, color, series: chart.addSeries(LineSeries, { ...common, color, lineWidth: 1 }, pane),
      }));
      enabled.set(study, lines);
      if (study === 'bands') {
        // The fill redraws with the chart, so live updates need no extra call.
        const bandFill = new BandFill('rgba(33, 150, 243, 0.08)', { points: () => rows.flatMap(({ time, upper, lower }) =>
          upper === undefined || lower === undefined ? [] : [{ time, upper, lower }]) });
        lines[0].series.attachPrimitive(bandFill);
      }
      if (study === 'vwap') {
        // Each UTC day is filled on its own, because VWAP restarts at 00:00 UTC.
        lines[0].series.attachPrimitive(new BandFill('rgba(76, 175, 80, 0.08)', { points: () => !intraday || referenceOnly ? []
          : rows.flatMap(({ time, day, vwapUpper, vwapLower }) =>
            vwapUpper === undefined || vwapLower === undefined ? [] : [{ time, upper: vwapUpper, lower: vwapLower, group: day }]) }));
      }
      lines.forEach(assign);
      if (study === 'macd') balanceStudyPanes(chart, pane);
    }
    cdcSettings.hidden = !enabled.has('cdc');
    paintLegend();
    if (study === 'cdc') { void loadFixed(); loadRows(history); redrawPrice(); }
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
  for (const field of [cdcFast, cdcSlow, cdcSource, cdcSmoothing, cdcTimeframe]) field.addEventListener('change', () => {
    const value: CdcSettings = { fast: Number(cdcFast.value), slow: Number(cdcSlow.value), source: cdcSource.value as CdcSettings['source'],
      smoothing: Number(cdcSmoothing.value) };
    if (cdcTimeframe.value) value.timeframe = cdcTimeframe.value as CdcSettings['timeframe'];
    if (!validCdcSettings(value)) {
      error.textContent = uiText('EMA เร็วต้องต่ำกว่า EMA ช้า และอยู่ในช่วงที่กำหนด', "Fast EMA must be below slow EMA and both must be within their allowed ranges.");
      return;
    }
    error.textContent = '';
    settings = value;
    loadRows(history);
    redrawPrice();
    void loadFixed();
  });
  cdcMarkers.addEventListener('change', () => { paintMarkers(); paintLegend(); });
  chart.subscribeCrosshairMove(({ time }) => {
    if (enabled.size) {
      selected = time;
      paintLegend();
    }
  });
  return {
    restore() { for (const study of saved) setEnabled(study, true); },
    setup(): StudySetup {
      return {
        ema: basic[0].button.getAttribute('aria-pressed') === 'true',
        rsi: basic[1].button.getAttribute('aria-pressed') === 'true',
        settings: { ...settings }, enabled: studies.filter((study) => enabled.has(study)), markers: cdcMarkers.checked,
      };
    },
    applySetup(value: StudySetup) {
      settings = { ...value.settings };
      showCdcSettings();
      error.textContent = '';
      cdcMarkers.checked = value.markers;
      for (const [index, { button, input }] of basic.entries()) {
        input.checked = index === 0 ? value.ema : value.rsi;
        if (input.checked !== (button.getAttribute('aria-pressed') === 'true')) button.click();
      }
      for (const study of studies) {
        const active = value.enabled.includes(study);
        document.querySelector<HTMLInputElement>(`#study-${study}`)!.checked = active;
        setEnabled(study, active);
      }
      loadRows(history);
      redrawPrice();
      void loadFixed();
    },
    setInterval(seconds: number, referenceRates = false, market = '', binanceBars = false) {
      intraday = seconds < 86_400;
      referenceOnly = referenceRates;
      symbol = market;
      binance = binanceBars;
      void loadFixed();
    },
    setData(candles: readonly Candle[], latestIsFinal = false) {
      confirmLatest = latestIsFinal;
      loadRows(candles);
    },
    update(candle: Candle, latestIsFinal = false) {
      confirmLatest = latestIsFinal;
      const same = history.at(-1)?.time === candle.time;
      const index = same ? history.length - 1 : history.length;
      history[index] = candle;
      const row = nextRow(candle, index);
      rows[index] = row;
      byTime.set(row.time, row);
      for (const lines of enabled.values()) for (const { field, series } of lines) {
        const value = row[field];
        if (value !== undefined && (!field.startsWith('vwap') || intraday)) series.update({ time: row.time, value });
      }
      const bar = hist(row, rows[index - 1]);
      if (bar) histogram?.update(bar);
      if (enabled.size) paintLegend();
      if (enabled.has('cdc') && (!same || latestIsFinal || candle.closed)) paintMarkers();
    },
    barColor(time: Time) {
      if (!enabled.has('cdc')) return;
      const zone = byTime.get(time)?.zone;
      return zone ? zones[zone].color : undefined;
    },
  };
}

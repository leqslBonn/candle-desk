import { dateLocale, uiText } from './language';
import type { IChartApi, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive } from 'lightweight-charts';
import type { Candle } from './binance';
import { hasBinanceBars, type Market } from './markets';
import { intervals, type Interval } from './timeframes';
import { candleEnd, finerVolumeInterval, loadVolumeBars } from './volume-profile-data';
import { buildVolumeProfile, defaultVolumeProfile, validVolumeProfile, type Profile, type VolumeProfileSettings } from './volume-profile';

const key = 'candle-desk.volume-profile.v1';
const refreshMs = 20_000;
const date = new Intl.DateTimeFormat(dateLocale, { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
const quantity = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

export function bindVolumeProfile(chart: IChartApi, series: ISeriesApi<'Candlestick'>,
  current: () => { market: Market; interval: Interval; bars: readonly Candle[]; replay: boolean },
  format: (price: number) => string) {
  const toggle = document.querySelector<HTMLInputElement>('#study-vp')!;
  const settings = document.getElementById('volume-profile-settings')!;
  const rowsInput = document.querySelector<HTMLInputElement>('#vp-rows')!;
  const valueInput = document.querySelector<HTMLInputElement>('#vp-value-area')!;
  const widthInput = document.querySelector<HTMLInputElement>('#vp-width')!;
  const linesInput = document.querySelector<HTMLInputElement>('#vp-lines')!;
  const legend = document.getElementById('volume-profile-legend')!;
  const levels = document.getElementById('vp-levels')!;
  const source = document.getElementById('vp-source')!;
  const hover = document.getElementById('vp-hover')!;
  let enabled = false;
  let config = defaultVolumeProfile;
  let profile: Profile | undefined;
  let frame: number | undefined;
  let plotWidth = 0;
  let desired = '';
  let fetchTimer: ReturnType<typeof setTimeout> | undefined;
  let queued = '';
  let active: { key: string; controller: AbortController } | undefined;
  let cached: { key: string; at: number; bars: Candle[] } | undefined;
  let failed: { key: string; at: number } | undefined;
  let requestUpdate = () => {};

  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (validVolumeProfile(saved?.settings)) config = saved.settings;
    enabled = saved?.enabled === true;
  } catch { /* Use the default view. */ }

  const pane: IPrimitivePaneView = {
    zOrder: () => 'normal',
    renderer: () => ({
      draw(target) {
        if (!profile) return;
        const { rows, valueHigh, valueLow, peak, peakVolume } = profile;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          plotWidth = mediaSize.width;
          const right = mediaSize.width - 2;
          const width = mediaSize.width * config.width / 100;
          context.save();
          for (const [index, row] of rows.entries()) {
            if (row.up + row.down <= 0) continue;
            const first = series.priceToCoordinate(row.low);
            const last = series.priceToCoordinate(row.high);
            if (first === null || last === null) continue;
            const top = Math.min(first, last);
            const bottom = Math.max(first, last);
            if (top > mediaSize.height || bottom < 0) continue;
            const height = Math.max(0.9, bottom - top - 1);
            const up = width * row.up / peakVolume;
            const down = width * row.down / peakVolume;
            const inArea = index >= valueLow && index <= valueHigh;
            context.fillStyle = inArea ? '#22cbb5c7' : '#22cbb568';
            if (up > 0) context.fillRect(right - down - up, top, up, height);
            context.fillStyle = inArea ? '#b98cface' : '#b98cfa68';
            if (down > 0) context.fillRect(right - down, top, down, height);
          }
          if (config.levels) {
            const peakRow = rows[peak];
            const mark = (price: number, color: string, dash: number[]) => {
              const y = series.priceToCoordinate(price);
              if (y === null || y < 0 || y > mediaSize.height) return;
              context.beginPath();
              context.setLineDash(dash);
              context.strokeStyle = color;
              context.lineWidth = 1;
              context.moveTo(0, y);
              context.lineTo(right, y);
              context.stroke();
            };
            mark(rows[valueHigh].high, '#26baa688', [4, 4]);
            mark(rows[valueLow].low, '#26baa688', [4, 4]);
            mark((peakRow.low + peakRow.high) / 2, '#ffba59', []);
          }
          context.restore();
        });
      },
    }),
  };
  const primitive: ISeriesPrimitive = {
    attached: ({ requestUpdate: update }) => { requestUpdate = update; },
    paneViews: () => [pane],
  };
  series.attachPrimitive(primitive);

  function paintSettings(supported: boolean) {
    toggle.checked = enabled && supported;
    toggle.disabled = !supported;
    settings.hidden = !enabled || !supported;
    rowsInput.value = String(config.rows);
    valueInput.value = String(config.valueArea);
    widthInput.value = String(config.width);
    linesInput.checked = config.levels;
  }

  function cancelLoad() {
    clearTimeout(fetchTimer);
    queued = '';
    active?.controller.abort();
    active = undefined;
  }

  function scheduleLoad(request: { key: string; symbol: string; interval: Interval; from: number; to: number }) {
    if (active?.key === request.key || queued === request.key) return;
    cancelLoad();
    queued = request.key;
    fetchTimer = setTimeout(async () => {
      queued = '';
      const controller = new AbortController();
      active = { key: request.key, controller };
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const bars = await loadVolumeBars(request.symbol, request.interval, request.from, request.to, controller.signal);
        if (desired !== request.key || active?.controller !== controller) return;
        cached = { key: request.key, bars, at: Date.now() };
        failed = undefined;
      } catch {
        if (desired === request.key && active?.controller === controller) failed = { key: request.key, at: Date.now() };
      } finally {
        clearTimeout(timeout);
        if (active?.controller === controller) {
          active = undefined;
          refresh();
        }
      }
    }, 240);
  }

  function paint() {
    const state = current();
    const supported = hasBinanceBars(state.market);
    legend.hidden = !enabled || !supported;
    const range = chart.timeScale().getVisibleRange();
    const from = range?.from;
    const to = range?.to;
    const visible = !legend.hidden && typeof from === 'number' && typeof to === 'number'
      ? state.bars.filter((bar) => bar.time >= from && bar.time <= to) : [];
    if (!visible.length) {
      desired = '';
      cancelLoad();
      profile = undefined;
      source.textContent = uiText('รอแท่งเทียนในช่วงที่มองเห็น', "Waiting for candles in the visible range");
      levels.textContent = '';
      hover.textContent = '';
      requestUpdate();
      return;
    }

    const first = visible[0].time;
    const last = visible.at(-1)!.time;
    const end = candleEnd(last, state.interval);
    const now = Date.now();
    const live = !state.replay && end > now / 1_000;
    const cutoff = Math.min(end, now / 1_000);
    const fine = finerVolumeInterval(state.interval, first, cutoff);
    desired = fine ? [state.market.symbol, fine, first, end, live].join(':') : '';
    if ((queued && queued !== desired) || (active && active.key !== desired)) cancelLoad();
    const match = desired && cached?.key === desired ? cached : undefined;
    const available = match?.bars ?? visible;
    const resolution = match && fine ? fine : state.interval;
    if (fine && cutoff > first && navigator.onLine && (!match || (live && now - match.at >= refreshMs))
      && !(failed?.key === desired && now - failed.at < refreshMs)) {
      scheduleLoad({ key: desired, symbol: state.market.symbol, interval: fine, from: first, to: cutoff });
    }
    profile = buildVolumeProfile(available, state.market.tick, config);
    const span = `${date.format(first * 1_000)} – ${date.format(last * 1_000)}`;
    source.textContent = uiText(`${span} · แท่ง ${intervals[resolution].label} · วอลุ่มตามระดับราคาโดยประมาณ`, `${span} · ${intervals[resolution].label} candles · Estimated volume by price`);
    if (profile && config.levels) {
      const { rows, peak, valueLow, valueHigh } = profile;
      levels.textContent = `POC ${format((rows[peak].low + rows[peak].high) / 2)} · VAH ${format(rows[valueHigh].high)} · VAL ${format(rows[valueLow].low)}`;
    } else levels.textContent = '';
    hover.textContent = '';
    requestUpdate();
  }

  function refresh() {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      paint();
    });
  }

  function apply(value?: VolumeProfileSettings, inactiveSettings = config) {
    enabled = value !== undefined;
    config = { ...(value ?? inactiveSettings) };
    paintSettings(hasBinanceBars(current().market));
    refresh();
  }

  toggle.addEventListener('change', () => apply(toggle.checked ? config : undefined));
  for (const input of [rowsInput, valueInput, widthInput, linesInput]) {
    input.addEventListener('change', () => {
      const next = {
        rows: rowsInput.valueAsNumber, valueArea: valueInput.valueAsNumber,
        width: widthInput.valueAsNumber, levels: linesInput.checked,
      };
      if (validVolumeProfile(next)) apply(next);
      else paintSettings(hasBinanceBars(current().market));
    });
  }
  chart.timeScale().subscribeVisibleTimeRangeChange(refresh);
  chart.subscribeCrosshairMove(({ point, paneIndex }) => {
    if (!profile || !point || (paneIndex !== undefined && paneIndex !== 0) || point.x < plotWidth * (1 - config.width / 100)) {
      if (hover.textContent) hover.textContent = '';
      return;
    }
    const price = series.coordinateToPrice(point.y);
    const row = price === null ? undefined : profile.rows.find((item) => price >= item.low && price <= item.high);
    const text = row && row.up + row.down > 0
      ? uiText(`${format(row.low)}–${format(row.high)} · ขึ้น ${quantity.format(row.up)} · ลง ${quantity.format(row.down)}`, `${format(row.low)}–${format(row.high)} · Up ${quantity.format(row.up)} · Down ${quantity.format(row.down)}`) : '';
    if (hover.textContent !== text) hover.textContent = text;
  });
  window.addEventListener('online', () => { failed = undefined; refresh(); });

  return {
    setup: () => enabled ? { ...config } : undefined,
    settings: () => ({ ...config }),
    apply,
    refresh() { if (enabled) refresh(); },
    setMarket(market: Market) {
      paintSettings(hasBinanceBars(market));
      if (enabled) refresh();
    },
  };
}

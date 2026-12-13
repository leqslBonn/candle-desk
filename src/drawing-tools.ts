import { uiText } from './language';
import type { IChartApi, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, Logical, UTCTimestamp } from 'lightweight-charts';
import { distance, distanceToSegment, drawingColor, drawingNames as names, makeShape, type PlotPoint } from './drawing-geometry';
import { anchorCount, drawingNamespace, isDrawing, isDrawingStyle, type Anchor, type Drawing, type DrawingKind, type DrawingStyle } from './state-schema';
import type { DeskState } from './state-store';
import type { Candle, Interval } from './binance';
import { bindDrawingPanel } from './drawing-panel';

type Mode = DrawingKind | 'cursor';
type ShapeEdit = { before?: Drawing; after?: Drawing; key?: string };
type Edit = ShapeEdit | { style: { before: DrawingStyle; after: DrawingStyle; key: string } };
interface Drag { pointer: number; start: PlotPoint; original: Drawing; handle: number; draft: Drawing }
const magnetKey = 'candle-desk.draw-magnet.v1';
const magnetRadius = 14;

export function bindDrawingTools(chart: IChartApi, series: ISeriesApi<'Candlestick'>, plot: HTMLElement, state: DeskState) {
  const timeScale = chart.timeScale();
  const toolbar = document.getElementById('drawing-tools')!;
  const buttons = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('[data-draw]'));
  const help = document.getElementById('drawing-help')!;
  const undoButton = document.querySelector<HTMLButtonElement>('#draw-undo')!;
  const redoButton = document.querySelector<HTMLButtonElement>('#draw-redo')!;
  const deleteButton = document.querySelector<HTMLButtonElement>('#draw-delete')!;
  const cancelButton = document.querySelector<HTMLButtonElement>('#draw-cancel')!;
  const magnetButton = document.querySelector<HTMLButtonElement>('#draw-magnet')!;
  let magnet = false;
  try { magnet = localStorage.getItem(magnetKey) === 'true'; } catch { /* Optional browser preference. */ }
  let mode: Mode = 'cursor';
  let draft: Anchor[] = [];
  let hover: Anchor | undefined;
  let selectionLocked = false;
  let cutoff: number | undefined;
  let selected: string | undefined;
  let drag: Drag | undefined;
  let tap: { pointer: number; start: PlotPoint } | undefined;
  let bars: readonly Candle[] = [];
  let drawings: Drawing[] = [];
  let styles = new Map<string, DrawingStyle>();
  let locations = new Map<string, string>();
  let symbol = '';
  let scope = '';
  let step = 3_600;
  let yearly = false;
  let height = 0;
  let undo: Edit[] = [];
  let redo: Edit[] = [];
  let workspaceOwner = state.owner;
  let requestUpdate = () => {};

  function xForTime(time: number) {
    const direct = timeScale.timeToCoordinate(time as UTCTimestamp);
    if (direct !== null) return direct;
    const oldest = bars[0];
    const newest = bars.at(-1);
    if (!oldest || !newest) return null;
    const difference = (base: number) => yearly
      ? new Date(time * 1_000).getUTCFullYear() - new Date(base * 1_000).getUTCFullYear()
      : (time - base) / step;
    if (time < oldest.time) return timeScale.logicalToCoordinate(difference(oldest.time) as Logical);
    if (time > newest.time) {
      return timeScale.logicalToCoordinate((bars.length - 1 + difference(newest.time)) as Logical);
    }
    let left = 0;
    let right = bars.length - 1;
    while (right - left > 1) {
      const middle = Math.floor((left + right) / 2);
      if (bars[middle].time <= time) left = middle;
      else right = middle;
    }
    const gap = bars[right].time - bars[left].time;
    return timeScale.logicalToCoordinate((left + (gap ? (time - bars[left].time) / gap : 0)) as Logical);
  }

  function project(anchors: Anchor[]) {
    const points: PlotPoint[] = [];
    for (const anchor of anchors) {
      const x = xForTime(anchor.time);
      const y = series.priceToCoordinate(anchor.price);
      if (x === null || y === null) return [];
      points.push({ x, y });
    }
    return points;
  }

  function snapPrice(point: PlotPoint, candle: Candle, price: number) {
    let best = magnetRadius;
    for (const value of [candle.open, candle.high, candle.low, candle.close]) {
      const y = series.priceToCoordinate(value);
      if (y === null) continue;
      const distance = Math.abs(point.y - y);
      if (distance <= best) { price = value; best = distance; }
    }
    return price;
  }

  function anchorAt(point: PlotPoint, snap = false): Anchor | undefined {
    const logical = timeScale.coordinateToLogical(point.x);
    const price = series.coordinateToPrice(point.y);
    const oldest = bars[0];
    const newest = bars.at(-1);
    if (logical === null || price === null || !oldest || !newest) return;
    const index = Math.round(logical);
    const candle = bars[index];
    const base = index < 0 ? oldest.time : newest.time;
    const offset = index < 0 ? index : index - bars.length + 1;
    const time = candle?.time ?? (yearly
      ? Date.UTC(new Date(base * 1_000).getUTCFullYear() + offset, 0, 1) / 1_000
      : base + offset * step);
    const anchoredPrice = magnet && snap && candle ? snapPrice(point, candle, price) : price;
    return time > 0 && anchoredPrice > 0 && (cutoff === undefined || time <= cutoff)
      ? { time, price: anchoredPrice } : undefined;
  }

  function shapeFor(kind: DrawingKind, anchors: Anchor[], points: PlotPoint[], size: { width: number; height: number }, levels?: number[]) {
    const [a, b = a, c = b] = anchors;
    const fibPrice = (ratio: number) => kind === 'extension' ? c.price + (b.price - a.price) * ratio : b.price + (a.price - b.price) * ratio;
    const fib = kind === 'fibonacci' || kind === 'extension';
    const marks = fib
      ? (ratio: number) => {
        const price = fibPrice(ratio);
        return price > 0 ? series.priceToCoordinate(price) : null;
      } : undefined;
    const priceLabel = fib ? (ratio: number) => series.priceFormatter().format(fibPrice(ratio)) : undefined;
    const measurement = kind === 'measure' ? uiText(`${((b.price / a.price - 1) * 100).toFixed(2)}% · ${Math.round(Math.abs(b.time - a.time) / step)} แท่ง`, `${((b.price / a.price - 1) * 100).toFixed(2)}% · ${Math.round(Math.abs(b.time - a.time) / step)} bars`)
      : undefined;
    return makeShape(kind, points, size, marks, measurement, levels, priceLabel);
  }

  const pane: IPrimitivePaneView = {
    zOrder: () => 'top',
    renderer: () => ({
      draw(target) {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          height = mediaSize.height;
          if (!bars.length) return;
          const paint = (kind: DrawingKind, anchors: Anchor[], active: boolean, preview = false, style?: DrawingStyle) => {
            const points = project(anchors);
            if (!points.length) return;
            const shape = shapeFor(kind, anchors, points, mediaSize, style?.levels);
            const color = style?.color ?? drawingColor(kind);
            context.save();
            context.strokeStyle = color;
            context.fillStyle = color;
            context.lineWidth = (style?.width ?? 1.5) + (active ? 0.5 : 0);
            if (shape.fill) {
              const { x, y, width, height: boxHeight } = shape.fill;
              context.globalAlpha = 0.13;
              context.fillRect(x, y, width, boxHeight);
              context.globalAlpha = 1;
            }
            const pattern = style?.pattern ?? (kind === 'horizontal' || kind === 'vertical' ? 'dash' : 'solid');
            if (preview || pattern === 'dash') context.setLineDash([5, 4]);
            else if (pattern === 'dot') context.setLineDash([2, 3]);
            context.beginPath();
            for (const [from, to] of shape.segments) {
              context.moveTo(from.x, from.y);
              context.lineTo(to.x, to.y);
            }
            context.stroke();
            context.setLineDash([]);
            context.font = '12px system-ui, sans-serif';
            context.textBaseline = 'bottom';
            for (const { point, text } of shape.labels ?? []) {
              context.fillText(text, Math.min(point.x, mediaSize.width - 35), point.y - 2);
            }
            if ((active && !style?.locked) || preview) {
              for (const point of points) {
                context.beginPath();
                context.arc(point.x, point.y, 4.5, 0, Math.PI * 2);
                context.fillStyle = '#142229';
                context.fill();
                context.stroke();
              }
            }
            context.restore();
          };
          for (const drawing of drawings) {
            const style = styles.get(drawing.id);
            if (style?.hidden) continue;
            const value = drag?.original.id === drawing.id ? drag.draft : drawing;
            paint(value.kind, value.anchors, value.id === selected, false, style);
          }
          if (mode !== 'cursor' && (draft.length || hover)) {
            paint(mode, hover && draft.length < anchorCount(mode) ? [...draft, hover] : draft, false, true);
          }
        });
      },
    }),
  };
  const primitive: ISeriesPrimitive = {
    attached: ({ requestUpdate: update }) => { requestUpdate = update; },
    paneViews: () => [pane],
  };
  series.attachPrimitive(primitive);

  const panel = bindDrawingPanel({
    name: (kind) => names[kind],
    list: () => drawings.map((drawing) => ({ drawing, style: styles.get(drawing.id) })),
    selected: () => selected,
    select(id) { selected = id; redraw(); },
    update(style) {
      const location = locations.get(style.drawingId);
      if (!location) return;
      const before = styles.get(style.drawingId) ?? { drawingId: style.drawingId };
      if (JSON.stringify(before) === JSON.stringify(style)) return;
      const key = styleLocation(location);
      undo.push({ style: { before, after: style, key } });
      redo = [];
      setStyle(key, style);
    },
  });

  function redraw() {
    magnetButton.setAttribute('aria-pressed', String(magnet));
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.draw === mode));
      button.disabled = button.dataset.draw !== 'cursor' && (!bars.length || selectionLocked);
    }
    undoButton.disabled = !undo.length;
    redoButton.disabled = !redo.length;
    deleteButton.disabled = !selected;
    cancelButton.hidden = mode === 'cursor';
    plot.classList.toggle('is-drawing', mode !== 'cursor');
    const style = selected ? styles.get(selected) : undefined;
    plot.classList.toggle('is-editing', Boolean(selected) && mode === 'cursor' && !style?.locked && !style?.hidden);
    help.textContent = selected && mode === 'cursor' ? style?.hidden ? uiText('ซ่อนเส้นอยู่', "Drawing is hidden") : style?.locked ? uiText('ล็อกเส้นอยู่', "Drawing is locked") : uiText('ลากจุดหรือเส้นเพื่อแก้ไข', "Drag a point or the line to edit")
      : mode === 'cursor' ? '' : `${names[mode]} · ${anchorCount(mode) === 1 ? uiText('แตะกราฟเพื่อวางเส้น', "Tap the chart to place the line")
        : [uiText('เลือกจุดแรก', "Choose the first point"), uiText('เลือกจุดที่สอง', "Choose the second point"), uiText('เลือกจุดที่สาม', "Choose the third point")][draft.length]}`;
    panel.refresh();
    requestUpdate();
  }

  function refresh() {
    if (workspaceOwner !== state.owner) {
      workspaceOwner = state.owner;
      selected = drag = undefined;
      undo = [];
      redo = [];
      switchMode('cursor');
    }
    const items = state.items();
    drawings = [];
    styles = new Map();
    locations = new Map();
    for (const [key, value] of Object.entries(items)) {
      if (!symbol || !isDrawing(value)) continue;
      const prefix = drawingNamespace(value.kind);
      if (!key.startsWith(`${prefix}:${symbol}:`)
        || (cutoff !== undefined && value.anchors.some(({ time }) => time > cutoff!))) continue;
      const stored = items[styleLocation(key)];
      const style = stored && isDrawingStyle(stored) ? stored : undefined;
      if (!style?.shared && !key.startsWith(`${prefix}:${scope}`)) continue;
      drawings.push(value);
      locations.set(value.id, key);
      if (style) styles.set(value.id, style);
    }
    if (!drawings.some(({ id }) => id === selected)) selected = undefined;
    if (drag) {
      const style = styles.get(drag.original.id);
      const record = drawings.find(({ id }) => id === drag?.original.id);
      if (!record || style?.locked || style?.hidden || JSON.stringify(record) !== JSON.stringify(drag.original)) drag = undefined;
    }
    redraw();
  }

  function switchMode(next: Mode) {
    mode = next;
    tap = undefined;
    draft = [];
    hover = undefined;
    redraw();
  }

  function styleLocation(drawing: string) {
    return `drawing-style:${drawing.slice(drawing.indexOf(':') + 1)}`;
  }

  function setStyle(key: string, style: DrawingStyle) {
    state.write(key, Object.keys(style).length > 1 ? style : null);
  }

  function commit(edit: ShapeEdit) {
    const value = edit.after ?? edit.before!;
    const key = locations.get(value.id) ?? `${drawingNamespace(value.kind)}:${scope}${value.id}`;
    undo.push({ ...edit, key });
    redo = [];
    selected = edit.after?.id;
    state.write(key, edit.after ?? null);
  }

  function historyStep(from: Edit[], to: Edit[], backwards: boolean) {
    const edit = from.pop();
    if (!edit) return;
    switchMode('cursor');
    to.push(edit);
    if ('style' in edit) {
      const next = backwards ? edit.style.before : edit.style.after;
      selected = next.drawingId;
      setStyle(edit.style.key, next);
      return;
    }
    const next = backwards ? edit.before : edit.after;
    selected = next?.id;
    state.write(edit.key!, next ?? null);
  }

  function remove() {
    const drawing = drawings.find(({ id }) => id === selected);
    if (drawing) commit({ before: drawing });
  }

  function hit(point: PlotPoint) {
    const size = { width: timeScale.width(), height };
    for (const drawing of [...drawings].reverse()) {
      const style = styles.get(drawing.id);
      if (style?.hidden) continue;
      const anchors = project(drawing.anchors);
      if (anchors.length && shapeFor(drawing.kind, drawing.anchors, anchors, size, style?.levels).segments
        .some((segment) => distanceToSegment(point, segment) <= 10)) return drawing;
    }
  }

  function place(point: PlotPoint) {
    if (mode === 'cursor') return;
    const anchor = anchorAt(point, true);
    if (!anchor) return;
    const prior = draft.at(-1);
    if (prior && prior.time === anchor.time && prior.price === anchor.price) return;
    draft.push(anchor);
    if (draft.length < anchorCount(mode)) {
      hover = anchor;
      redraw();
      return;
    }
    const drawing: Drawing = { id: crypto.randomUUID(), kind: mode, anchors: draft };
    switchMode('cursor');
    commit({ after: drawing });
  }

  chart.subscribeClick(({ point, paneIndex }) => {
    if (selectionLocked || mode !== 'cursor' || !point || !bars.length || (paneIndex !== undefined && paneIndex !== 0)) return;
    selected = hit(point)?.id;
    redraw();
  });
  chart.subscribeCrosshairMove(({ point, paneIndex }) => {
    if (mode === 'cursor') return;
    hover = point && (paneIndex === undefined || paneIndex === 0) ? anchorAt(point, true) : undefined;
    requestUpdate();
  });

  function plotPoint(event: PointerEvent): PlotPoint {
    const box = plot.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function insidePlot(point: PlotPoint) {
    return point.x >= 0 && point.x < timeScale.width() && point.y >= 0 && point.y < height;
  }

  plot.addEventListener('pointerdown', (event) => {
    if (selectionLocked) return;
    const point = plotPoint(event);
    if (mode !== 'cursor') {
      tap = event.isPrimary && event.button === 0 && insidePlot(point)
        ? { pointer: event.pointerId, start: point } : undefined;
      return;
    }
    if (event.button !== 0 || drag || !selected || !insidePlot(point)) return;
    const style = styles.get(selected);
    if (style?.locked || style?.hidden) return;
    const drawing = drawings.find(({ id }) => id === selected);
    if (!drawing) return;
    const handle = project(drawing.anchors).findIndex((anchor) => distance(anchor, point) <= 12);
    if (handle < 0 && hit(point)?.id !== selected) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    plot.setPointerCapture(event.pointerId);
    drag = { pointer: event.pointerId, start: point, original: drawing, handle, draft: drawing };
  }, true);
  plot.addEventListener('pointermove', (event) => {
    const current = plotPoint(event);
    if (tap?.pointer === event.pointerId && distance(tap.start, current) > 8) tap = undefined;
    if (!drag || drag.pointer !== event.pointerId) return;
    event.stopImmediatePropagation();
    if (distance(drag.start, current) < 3) return;
    const from = anchorAt(drag.start);
    const to = anchorAt(current, drag.handle >= 0);
    if (!from || !to) return;
    const { kind, anchors } = drag.original;
    const timeDelta = kind === 'horizontal' ? 0 : to.time - from.time;
    const priceDelta = kind === 'vertical' ? 0 : to.price - from.price;
    const next = anchors.map((anchor, index) => {
      if (drag!.handle === index) return {
        time: kind === 'horizontal' ? anchor.time : to.time,
        price: kind === 'vertical' ? anchor.price : to.price,
      };
      return drag!.handle >= 0 ? anchor : { time: anchor.time + timeDelta, price: anchor.price + priceDelta };
    });
    if (next.some(({ time, price }) => time <= 0 || price <= 0)) return;
    drag.draft = { ...drag.original, anchors: next };
    requestUpdate();
  }, true);
  function finishDrag(event: PointerEvent) {
    if (tap?.pointer === event.pointerId) {
      const start = tap.start;
      tap = undefined;
      const point = plotPoint(event);
      if (event.type === 'pointerup' && insidePlot(point) && distance(start, point) <= 8) place(point);
      return;
    }
    if (!drag || drag.pointer !== event.pointerId) return;
    event.stopImmediatePropagation();
    const { original, draft } = drag;
    drag = undefined;
    if (event.type === 'pointerup' && draft !== original) commit({ before: original, after: draft });
    else redraw();
  }
  plot.addEventListener('pointerup', finishDrag, true);
  plot.addEventListener('pointercancel', finishDrag, true);
  plot.addEventListener('lostpointercapture', finishDrag, true);
  plot.addEventListener('touchmove', (event) => {
    if (!drag) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, passive: false });

  for (const button of buttons) {
    const kind = button.dataset.draw as Mode;
    if (kind !== 'cursor') button.title = names[kind];
    button.addEventListener('click', () => {
      switchMode(kind === mode ? 'cursor' : kind);
      if (mode !== 'cursor' && matchMedia('(max-width: 720px)').matches
          && plot.getBoundingClientRect().bottom > (window.visualViewport?.height ?? innerHeight)) {
        toolbar.scrollIntoView({ block: 'start' });
      }
    });
  }
  undoButton.addEventListener('click', () => historyStep(undo, redo, true));
  redoButton.addEventListener('click', () => historyStep(redo, undo, false));
  deleteButton.addEventListener('click', remove);
  cancelButton.addEventListener('click', () => switchMode('cursor'));
  magnetButton.addEventListener('click', () => {
    magnet = !magnet;
    try { localStorage.setItem(magnetKey, String(magnet)); } catch { /* Keep the setting for this session. */ }
    redraw();
  });
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || (event.target instanceof Element
      && event.target.closest('dialog, input, textarea, select, [contenteditable], [role="menu"]'))) return;
    if (event.key === 'Escape') {
      selected = undefined;
      switchMode('cursor');
    } else if (event.key === 'Delete' && selected) {
      event.preventDefault();
      remove();
    } else if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
      const backwards = event.key.toLowerCase() === 'z' && !event.shiftKey;
      if ((backwards ? undo : redo).length) {
        event.preventDefault();
        if (backwards) historyStep(undo, redo, true);
        else historyStep(redo, undo, false);
      }
    }
  });
  state.subscribe(refresh);
  redraw();

  return {
    canPanPrice: () => mode === 'cursor' && !drag,
    setContext(pair: string, interval: Interval, seconds: number) {
      symbol = pair;
      scope = `${pair}:${interval}:`;
      step = seconds;
      yearly = interval === '1y';
      selected = undefined;
      drag = undefined;
      bars = [];
      cutoff = undefined;
      undo = [];
      redo = [];
      switchMode('cursor');
      refresh();
    },
    setBars(candles: readonly Candle[]) {
      bars = candles;
      redraw();
    },
    setReplaySelection(active: boolean) {
      selectionLocked = active;
      if (active) selected = undefined;
      switchMode('cursor');
    },
    setCutoff(time?: number) {
      if (cutoff === time) return;
      cutoff = time;
      refresh();
    },
  };
}

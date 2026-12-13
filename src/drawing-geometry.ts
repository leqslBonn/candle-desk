import { uiText } from './language';
import type { DrawingKind } from './state-schema';

export const drawingNames: Record<DrawingKind, string> = {
  trend: uiText('เส้นแนวโน้ม', "Trend line"), horizontal: uiText('เส้นแนวนอน', "Horizontal line"), vertical: uiText('เส้นแนวตั้ง', "Vertical line"),
  ray: uiText('เส้นรังสี', "Ray"), rectangle: uiText('กรอบราคา', "Price range box"), fibonacci: 'Fibonacci',
  channel: uiText('ช่องแนวโน้ม', "Trend channel"), extension: 'Fibonacci Extension', measure: uiText('วัดราคาและเวลา', "Measure price and time"),
};

export interface PlotPoint { x: number; y: number }
type Segment = [PlotPoint, PlotPoint];
interface PlotSize { width: number; height: number }
export interface Shape {
  segments: Segment[];
  labels?: { point: PlotPoint; text: string }[];
  fill?: { x: number; y: number; width: number; height: number };
}

// TradingView's default retracement levels, including the extensions past 1.
export const fibLevels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236];
export const extensionLevels = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
export function drawingColor(kind: DrawingKind) {
  if (kind === 'horizontal') return '#e4bb67';
  if (kind === 'fibonacci' || kind === 'extension') return '#cfabef';
  return '#79bdff';
}

export function makeShape(kind: DrawingKind, anchors: PlotPoint[], size: PlotSize,
  marks?: (ratio: number) => number | null, measurement?: string, customLevels?: readonly number[],
  priceLabel?: (ratio: number) => string): Shape {
  const [a, b = a, c = b] = anchors;
  switch (kind) {
    case 'horizontal':
      return { segments: [[{ x: 0, y: a.y }, { x: size.width, y: a.y }]] };
    case 'vertical':
      return { segments: [[{ x: a.x, y: 0 }, { x: a.x, y: size.height }]] };
    case 'trend':
      return { segments: [[a, b]] };
    case 'ray': {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx === 0 && dy === 0) return { segments: [[a, b]] };
      const borderX = dx > 0 ? size.width : 0;
      const borderY = dy > 0 ? size.height : 0;
      const t = Math.max(1, Math.min(dx === 0 ? Infinity : (borderX - a.x) / dx,
        dy === 0 ? Infinity : (borderY - a.y) / dy));
      return { segments: [[a, { x: a.x + dx * t, y: a.y + dy * t }]] };
    }
    case 'rectangle': {
      const p = { x: b.x, y: a.y };
      const q = { x: a.x, y: b.y };
      return { segments: [[a, p], [p, b], [b, q], [q, a]], fill: {
        x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y),
      } };
    }
    case 'channel': {
      const dx = b.x - a.x;
      const offset = dx ? { x: 0, y: c.y - (a.y + (b.y - a.y) * (c.x - a.x) / dx) }
        : { x: c.x - a.x, y: 0 };
      const p = { x: a.x + offset.x, y: a.y + offset.y };
      const q = { x: b.x + offset.x, y: b.y + offset.y };
      return { segments: [[a, b], [p, q], [a, p], [b, q]] };
    }
    case 'measure': {
      const corner = { x: b.x, y: a.y };
      return { segments: [[a, corner], [corner, b], [a, b]],
        labels: measurement ? [{ point: { x: Math.min(a.x, b.x) + 6, y: Math.max(15, Math.min(a.y, b.y) - 5) }, text: measurement }] : [] };
    }
    case 'fibonacci':
    case 'extension': {
      const extension = kind === 'extension';
      const left = extension ? c.x : Math.min(a.x, b.x);
      const right = extension ? Math.max(c.x + 30, a.x, b.x) : Math.max(a.x, b.x);
      const levels = (customLevels ?? (extension ? extensionLevels : fibLevels)).flatMap((ratio) => {
        const y = marks ? marks(ratio) : extension ? c.y + (b.y - a.y) * ratio : b.y + (a.y - b.y) * ratio;
        return y === null ? [] : [{ ratio, y }];
      });
      return {
        segments: levels.map(({ y }) => [{ x: left, y }, { x: right, y }]),
        labels: levels.map(({ ratio, y }) => ({
          point: { x: right + 5, y },
          text: `${(ratio * 100).toFixed(1).replace(/\.0$/, '')}%${priceLabel ? ` (${priceLabel(ratio)})` : ''}`,
        })),
      };
    }
  }
}

export function distance(first: PlotPoint, second: PlotPoint) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

export function distanceToSegment(point: PlotPoint, [from, to]: Segment) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const projection = lengthSquared
    ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared))
    : 0;
  return distance(point, { x: from.x + projection * dx, y: from.y + projection * dy });
}

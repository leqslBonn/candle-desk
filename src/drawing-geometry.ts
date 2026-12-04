import type { DrawingKind } from './state-schema';

export interface PlotPoint { x: number; y: number }
type Segment = [PlotPoint, PlotPoint];
interface PlotSize { width: number; height: number }
export interface Shape {
  segments: Segment[];
  labels?: { point: PlotPoint; text: string }[];
  fill?: { x: number; y: number; width: number; height: number };
}

const fibLevels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function makeShape(kind: DrawingKind, anchors: PlotPoint[], size: PlotSize): Shape {
  const [a, b = a] = anchors;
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
    case 'fibonacci': {
      const left = Math.min(a.x, b.x);
      const right = Math.max(a.x, b.x);
      const levels = fibLevels.map((ratio) => ({
        ratio, y: b.y + (a.y - b.y) * ratio,
      }));
      return {
        segments: levels.map(({ y }) => [{ x: left, y }, { x: right, y }]),
        labels: levels.map(({ ratio, y }) => ({
          point: { x: right + 5, y },
          text: `${(ratio * 100).toFixed(1).replace(/\.0$/, '')}%`,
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

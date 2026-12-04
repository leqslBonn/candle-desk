export const drawingKinds = ['trend', 'horizontal', 'vertical', 'ray', 'rectangle', 'fibonacci'] as const;
export type DrawingKind = typeof drawingKinds[number];
export interface Anchor { time: number; price: number }
export interface Drawing { id: string; kind: DrawingKind; anchors: Anchor[] }
export type StateValue = Drawing | true;
export interface Operation { id: string; key: string; value: StateValue | null }
export interface StateSnapshot { owner: string; items: Record<string, StateValue> }

export function anchorCount(kind: DrawingKind) {
  return kind === 'horizontal' || kind === 'vertical' ? 1 : 2;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const symbol = /^[\p{L}\p{N}]{1,30}USDT$/u;
const interval = /^(1m|5m|15m|1h|4h|1d|1w)$/;

export function validOperation(op: unknown): op is Operation {
  if (!op || typeof op !== 'object') return false;
  const { id, key, value } = op as Partial<Operation>;
  if (typeof id !== 'string' || !uuid.test(id) || typeof key !== 'string' || key.length > 112) return false;
  const [type, pair, period, drawingId, extra] = key.split(':');
  if (!pair || !symbol.test(pair)) return false;
  if (type === 'favorite') return !period && key === `favorite:${pair}` && (value === true || value === null);
  if (type !== 'drawing' || !interval.test(period ?? '') || !drawingId || !uuid.test(drawingId)
      || extra !== undefined) return false;
  if (value === null) return true;
  if (!value || value === true || value.id !== drawingId || !drawingKinds.includes(value.kind)
      || !Array.isArray(value.anchors) || value.anchors.length !== anchorCount(value.kind)) return false;
  return value.anchors.every((anchor) => anchor && Number.isSafeInteger(anchor.time)
    && anchor.time > 0 && anchor.time < 32_503_680_000
    && Number.isFinite(anchor.price) && anchor.price > 0 && anchor.price <= 1e12);
}

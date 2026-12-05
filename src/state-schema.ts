import { isInterval } from './timeframes';
import { forexMarket } from './fx-markets';

export const drawingKinds = ['trend', 'horizontal', 'vertical', 'ray', 'rectangle', 'fibonacci', 'channel', 'extension', 'measure'] as const;
export type DrawingKind = typeof drawingKinds[number];
export function drawingNamespace(kind: DrawingKind) {
  return kind === 'channel' || kind === 'extension' || kind === 'measure' ? 'drawing-v2' : 'drawing';
}
export interface Anchor { time: number; price: number }
export interface Drawing { id: string; kind: DrawingKind; anchors: Anchor[] }
export interface PriceAlert {
  id: string;
  symbol: string;
  direction: 'up' | 'down';
  price: number;
  firedAt?: number;
}
export type StateValue = Drawing | PriceAlert | true;
export interface Operation { id: string; key: string; value: StateValue | null }
export interface StateSnapshot { owner: string; items: Record<string, StateValue> }

export function anchorCount(kind: DrawingKind) {
  if (kind === 'channel' || kind === 'extension') return 3;
  return kind === 'horizontal' || kind === 'vertical' ? 1 : 2;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const symbol = /^[\p{L}\p{N}]{1,30}USDT$/u;

export function isDrawing(value: StateValue): value is Drawing {
  return typeof value === 'object' && value !== null && 'anchors' in value;
}

export function isPriceAlert(value: StateValue): value is PriceAlert {
  return typeof value === 'object' && value !== null && 'direction' in value;
}

export function validOperation(op: unknown): op is Operation {
  if (!op || typeof op !== 'object') return false;
  const { id, key, value } = op as Partial<Operation>;
  if (typeof id !== 'string' || !uuid.test(id) || typeof key !== 'string' || key.length > 112) return false;
  const [type, pair, period, drawingId, extra] = key.split(':');
  if (!pair || (!symbol.test(pair) && !forexMarket(pair))) return false;
  if (type === 'favorite') return !period && key === `favorite:${pair}` && (value === true || value === null);
  if (type === 'alert') {
    if (!symbol.test(pair)) return false;
    if (!period || !uuid.test(period) || drawingId !== undefined) return false;
    if (value === null) return true;
    return Boolean(value && isPriceAlert(value) && value.id === period && value.symbol === pair
      && (value.direction === 'up' || value.direction === 'down')
      && Number.isFinite(value.price) && value.price > 0 && value.price <= 1e12
      && (value.firedAt === undefined || (Number.isSafeInteger(value.firedAt)
        && value.firedAt > 0 && value.firedAt < 32_503_680_000_000)));
  }
  if ((type !== 'drawing' && type !== 'drawing-v2') || !isInterval(period) || !drawingId || !uuid.test(drawingId)
      || extra !== undefined) return false;
  if (value === null) return true;
  if (!value || !isDrawing(value) || value.id !== drawingId || !drawingKinds.includes(value.kind)
      || drawingNamespace(value.kind) !== type
      || !Array.isArray(value.anchors) || value.anchors.length !== anchorCount(value.kind)) return false;
  return value.anchors.every((anchor) => anchor && Number.isSafeInteger(anchor.time)
    && anchor.time > 0 && anchor.time < 32_503_680_000
    && Number.isFinite(anchor.price) && anchor.price > 0 && anchor.price <= 1e12);
}

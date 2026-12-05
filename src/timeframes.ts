export const intervals = {
  '1m': { seconds: 60, label: '1 นาที' },
  '3m': { seconds: 180, label: '3 นาที' },
  '5m': { seconds: 300, label: '5 นาที' },
  '15m': { seconds: 900, label: '15 นาที' },
  '30m': { seconds: 1_800, label: '30 นาที' },
  '1h': { seconds: 3_600, label: '1 ชม.' },
  '2h': { seconds: 7_200, label: '2 ชม.' },
  '4h': { seconds: 14_400, label: '4 ชม.' },
  '6h': { seconds: 21_600, label: '6 ชม.' },
  '8h': { seconds: 28_800, label: '8 ชม.' },
  '12h': { seconds: 43_200, label: '12 ชม.' },
  '1d': { seconds: 86_400, label: '1 วัน' },
  '3d': { seconds: 259_200, label: '3 วัน' },
  '1w': { seconds: 604_800, label: '1 สัปดาห์' },
  '1y': { seconds: 31_536_000, label: '1 ปี' },
};
export type Interval = keyof typeof intervals;
export const quickIntervals: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1y'];
export function isInterval(value: unknown): value is Interval {
  return typeof value === 'string' && Object.hasOwn(intervals, value);
}

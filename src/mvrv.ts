const endpoint = 'https://community-api.coinmetrics.io/v4/timeseries/asset-metrics';
const daySeconds = 86_400;
const dailyTimestamp = /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.\d+)?Z$/;

interface MetricRow {
  asset?: unknown;
  time?: unknown;
  CapMrktCurUSD?: unknown;
  CapMVRVCur?: unknown;
}

export interface DailyPoint { day: number; value: number }
export interface MvrvObservation extends DailyPoint { ratio: number }

export function calculateMvrv(rows: readonly MetricRow[]): MvrvObservation[] {
  const observations = new Map<number, { market: number; ratio: number }>();
  for (const row of rows) {
    if (row?.asset !== 'btc' || typeof row.time !== 'string' || !dailyTimestamp.test(row.time)) continue;
    const day = Date.parse(row.time.slice(0, 10) + 'T00:00:00Z') / 1_000;
    const market = Number(row.CapMrktCurUSD);
    if (Number.isSafeInteger(day) && Number.isFinite(market) && market > 0) {
      observations.set(day, { market, ratio: Number(row.CapMVRVCur) });
    }
  }
  let count = 0;
  let mean = 0;
  let squared = 0;
  const scores: MvrvObservation[] = [];
  for (const [day, { market, ratio }] of [...observations].sort(([a], [b]) => a - b)) {
    // Expanding population standard deviation through this date, using Welford's algorithm.
    count++;
    const delta = market - mean;
    mean += delta / count;
    squared += delta * (market - mean);
    if (!Number.isFinite(ratio) || ratio <= 0 || squared <= 0) continue;
    const realized = market / ratio;
    const value = (market - realized) / Math.sqrt(squared / count);
    if (Number.isFinite(value)) scores.push({ day, value, ratio });
  }
  return scores;
}

export async function loadMvrv(): Promise<MvrvObservation[]> {
  const base = new URL(endpoint);
  base.search = new URLSearchParams({
    assets: 'btc', metrics: 'CapMrktCurUSD,CapMVRVCur', frequency: '1d', page_size: '10000',
  }).toString();
  const rows: MetricRow[] = [];
  const seen = new Set<string>();
  let url: URL | undefined = base;
  while (url) {
    if (seen.has(url.href)) throw new Error('Repeated BTC metric page');
    seen.add(url.href);
    const response: Response = await fetch(url, { signal: AbortSignal.timeout(14_000), credentials: 'omit' });
    if (!response.ok) throw new Error('BTC on-chain source unavailable');
    const data: { data?: MetricRow[]; next_page_url?: unknown } | null = await response.json();
    if (!Array.isArray(data?.data)) throw new Error('Invalid BTC metric response');
    rows.push(...data.data);
    url = undefined;
    if (typeof data.next_page_url === 'string') {
      const next = new URL(data.next_page_url);
      if (next.origin !== base.origin || next.pathname !== base.pathname) throw new Error('Invalid BTC metric page');
      url = next;
    }
  }
  const points = calculateMvrv(rows);
  if (!points.length) throw new Error('No usable BTC metric observations');
  return points;
}

export function dailyPointAtCandle<Point extends DailyPoint>(points: readonly Point[], open: number, seconds: number,
  calendarYear: boolean, now: number): Point | undefined {
  const close = calendarYear
    ? Date.UTC(new Date(open * 1_000).getUTCFullYear() + 1, 0, 1) / 1_000
    : open + seconds;
  // Daily on-chain values become eligible after the observation's UTC day ends.
  const day = Math.floor(Math.min(close, now) / daySeconds) * daySeconds - daySeconds;
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (points[middle].day <= day) low = middle + 1;
    else high = middle;
  }
  return points[low - 1];
}

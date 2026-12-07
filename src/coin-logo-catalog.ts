const binance = 'https://www.binance.com';
const assetsUrl = binance + '/bapi/asset/v2/public/asset/asset/get-all-asset';
const pairsUrl = binance + '/bapi/composite/v1/public/marketing/symbol/list';
const logoHosts = new Set(['bin.bnbstatic.com', 'ex.bnbstatic.com', 'public.bnbstatic.com']);
const ticker = /^[\p{L}\p{N}]{1,40}$/u;

export type CoinLogoCatalog = Record<string, string>;

function isLogoUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && logoHosts.has(url.hostname);
  } catch { return false; }
}

export function validateCoinLogos(value: unknown): CoinLogoCatalog {
  const logos: CoinLogoCatalog = Object.create(null);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return logos;
  for (const [symbol, logo] of Object.entries(value)) {
    if (symbol.endsWith('USDT') && ticker.test(symbol) && isLogoUrl(logo)) logos[symbol] = logo;
  }
  return logos;
}

export async function loadCoinLogoCatalog(): Promise<CoinLogoCatalog> {
  async function fetchRows(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000), credentials: 'omit', cache: 'no-cache' });
    if (!response.ok) throw new Error('Binance logo catalog is unavailable');
    const payload = await response.json();
    if (payload?.success !== true || !Array.isArray(payload.data) || !payload.data.length) {
      throw new Error('Binance logo catalog is empty');
    }
    return payload.data as Array<Record<string, unknown> | null>;
  }

  const [assets, pairs] = await Promise.all([fetchRows(assetsUrl), fetchRows(pairsUrl)]);
  const candidates: Record<string, unknown> = Object.create(null);
  for (const asset of assets) {
    if (typeof asset?.assetCode === 'string' && ticker.test(asset.assetCode) && isLogoUrl(asset.logoUrl)) {
      candidates[asset.assetCode + 'USDT'] = asset.logoUrl;
    }
  }
  for (const pair of pairs) {
    if (typeof pair?.symbol === 'string' && isLogoUrl(pair.logo)) candidates[pair.symbol] = pair.logo;
  }
  return validateCoinLogos(candidates);
}

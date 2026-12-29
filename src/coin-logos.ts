import { loadCoinLogoCatalog, validateCoinLogos } from './coin-logo-catalog';
import snapshot from './coin-logo-snapshot.json';
import type { Market } from './markets';
import { isThai, thaiIssuer } from './thai-markets';
import { commodityMark, flagMark, issuerMark, stockMark } from './market-marks';

const key = 'candle-desk.coin-logos.v1';
const refreshInterval = 60 * 60_000;
const retryInterval = 10 * 60_000;
const logos = validateCoinLogos(snapshot);
let refreshedAt = 0;
try {
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
  if (saved && typeof saved.at === 'number' && saved.at <= Date.now() && saved.at >= 0) {
    const savedLogos = validateCoinLogos(saved.logos);
    if (Object.keys(savedLogos).length) {
      Object.assign(logos, savedLogos);
      refreshedAt = saved.at;
    }
  }
} catch { /* The bundled Binance catalog works without browser storage. */ }

export const coinLogoEvents = new EventTarget();

export function startCoinLogoRefresh() {
  let lastAttempt = -Infinity;
  async function refresh() {
    const now = Date.now();
    if (!navigator.onLine || document.visibilityState === 'hidden'
      || now - refreshedAt < refreshInterval || now - lastAttempt < retryInterval) return;
    lastAttempt = now;
    try {
      const next = await loadCoinLogoCatalog();
      if (!Object.keys(next).length) return;
      const changed = Object.entries(next).some(([symbol, logo]) => logos[symbol] !== logo);
      Object.assign(logos, next);
      refreshedAt = Date.now();
      try { localStorage.setItem(key, JSON.stringify({ at: refreshedAt, logos })); }
      catch { /* Use the latest logos for this session. */ }
      if (changed) coinLogoEvents.dispatchEvent(new Event('change'));
    } catch { /* Keep the previous logos and try again. */ }
  }
  document.addEventListener('visibilitychange', () => void refresh());
  window.addEventListener('online', () => void refresh());
  setInterval(() => void refresh(), retryInterval);
  void refresh();
}

export function setMarketLogo(badge: HTMLElement, target: Market, eager = false) {
  const market = target.legs?.[0] ?? target;
  if (isThai(market)) {
    const { domain, officialImage } = thaiIssuer(market);
    setBadgeLogo(badge, officialImage ? [officialImage] : domain ? [issuerMark(domain)] : [], market.base[0], eager, true, false);
    return;
  }
  const flags = market.source === 'ecb';
  const stock = market.asset === 'stock';
  const sources = (flags ? [flagMark(market.base), flagMark(market.quote)]
    : [stock ? stockMark(market.base, market.region) : market.asset === 'commodity' ? commodityMark(market.base) : logos[market.symbol]])
    .filter((source): source is string => Boolean(source));
  const fallback = flags ? '€' : market.source === 'cap' ? 'Σ' : market.base === 'BTC' ? '₿' : Array.from(market.base)[0] ?? '';
  setBadgeLogo(badge, sources, fallback, eager, stock, flags);
}

function setBadgeLogo(badge: HTMLElement, sources: string[], fallback: string, eager: boolean, stock: boolean, flags: boolean) {
  const current = badge.querySelectorAll('img');
  if (sources.length && current.length === sources.length
      && sources.every((source, index) => current[index].getAttribute('src') === source)) return;
  badge.classList.remove('has-coin-logo', 'has-stock-logo', 'has-forex-flags');
  badge.textContent = fallback;
  if (!sources.length) return;

  let loaded = 0;
  const icons = sources.map(() => document.createElement('img'));
  for (const [index, icon] of icons.entries()) {
    icon.alt = '';
    icon.loading = eager ? 'eager' : 'lazy';
    icon.decoding = 'async';
    icon.referrerPolicy = 'no-referrer';
    icon.addEventListener('load', () => {
      if (icon.parentElement !== badge || ++loaded !== sources.length) return;
      badge.classList.add('has-coin-logo');
      if (stock) badge.classList.add('has-stock-logo');
      if (flags && sources.length === 2) badge.classList.add('has-forex-flags');
    }, { once: true });
    icon.addEventListener('error', () => icons.forEach((image) => image.remove()), { once: true });
    badge.append(icon);
    icon.src = sources[index];
  }
}

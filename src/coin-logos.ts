import { loadCoinLogoCatalog, validateCoinLogos } from './coin-logo-catalog';
import snapshot from './coin-logo-snapshot.json';
import type { Market } from './markets';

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

export function setCoinLogo(badge: HTMLElement, target: Market, eager = false) {
  const market = target.legs?.[0] ?? target;
  const logo = market.source === 'ecb' ? undefined : logos[market.symbol];
  const image = badge.querySelector('img');
  if (image && image.getAttribute('src') === logo) return;
  const fallback = market.source === 'ecb' ? '€' : market.source === 'cap' ? 'Σ' : market.base === 'BTC' ? '₿' : Array.from(market.base)[0] ?? '';
  badge.classList.remove('has-coin-logo');
  badge.textContent = fallback;
  if (!logo) return;

  const icon = document.createElement('img');
  icon.alt = '';
  icon.loading = eager ? 'eager' : 'lazy';
  icon.decoding = 'async';
  icon.referrerPolicy = 'no-referrer';
  icon.addEventListener('load', () => {
    if (icon.parentElement === badge) badge.classList.add('has-coin-logo');
  }, { once: true });
  icon.addEventListener('error', () => icon.remove(), { once: true });
  badge.append(icon);
  icon.src = logo;
}

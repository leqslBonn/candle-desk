# Candle Wolf (Candle Desk)

Last agent · Claude · 2026-12-13 Bangkok · app commit `42393b2` (audit fixes 1 to 4), pushed to `origin/main`.
Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_7ch1jy9279hVRk3N2GQpofMQaob5` (app commit `102a6a1`). Previous production `dpl_EBR69Qy4wrwKV96cPGAXX492eEti`, commit `e280681`. The [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) is on v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`. The push did not deploy: 3 minutes later production still served `chart-Dsgqniop.js` and guest `/api/market-cap` returned 401.

## Done

- Audited the app against TradingView, plus speed, ease of use, and appearance. Full report with numbers: [docs/tradingview-audit-2026-12-13.html](docs/tradingview-audit-2026-12-13.html).
- Fixed audit items 1 to 4. Guests can read `/api/market-cap`, which a CDN caches for 60 s (`public, s-maxage=60`). `#empty` and `.chart-brand` now sit above the canvas. MACD, CDC, and Pine `ta.ema` start from the SMA of the first n values. CDC skips its first zone and hides signals for 4× the slow period on full 500-bar pages. Intraday VWAP loads older pages until 00:00 UTC.
- True Market Mean checked on owner request: Bitview 72,287 on 8 Dec vs CoinGlass 72,350. The owner's remembered 48,000 is near LTH Realized Price (47,365) or spot.

## Verification

- OHLC, volume, RSI, Bollinger Bands, VWAP, and the EMA button matched TradingView on every bar compared (BTC, ETH, SOL, BTC perp, NVDA perp, ETH/BTC ratio; 15m to 1y). MACD matched on long histories.
- After the fixes, monthly BTC MACD Oct 2020 = 1189.29 / 728.08 and Pine EMA20 Mar 2019 = 6830.76, both TradingView's values. Daily MACD 8 Dec is unchanged. CDC on a page with warm-up matched full-history signals exactly for BTC/ETH/SOL 1d and BTC/ETH 4h. Local preview showed VWAP on 1m and the brand above the chart. A natural 1m page that misses 00:00 UTC (after about 15:20 Bangkok) was not tested; a shortened page loaded an older page and showed VWAP.
- TypeScript and all 30 tests passed. The tests need `npm run build` first; without `dist/server/index.js` two files crash.
- Not verified: 3D bar anchoring (TradingView sells 3D as a paid custom interval), Volume Profile against TradingView on screen, real phones, TradingView's own load speed, histories over 5,000 bars.

## Next (remaining audit fixes, in order)

1. Alerts need sound, browser notifications, and a wrong-side warning.
2. Add Open Graph tags and branding on exported PNGs.
3. Range buttons 1D/1W should switch to a smaller interval.
4. Mobile speed: fetch klines from the HTML head (measured 28% faster first candle), reserve quote-row height (CLS 0.193), and set immutable caching for `/assets/*` in `vercel.json`.

## Still open from before

- The Windows taskbar icon is unchecked on screen. When the owner asks to resume, see whether Candle Wolf is open, else launch `C:\Users\wongsakorn.p\Desktop\Candle Wolf.lnk`.
- Thai stocks remain paused per the owner. The Settrade inquiry concerns free public display of daily OHLCV for 24 stocks. No paid plan requested.
- Google OAuth remains External/Testing in Cloud project `custom-library-517213-f8`. Neon Free is in `iad1`. `COINGECKO_DEMO_API_KEY` is an optional server-only setting.
- Two real Google accounts on production, optional account migration from the original Site, unattended TOTAL sampling, TOTAL ratio legs, Vercel alerts, and CSP.

## Open question

- None open. On a new chart, the guest TOTAL history still starts about 12 Dec 2026, and CoinGecko totals run 3 to 9% above TradingView's CRYPTOCAP.

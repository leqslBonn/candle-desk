# Candle Wolf (Candle Desk)

Last agent · Claude · 2026-12-13 Bangkok · audit only, no app code changed. App commit is still `102a6a1`.
Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_7ch1jy9279hVRk3N2GQpofMQaob5` (app commit `102a6a1`). Previous production `dpl_EBR69Qy4wrwKV96cPGAXX492eEti`, commit `e280681`. The [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) is on v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`. Nothing was pushed or deployed on 13 Dec.

## Done

- Audited the app against TradingView, plus speed, ease of use, and appearance. Full report with numbers: [docs/tradingview-audit-2026-12-13.html](docs/tradingview-audit-2026-12-13.html).

## Verification

- OHLC, volume, RSI, Bollinger Bands, VWAP, and the EMA button matched TradingView on every bar compared (BTC, ETH, SOL, BTC perp, NVDA perp, ETH/BTC ratio; 15m to 1y). MACD matched on long histories.
- TypeScript and all 30 tests passed. The tests need `npm run build` first; without `dist/server/index.js` two files crash.
- Not verified: 3D bar anchoring (TradingView sells 3D as a paid custom interval), Volume Profile against TradingView on screen, real phones, TradingView's own load speed, histories over 5,000 bars.

## Next (audit fixes, in order; none started)

1. Guests get 401 from `/api/market-cap` (`worker/api.ts:210`), so TOTAL/TOTAL2/TOTAL3 are blank. `#empty` and `.chart-brand` sit under the chart canvas (`src/style.css:271`, z-index must exceed 2).
2. Seed EMA with the SMA of the first n bars in `src/market-studies.ts:47` (`nextEma`, used by MACD and CDC) and `ta.ema` in `src/pine.ts`. A test run of this gave TradingView's exact values.
3. CDC draws false or shifted signals near the left edge of the 500 loaded bars. Load at least 200 hidden warm-up bars and skip a first signal with no prior opposite zone.
4. VWAP on 1m is missing after about 15:20 Bangkok because 500 bars do not reach 00:00 UTC.
5. Alerts need sound, browser notifications, and a wrong-side warning.
6. Add Open Graph tags and branding on exported PNGs.
7. Range buttons 1D/1W should switch to a smaller interval.
8. Mobile speed: fetch klines from the HTML head (measured 28% faster first candle), reserve quote-row height (CLS 0.193), and set immutable caching for `/assets/*` in `vercel.json`.

## Still open from before

- The Windows taskbar icon is unchecked on screen. When the owner asks to resume, see whether Candle Wolf is open, else launch `C:\Users\wongsakorn.p\Desktop\Candle Wolf.lnk`.
- Thai stocks remain paused per the owner. The Settrade inquiry concerns free public display of daily OHLCV for 24 stocks. No paid plan requested.
- Google OAuth remains External/Testing in Cloud project `custom-library-517213-f8`. Neon Free is in `iad1`. `COINGECKO_DEMO_API_KEY` is an optional server-only setting.
- Two real Google accounts on production, optional account migration from the original Site, unattended TOTAL sampling, TOTAL ratio legs, Vercel alerts, and CSP.

## Open question

- Which fixes does the owner want first? Recommended: items 1 to 4 together.

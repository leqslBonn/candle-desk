# Candle Wolf (Candle Desk)

Last agent · Claude · 2026-12-13 Bangkok · production serves the TradingView S-round study polish (`7fe263b`).
Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_BLGhLW7PmX3xJd8nUS1LGeiV8BoK` (GitHub `main` `7fe263b`, created with the Vercel connector, team `leqslbonn`, project `prj_F1OwPDQZoU1PAjIyE55rOiGvoqP6`). Previous production `dpl_BEaEoAqaj481xcy54niG2BatY7NH` (`f446d3b`). Signed-out guests now send one `/api/state` request per load (checked on production: 1 in 36 s). Verified on production at 1366×768: toolbar inside the header, 710/710 px fits, chart 669 px. A git push alone does not deploy. The [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) is on v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`.

## Done

- Audited the app against TradingView, plus speed, ease of use, and appearance. Full report with numbers: [docs/tradingview-audit-2026-12-13.html](docs/tradingview-audit-2026-12-13.html).
- Fixed audit items 1 to 4. Guests can read `/api/market-cap`, which a CDN caches for 60 s (`public, s-maxage=60`). `#empty` and `.chart-brand` now sit above the canvas. MACD, CDC, and Pine `ta.ema` start from the SMA of the first n values. CDC skips its first zone and hides signals for 4× the slow period on full 500-bar pages. Intraday VWAP loads older pages until 00:00 UTC.
- `.github/workflows/sample-market-cap.yml` (commit `c3ff3b2`) requests `/api/market-cap?sample=<epoch>` six times an hour so TOTAL history grows without visitors. The unique query skips the CDN cache. No scheduled run had happened by 13:20 Bangkok (46 minutes after the push); the owner can start it with Run workflow on GitHub.
- Price alerts (commit `d2820b1`, deployed): chime, browser notification when the tab is hidden, flashing title, dismiss button, current-price prefill, auto direction, a one-time wrong-side warning, and wick detection from live candle high/low.
- Share and search (commit `d808d2d`, deployed): Open Graph and Twitter cards with `public/og-image.png` (1200×630, made from a real BTC 1D chart), canonical URLs, `robots.txt`, `sitemap.xml`, roadmap `noindex`. Exported PNGs get a footer with logo, pair, timeframe, UTC time and host. `scripts/build-worker.mjs` now accepts `.xml`.
- Audit items 7–8 plus owner-requested compact layout (commit `c62c07f`, deployed): the quote row lives in the top bar, chart tools and workspace actions share one wrapping toolbar, the narrow watchlist is `clamp(204px, 15vw, 232px)`. Range buttons switch interval when the range would show under 24 or over 1,500 bars (1D→5m, 1W→1h, 1M→4h, 3M/1Y→1d), then fit the range after the new candles load (`pendingRange` in `src/main.ts`). `index.html` preconnects and prefetches the first klines (`window.__candleWolfKlines`, consumed once in `src/markets.ts`). `vercel.json` caches `/assets/*` immutable for a year.
- Slim desktop chrome (owner asked for TradingView-like height, deployed; production chart 638 px at 1366×768): the chart toolbar never wraps on desktop (wheel scrolls it, `.has-more` fades the edge), OHLC legend overlays the plot top-left, study readouts start at 21px, footer 26px. Chart at 1366×768 grew from 568 to 638 px.
- One-row header (`5675e0d`, live): `.chart-toolbar` now lives in `<header>`; tool buttons are SVG icons plus `.tool-label` spans (hidden visually, kept for translation). Desktop hides quote currency, update time and status text; the desk spans the window width. At 1366×768 every tool fits and the chart is 669 px; at 1100 px the workspace icons scroll. Mobile keeps the quote row and adds one scrollable icon row. English titles and dialogs from the icons were checked.
- True Market Mean checked on owner request: Bitview 72,287 on 8 Dec vs CoinGlass 72,350. The owner's remembered 48,000 is near LTH Realized Price (47,365) or spot.

## Verification

- OHLC, volume, RSI, Bollinger Bands, VWAP, and the EMA button matched TradingView on every bar compared (BTC, ETH, SOL, BTC perp, NVDA perp, ETH/BTC ratio; 15m to 1y). MACD matched on long histories.
- After the fixes, monthly BTC MACD Oct 2020 = 1189.29 / 728.08 and Pine EMA20 Mar 2019 = 6830.76, both TradingView's values. Daily MACD 8 Dec is unchanged. CDC on a page with warm-up matched full-history signals exactly for BTC/ETH/SOL 1d and BTC/ETH 4h. Local preview showed VWAP on 1m and the brand above the chart. A natural 1m page that misses 00:00 UTC (after about 15:20 Bangkok) was not tested; a shortened page loaded an older page and showed VWAP.
- Production serves `chart-DPSpU8eD.js`. As a guest, `/api/market-cap` returns 200 with `X-Vercel-Cache: HIT`, TOTAL3 draws, and BTC 1D shows MACD and CDC. A HEAD request returns 405 by design.
- Alerts in local preview: prefill, auto direction, wrong-side warning, firing, and dismiss all worked. The chime was not heard and notifications were denied in the preview pane, so both remain unverified.
- Production serves `chart-C-Uoh_vM.js` with the alert code. As a guest, the alert price fills with the live price and the direction follows the typed level.
- Production serves the share tags, `/og-image.png`, `/robots.txt`, `/sitemap.xml`, and roadmap `noindex` (checked with curl). LINE/Facebook previews were not checked.
- Local preview: all 16 share tags present; the exported PNG footer shows logo, `BTC/USDT · 1D · <UTC time>` and the host. Both builds pass. `npm run build:vercel` replaces `dist`, so run `npm run build` again before the tests.
- Local preview of `c62c07f`: one klines request on load (prefetch used), range 1D shows 24 h of 5m bars, chart height at 1100×700 grew from 456 to 500 px, no clipped watchlist rows at 1100 or 1366 px, mobile header fits one row, CLS 0 unthrottled. Production: `/assets/*.js` returns `public, max-age=31536000, immutable`, one klines request on load, quote in the top bar, 1D switches to 5m. Real-phone speed is unverified.
- TypeScript and all 32 tests passed. The tests need `npm run build` first; without `dist/server/index.js` two files crash.
- Not verified: 3D bar anchoring (TradingView sells 3D as a paid custom interval), Volume Profile against TradingView on screen, real phones, TradingView's own load speed, histories over 5,000 bars.

## Next

- S-round is live (production BTC 1h shows the countdown, RSI MA, BB basis and MACD readouts): bar countdown under the last-price label (`src/bar-countdown.ts`, live/polling only, hidden in replay); RSI 14-bar SMA, dotted 50 and a 30–70 fill; MACD four-color histogram; Bollinger basis line (orange) and fill (`src/band-fill.ts` primitive); Fibonacci prices on each level plus 1.618/2.618/3.618/4.236; CDC lines red fast / blue slow. Checked locally on BTC 1h with a screenshot; tests 32/32. Not done: Heikin Ashi, custom/1M interval, VWAP bands, CDC smoothing/fixed timeframe.

- Guest sync fix is live. Before it, guests polled `GET /api/state` every 10 s and got 401 each time; now `DeskState` sets `guest` on 401/404 and background syncs (interval, visibility, online, retry timer) stop until a sync succeeds. Explicit `desk.sync()` calls still run. Checked locally with a mocked 401: one request in 35 s.


## Still open from before

- The Windows taskbar icon is unchecked on screen. When the owner asks to resume, see whether Candle Wolf is open, else launch `C:\Users\wongsakorn.p\Desktop\Candle Wolf.lnk`.
- Thai stocks remain paused per the owner. The Settrade inquiry concerns free public display of daily OHLCV for 24 stocks. No paid plan requested.
- Google OAuth remains External/Testing in Cloud project `custom-library-517213-f8`. Neon Free is in `iad1`. `COINGECKO_DEMO_API_KEY` is an optional server-only setting.
- Two real Google accounts on production, optional account migration from the original Site, unattended TOTAL sampling, TOTAL ratio legs, Vercel alerts, and CSP.

## Open question

- Confirm the GitHub sampler runs and TOTAL samples grow (2 stored at 12:34 on 13 Dec). Scheduled workflows in a public repo stop after 60 days without repo activity. CoinGecko totals also run 3 to 9% above TradingView's CRYPTOCAP.

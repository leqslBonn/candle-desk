# Candle Desk

Last agent · Codex · 2026-12-08 (Bangkok) · App commit `d6d5a6d97eb6797b767b4b7e1ca0aa3f94d76569`.

## Done

- [Private live app](https://candle-desk-bonn.leqslbonn.chatgpt.site) and [roadmap](https://candle-desk-bonn.leqslbonn.chatgpt.site/roadmap.html). Published the compact workspace on 8 Dec. The header, quote, and controls are smaller. Study values share one horizontal ribbon. The desktop chart fills the remaining height and the watchlist scrolls independently.
- Binance Spot charting, annual bars, drawing history and restore, layouts, presets, PWA install, black and white themes, resizable Big Cap and ซิ่ง watchlist, and real coin logos are live.
- Volume Profile (VRVP) uses the visible time range, Binance lower-timeframe candles when available, POC and VAH/VAL, and adjustable rows and width. Candle volume is allocated across candle ranges as an estimate.
- BTC On-chain is hidden on altcoins. The MVRV pane shows daily Coin Metrics Ratio (blue) and standard Z-Score (yellow), with shading below 0.1 and above 7. Glassnode data requires an API key.
- Bitview provides daily True Market Mean, Short-Term Holder Realized Price, and Long-Term Holder Realized Price. The cohort boundary is 150 days.
- ChatGPT identity scopes drawings, favorites, layouts, and history per account. The live Site grants access to the owner. Friend viewers can be invited once the owner provides their account emails. The hourly alert task is configured for the owner, with a successful one-time ChatGPT delivery test.

## Files changed

- Compact workspace and scroll behavior in `index.html`, `src/style.css`, `src/main.ts`, `src/second-chart.ts`.
- Volume Profile in `src/volume-profile*.ts` and BTC studies in `src/btc-cost*.ts` and `src/mvrv*.ts`. `src/state-schema.ts` validates their optional settings in saved layouts and presets.

## Verification

- `npm run check`, `npm run build`, and 9 regression tests passed. Run `node --test scripts/*.test.mjs` after building.
- Local Chrome verified both MVRV lines, with Ratio 0.92 and Z-Score −0.13 for 7 Dec 2026 UTC. The pane was hidden on ETH.
- Local Chrome at 1280×631 with MACD, MVRV, True Market Mean, and VRVP enabled kept the page at scroll Y=0, fit the footer, and scrolled the watchlist independently. BTC studies were hidden after switching to ETH. Physical phone scrolling still needs a check.
- Sites reported the private MVRV release succeeded. Earlier authenticated live browser checks verified VRVP changed when panning and BTC displayed all three Bitview observations.

## Next

- Add Ratio lookup through the existing market search, starting with expressions like `ETHUSDT/BTCUSDT` and `TOTAL3/BTCUSDT` if supported by the chosen feed. Align legs by timestamp, preserve a stable symbol key for saved work, and label any estimated range bars. Files to start in are `src/market-picker.ts`, `src/markets.ts`, `src/main.ts`, and `src/state-schema.ts`.
- Add TOTAL (alias TOTAL1), TOTAL2 excluding BTC, and TOTAL3 excluding BTC and ETH. TradingView uses its top-125 universe. Any other source needs its own label and methodology. A CoinMarketCap chart endpoint returned daily total market cap and BTC/ETH dominance with HTTP 200 on 8 Dec, without browser CORS. Verify supported source access, historical coverage, and Sites reachability before choosing the feed. Day snapshots support a line series.
- Probe reference was `https://api.coinmarketcap.com/data-api/v3/global-metrics/quotes/historical` with `interval=1d` and UNIX `timeStart`/`timeEnd`. Fields include `data.quotes[].btcDominance`, `ethDominance`, and `quote[].totalMarketCap` for USD. Treat this as research, with no working integration yet.

## Open questions

- Exact ratio syntax preference and any friend email invitations remain open. No invite was sent.

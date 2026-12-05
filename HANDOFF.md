# Candle Desk

Last agent · Codex (Sol), 5 Dec 2026, Bangkok

## Done

- Seven-step analysis upgrade published to the owner-only Site at https://candle-desk-bonn.leqslbonn.chatgpt.site from commit `47db4b8e0c1393f70d9416cfb31a3560e732b1c1`.
- 100 Binance Spot crypto/USDT pairs ranked by 24h turnover, search, seven intervals, live candles and older history.
- Six drawing tools with touch/mouse drawing, point and line dragging, delete, Undo/Redo, and a persistent drawing set per pair and interval. Chart overlays are time/price anchored Lightweight Charts primitives.
- Favorites, EMA 20/50 and Wilder RSI 14. ChatGPT Site identity and SQLite/D1 sync favorites and drawings. Local edits are queued across outages. Different objects merge independently, and the latest accepted edit to one object wins.
- Added chart styles (candles, OHLC bars, line, area), Log/% axes, additional intervals, date-range controls, SMA 20/50/200, Bollinger Bands, VWAP UTC, MACD, and the six candle-color zones of CDC ActionZone V3 (piriya33).
- Added parallel channel, Fibonacci Extension and date/price measurement, Bar Replay, while-open price-crossing alerts, simultaneous market comparison, PNG and OHLCV CSV. Replay only exports revealed bars. Extended drawings use a distinct key namespace so older tabs can still read base drawings.
- The next release adds a compact dark workspace with vivid candles, a left drawing rail on desktop and a collapsible right watchlist. Big Cap uses a predefined set of core tickers; the remaining ranked pairs are in ซิ่ง, sorted by absolute 24h change. Favorites filter each group.
- Added 1Y chart bars and a separate one-year chart range. Binance 1Y aggregates UTC calendar years from real monthly OHLCV. Forex shows ECB daily and completed year-end reference observations for EUR/USD, EUR/THB, EUR/JPY, EUR/GBP and EUR/CHF.
- Added a browser-only editor for a limited Pine subset with templates for EMA, RSI and return histogram. The script is stored in the current browser. Forex exports include the ECB source and only reference rate fields.
- Vite + TypeScript + Lightweight Charts 5.0.9. Run `npm ci` and `npm run dev` for a client preview with local saving. `npm run build` generates the full Worker artifact used for deployment.

## Files changed

- `src/drawing-tools.ts` and `src/drawing-geometry.ts` handle drawing and editing.
- `src/indicators.ts` builds indicators and the RSI pane. `src/market-picker.ts` adds the favorites filter.
- `src/state-store.ts` and `src/state-schema.ts` handle local state and sync payloads. `worker/index.ts`, `drizzle/`, `scripts/build-worker.mjs` serve the app, provision D1 schema and isolate records by the authenticated Sites owner.
- The upgrade is split across `chart-view.ts`, `advanced-studies.ts`, `market-studies.ts`, `replay.ts`, `comparison.ts`, `price-alerts.ts`, and shared `timeframes.ts`.
- `pine.ts` and `pine-chart.ts` implement the bounded interpreter and plots. `annual-candles.ts`, `forex-feed.ts`, `fx-markets.ts` handle data and calendar aggregation.

## Verification

- TypeScript and production build passed.
- Chrome desktop and iPhone 13 emulation passed with real Binance candles and the production Worker build backed by local SQLite.
- Tested the six tools, drag/delete/Undo/Redo, rendered reload after zoom/pan and resizing, EMA and RSI, sync between isolated contexts, offline queue, per-owner isolation and idempotent deletion.
- Verified the production drawing UI and D1 migration over the private Site service channel. The live state endpoint rejected service access without visitor identity with HTTP 401.
- Browser upgrade QA passed for the extra interval, chart settings, CDC paint, studies, three new drawings, synchronized price crossings, comparison, replay and replay-safe CSV/PNG. Live smoke check confirmed the new UI, ready D1 and the authenticated state boundary.
- Expanded browser QA passed for supported Pine math and errors, real ECB daily and year-end data, FX drawing and local favorite sync, Binance annual OHLCV, the two watchlist groups, and desktop chart expansion on collapse.

## Next

- Check sign-in and the first sync from the owner's physical phone using the same ChatGPT account.

# Candle Desk

Last agent · Codex (Sol), 4 Dec 2026, Bangkok

## Done

- Owner-only Site at https://candle-desk-bonn.leqslbonn.chatgpt.site. Phase 2 is ready to publish.
- Phase 2 adds 100 active Binance Spot crypto/USDT markets ranked by 24h turnover, plus price, 24h change and text search. Main chart has seven intervals from 1m to 1w, lazy paging of older candles and URL state for the pair and interval.
- The initial request loads up to 500 candles. Uses public WebSocket for updates and REST when streaming is unavailable. Offline keeps loaded candles visible. Reconnect refreshes history.
- Vite + TypeScript + Lightweight Charts 5.0.9. Run `npm ci`, then `npm run dev`. Build checks are `npm run check` and `npm run build`.

## Files changed

- `index.html`, `src/main.ts`, `src/style.css` implement the responsive chart UI.
- `src/binance.ts` handles REST history and pagination, WebSocket updates, recovery and cancellation of stale requests.
- `src/markets.ts` fetches the Spot directory and ranks tickers. `src/market-picker.ts` binds the searchable desktop list and mobile dialog.
- `.openai/hosting.json` keeps the Site identity and static `dist` configuration.

## Verification

- TypeScript and production build passed.
- Chrome desktop and iPhone 13 browser emulation passed with real Binance data. Verified the ranked 100, search, 500-bar older page and boundary, rapid symbol and interval changes with delayed old requests, restoring URL selection, offline retention, reconnect and REST fallback.
- The live Site is owner-only behind ChatGPT sign-in. Physical-phone verification is open.

## Next

- Stop after phase 2 for owner review. Phase 3 adds the first two drawing tools. Store their anchors as market time and price, per pair and interval, and verify anchor alignment after zoom, pan, history pagination, rotation and reload.

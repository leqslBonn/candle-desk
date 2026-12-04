# Candle Desk

Last agent · Codex (Sol), 4 Dec 2026, Bangkok

## Done

- Owner-only Site at https://candle-desk-bonn.leqslbonn.chatgpt.site. The complete release is ready to publish.
- 100 Binance Spot crypto/USDT pairs ranked by 24h turnover, search, seven intervals, live candles and older history.
- Six drawing tools with touch/mouse drawing, point and line dragging, delete, Undo/Redo, and a persistent drawing set per pair and interval. Chart overlays are time/price anchored Lightweight Charts primitives.
- Favorites, EMA 20/50 and Wilder RSI 14. ChatGPT Site identity and SQLite/D1 sync favorites and drawings. Local edits are queued across outages. Different objects merge independently, and the latest accepted edit to one object wins.
- Vite + TypeScript + Lightweight Charts 5.0.9. Run `npm ci` and `npm run dev` for a client preview with local saving. `npm run build` generates the full Worker artifact used for deployment.

## Files changed

- `src/drawing-tools.ts` and `src/drawing-geometry.ts` handle drawing and editing.
- `src/indicators.ts` builds indicators and the RSI pane. `src/market-picker.ts` adds the favorites filter.
- `src/state-store.ts` and `src/state-schema.ts` handle local state and sync payloads. `worker/index.ts`, `drizzle/`, `scripts/build-worker.mjs` serve the app, provision D1 schema and isolate records by the authenticated Sites owner.

## Verification

- TypeScript and production build passed.
- Chrome desktop and iPhone 13 emulation passed with real Binance candles and the production Worker build backed by local SQLite.
- Tested the six tools, drag/delete/Undo/Redo, rendered reload after zoom/pan and resizing, EMA and RSI, sync between isolated contexts, offline queue, per-owner isolation and idempotent deletion.

## Next

- Check sign-in and the first sync from the owner's physical phone using the same ChatGPT account.

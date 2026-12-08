# Candle Desk

Last agent · Codex · 2026-12-08 (Bangkok) · Live app commit `5260fd1e08728682c1c617fee15d37861ca71364`.

## Done

- Published Claude's Ratio and TOTAL work to the [existing private ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site). Client and Worker shipped together. D1 migration `0003_market_cap` is live.
- Search `ETH/BTC` or `ETHUSDT/BTCUSDT` for a ratio of Binance USDT markets. Open and close divide prices from matching bars. H~ and L~ are estimates. Ratio keys work for drawings, favorites, URLs, and the main layout chart. Alerts, the second chart, and the watchlist use USDT pairs.
- Search `TOTAL` (`TOTAL1`), `TOTAL2`, or `TOTAL3`. TOTAL2 excludes BTC. TOTAL3 excludes BTC and ETH. Charts use CoinGecko global samples in USD billions and start collecting at launch. CoinGecko's coverage differs from TradingView's top 125.
- TOTAL data is stored in D1 at ten-minute intervals when fresh observations are available. The browser fallback submits a fresh CoinGecko response when the Worker cannot collect one. The existing hourly job also attempts collection through the Worker.
- Existing compact workspace, resizable watchlist, BTC On-chain studies, VRVP, and ChatGPT account sync are included in the release.

## Files changed

- Ratio search, charts, and saved keys in `src/ratio*.ts`, `src/market-picker.ts`, `src/main.ts`, and `src/state-schema.ts`.
- TOTAL charts and sampling in `src/market-cap*.ts`, `worker/market-cap.ts`, `worker/index.ts`, and `drizzle/0003_market_cap.sql`.
- Test harness in `scripts/serve-worker.mjs`. Run `npm run check`, `npm run build`, then `node --test scripts/*.test.mjs`.

## Verification

- TypeScript, client and Worker builds, and all 20 local tests passed.
- Live `/api/ready` returned `ready:true`. Search opened ETH/BTC and TOTAL3. The signed-in `/api/state` returned saved items and the chart reported synced. Sync writes passed in the local harness.
- Direct Worker sampling returned `captured:false` when CoinGecko had a newer sample. Opening TOTAL3 then stored that sample via the browser fallback. Live samples increased from one to two and TOTAL3 reached 623.14 billion USD in the smoke check.

## Next

- Confirm unattended CoinGecko sampling before relying on continuous TOTAL history. The browser fallback needs an open chart while direct Worker collection is unavailable.
- TOTAL legs such as `TOTAL3/BTCUSDT` are still pending. Historical market-cap data would need a supported source or a backfill.

## Open questions

- Friend invitation emails. No invitations have been sent.

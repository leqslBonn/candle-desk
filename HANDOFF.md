# Candle Desk

Last agent · Claude · 2026-12-08 (Bangkok) · Local commits `4d70b7b` (Ratio), plus `81b3beb` and the browser fallback that follows it (TOTAL). **Not deployed yet.**

## Live vs local

- Live Site (`candle-desk-bonn.leqslbonn.chatgpt.site`) is still the Codex release `d6d5a6d` with the compact workspace, MVRV, VRVP, and BTC cost lines.
- Local `main` adds Ratio and TOTAL. The owner chose to stay on ChatGPT Sites with ChatGPT login and not move to Vercel.

## Deploy (Codex)

- Publish this repo to the **same** Site (`.openai/hosting.json`, project `appgprj_6b12…`). Claude has no Sites publish tool.
- Run `npm run check`, `npm run build`, then `node --test scripts/*.test.mjs` (19 tests, all passing locally).
- New D1 migration `drizzle/0003_market_cap.sql` adds the `market_cap_samples` table. `/api/ready` now checks that table, so the migration must apply.
- Client and Worker must ship together. The old Worker's `validOperation` rejects ratio and TOTAL keys, and a single rejected operation blocks the whole sync batch.

## Done (local)

- **Ratio:** typing `ETH/BTC` or `ETHUSDT/BTCUSDT` in the market search opens a live chart of the two Binance USDT legs, matched by bar time.
  - Open and close are exact. H~ and L~ are spread-style estimates (`h1/h2`, `l1/l2`, widened to cover open and close).
  - Price precision adapts to about five significant figures.
  - Favorites, drawings, the URL, and the main layout chart accept the key. Alerts, the second chart, and the watchlist stay USDT-only. Volume, VRVP, alerts, and compare are off for ratios.
  - Files: `src/ratio.ts`, `src/ratio-feed.ts`, `src/market-picker.ts`, `src/main.ts`, `src/state-schema.ts`.
- **TOTAL / TOTAL2 / TOTAL3:** the Worker stores CoinGecko `/global` samples in D1 at most every 10 minutes.
  - Sampling happens on `GET /api/market-cap` and on each hourly alert MCP call. The hourly call helps only if the Site can reach CoinGecko itself.
  - Fallback: if the Worker cannot fetch (Sites egress, 429), the open browser fetches `/global` (CORS `*`) and POSTs it. The Worker checks Origin and sign-in. It stores a sample only if the data is within 20 minutes of server time, at least 10 minutes after the last sample, and within ±25% of a sample from the past week.
  - TOTAL2 = total × (1 − BTC%) and TOTAL3 = total × (1 − BTC% − ETH%), shown in USD billions.
  - The client builds 1h-and-longer bars from the samples, so history starts at deployment. CoinGecko counts every coin it tracks, which differs from TradingView's top 125.
  - Search `TOTAL`, `TOTAL1`, `TOTAL2`, or `TOTAL3`.
  - Files: `src/market-cap*.ts`, `worker/market-cap.ts`, `worker/index.ts`.
- `scripts/serve-worker.mjs` (launch config `candle-desk-worker`) runs the built Worker on port 8787 with in-memory SQLite and identity `local-owner`.

## Verification (local)

- Vite preview: ETH/BTC, SOL/ETH, and PEPE/BTC were checked on 1h, 4h, 1d, and 1y, with older-history paging, favorites, drawings, URL reload, and the switch back to ETH/USDT. No app console errors.
- Worker harness: TOTAL3 captured a real CoinGecko sample (620.58, later 622.59). 15m clamped to 1d. Ratio and TOTAL favorites and drawings synced through `/api/state`.
- `--block-egress` harness (`candle-desk-worker-no-egress`, port 8788): GET returned `captured:false`, the browser POST stored the sample, and TOTAL2 showed 796.81.
- Tests: 20 passing, including market cap math, Worker GET and paging, and POST checks.

## Next

- After deploy, check the live Site:
  - search ETH/BTC and open TOTAL3;
  - `GET /api/market-cap` should show `captured:true`. If it is `false` while new samples keep arriving, only the browser fallback is working, and samples stop when nobody has the app open.
  - confirm that sync works.
- Ratio legs that are TOTAL (e.g. `TOTAL3/BTCUSDT`) are not supported yet. Add them once samples have built up.
- Optional: CoinGecko history from a paid key, or an owner-approved backfill.

## Open questions

- Friend invitation emails. No invite has been sent.

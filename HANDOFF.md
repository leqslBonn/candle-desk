# Candle Desk

Last agent · Claude · 2026-12-09 (Bangkok) · Local HEAD `6bb2df9`, not deployed.
Verified live release · `5260fd1` on the [existing private ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site), published by Codex: Ratio search (`ETH/BTC`) and TOTAL/TOTAL2/TOTAL3 from CoinGecko samples in D1 (`0003_market_cap`).

## Local, waiting for deploy (`5260fd1..6bb2df9`)

- **Phone price scale** `6bb2df9`: a finger drag on the price axis now stretches the scale (`src/touch-price-scale.ts`). `vertTouchDrag` is on only while one finger is on an axis, so swipes over the candles still scroll the page.

- **Readouts** `9afb5cd` `58f2c58` `5b86bb5` `0584956`
  - One line per indicator over the chart's top-left, TradingView style. The user asked for smaller lines: 11px, no boxes, chart-coloured halo.
  - A chevron collapses them all (`src/readout-toggle.ts`, localStorage `candle-desk.readouts.v1`).
  - Hovering a line shows ⚙ (settings dialog, focused on that study) and ✕ (turn it off) (`src/readout-actions.ts`).
- **Stocks and commodities** `800bf41`
  - The watchlist has tabs คริปโต / หุ้น / ทอง·น้ำมัน, and they are never mixed (the user's rule). Stocks have Tech, ETF and All groups.
  - Data comes from Binance Futures TradFi perps: REST `fapi.binance.com` (no key, CORS open) and live `wss://fstream.binance.com/market/ws/` (the bare `/ws/` no longer streams).
  - Keys are `NVDAUSDT.P`. `fetchKlines` (`src/markets.ts`) routes `.P` to fapi, so feed, VRVP, compare and the second chart work unchanged. Compare handles BTC vs QQQ.
- **Ratios with stock legs** `43cc02e`: `NVDA/QQQ` and `BTC/QQQ` give keys like `NVDAUSDT.P/QQQUSDT.P`, live. `resolve()` checks ratio keys before `.P`.

## Deploy notes for Codex

- **Ship client and Worker together.** `worker/` is unchanged since `5260fd1` and there is no D1 migration, but the Worker bundles `src/state-schema.ts` and `src/ratio.ts`, which now accept `.P` keys for favorites, drawings, drawing styles, layouts and ratio legs.
  - A new client on the old Worker rejects the whole sync batch the first time someone stars NVDA. That drops the user's other pending changes too.
- Alerts and `watchlist:config` stay crypto-only, by design.
- **Live checks on the real Site.** Preview can't prove these, because the Site host might inject a CSP:
  1. The หุ้น tab lists prices.
  2. NVDA shows ราคาสด.
  3. In the network panel, `fapi.binance.com` and `fstream.binance.com/market/ws/...` both succeed.
- Caveats shown to users: perp prices trade 24/7 and differ slightly from the exchange; history starts at listing (mostly 2026).

## Verification (local)

- `npm run check`, `npm run build` and `node --test scripts/*.test.mjs` all pass (25/25). New tests: `scripts/futures.test.mjs`, using `scripts/ts-resolve-hook.mjs`.
- Vite preview:
  - The stocks tab shows 39 Tech rows and the commodities tab shows 8.
  - NVDA is live with volume and VRVP, and reloading `?symbol=NVDAUSDT.P` stays on NVDA.
  - BTC vs QQQ compare works.
  - NVDA/QQQ and BTC/QQQ open from search and Enter, and show ราคาสด.
  - ⚙/✕ work on readout lines.
  - At 375 wide, a synthetic touch drag on the axis stretched the scale (45.6k–48.4k became 44.8k–48.8k), and a vertical swipe on the candles left the chart unchanged.

## Next

- Codex: deploy `6bb2df9` to the same Site, then do the live checks above, and drag the price axis on a phone.
- Access: a friend got a 403 "You don't have access to this site", because the Site is private. The owner must add the friend's ChatGPT email to the Site's access list.
- Ideas: an eye toggle to hide a readout line; stock alerts (Worker alert-monitor would need fapi); TOTAL legs such as `TOTAL3/BTCUSDT`; confirm unattended CoinGecko sampling.
- Open: no friend invitation emails have been sent.

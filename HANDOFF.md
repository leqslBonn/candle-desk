# Candle Desk

Last agent · Codex · 2026-12-09 (Bangkok) · Live Site v22 · Release `e910cd60a7ce31e30f701740da7b6546935a3ed9` (app changes through `6bb2df9`).

## Done

- Published to the [existing ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site). The client and Worker shipped together so the shared state schema accepts `.P` keys in drawings, favorites, and layouts. This release has no D1 migration.
- The owner set the Site link to Public on 9 Dec. Guests can open the chart. Saving and syncing personal data uses each visitor's ChatGPT account.
- The watchlist has separate คริปโต, หุ้น, and ทอง·น้ำมัน tabs. Stocks and commodities use Binance Futures perpetual contracts. Stocks have Tech, ETF, and All groups. See `src/futures-markets.ts`, `src/market-picker.ts`, and `src/binance.ts`.
- Ratios support stock and commodity legs such as `NVDA/QQQ` and `BTC/QQQ`. Compare supports BTC vs QQQ. Alerts and watchlist ordering stay crypto-only. See `src/ratio.ts`, `src/comparison.ts`, and `src/state-schema.ts`.
- Indicator readouts overlay the top left of the chart in 11px. The chevron collapses them, and each line has settings and remove controls. See `src/readout-toggle.ts`, `src/readout-actions.ts`, and `src/advanced-studies.ts`.
- A one-finger drag on a phone price axis stretches the scale. Vertical swipes over candles still scroll the page. See `src/touch-price-scale.ts`.
- Previous BTC On-chain, Volume Profile, and TOTAL charts remain in the app. TOTAL uses CoinGecko samples collected since launch. The browser fallback was verified in v21.

## Verification

- `npm run check`, `npm run build`, and `node --test scripts/*.test.mjs` all passed (25 tests).
- On v22, the stock tab displayed NVDA quotes and the commodity tab listed gold, silver, and WTI. NVDA and NVDA/QQQ displayed ราคาสด, which the feed sets only after it has history and receives a valid WebSocket candle. The chart reported synced.
- The deployed chart fit a narrow phone-width viewport without horizontal overflow. Claude's synthetic touch test at 375 px verified axis stretching and unaffected candle-area swipes. A physical phone check is still pending.
- After the access change, the chart home returned HTTP 200 without sign-in. `/api/state` returned HTTP 401 without sign-in and returned saved items in the existing signed-in session.

## Next

- Confirm the price-axis gesture on a physical phone.
- TOTAL legs such as `TOTAL3/BTCUSDT` and unattended CoinGecko sampling stay open. Stock alerts would need a Binance Futures path.

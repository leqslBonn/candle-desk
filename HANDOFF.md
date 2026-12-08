# Candle Desk

Last agent · Claude · 2026-12-08 (Bangkok) · Local commits `9afb5cd`, `58f2c58`, `5b86bb5` (not deployed).
Verified live release · commit `5260fd1` on the [existing private ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site), published by Codex.

## Live as of `5260fd1`

- Ratio search: `ETH/BTC` or `ETHUSDT/BTCUSDT`. Open and close divide prices from matching bars, and H~ and L~ are estimates.
- TOTAL, TOTAL2 and TOTAL3 charts use CoinGecko global samples in USD billions, stored in D1 (migration `0003_market_cap`). Collection started at launch, and a browser fallback submits a sample when the Worker cannot.

## Local, waiting for deploy: `9afb5cd`, `58f2c58`, `5b86bb5`

- Indicator readouts no longer run as one long ribbon above the chart that scrolls off to the right. They sit over the chart's top-left, one line per indicator, TradingView style.
- Lines, in order: EMA, RSI, SMA 20/50/200, BB, VWAP, MACD, CDC, MVRV, BTC cost basis, VRVP, Pine.
- `5b86bb5`: the user found 12px with backing boxes too big, so lines are 11px, tight, with no boxes; a chart-coloured text halo keeps them legible. Links and buttons stay clickable, and the rest lets the mouse through to the chart.
- `58f2c58`: a chevron at the top of the readouts collapses them all, TradingView style. Collapsed, it shows how many lines are hidden. The choice is kept in localStorage (`candle-desk.readouts.v1`), in `src/readout-toggle.ts`.
- The "load older" button moved to the top centre of the chart.
- This change is client-only: no Worker or D1 changes. A deploy still publishes client and Worker together as usual.

## Files changed in `9afb5cd`

- `index.html`: `.study-readouts` moved inside `.chart-stage`, right after `#chart`.
- `src/advanced-studies.ts`: `paintLegend` builds one `.study-line` per study.
- `src/style.css`: absolute overlay rules for `.study-readouts`; the old ribbon scroll rule is removed; `.older-tools` is centred.

## Verification

- `npm run check`, `npm run build` and `node --test scripts/*.test.mjs` all passed (20/20).
- Vite preview with all studies on:
  - at 1600×900, 9 stacked lines with no overlap, inside the price scale;
  - the mobile preset (375 wide) and the light theme are also readable.

## Next

- Codex: publish `5b86bb5` (includes `9afb5cd`, `58f2c58`) to the same Site, then check the readouts on the live chart.
- Confirm unattended CoinGecko sampling before relying on continuous TOTAL history.
- TOTAL legs such as `TOTAL3/BTCUSDT` are still pending.

## Open questions

- Friend invitation emails: none have been sent.

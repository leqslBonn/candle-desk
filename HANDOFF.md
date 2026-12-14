# Candle Wolf (Candle Desk)

Last agent · Claude · 2026-12-14 Bangkok · production `dpl_EpD85fHe4jYFYAL1F8tX6gcmQTds` = `442a8ab` (bundle `chart-D-7vwIDj.js`). Previous `dpl_7ZmXpCJLA9G78rJcXAiqKHU4uFfp` (`3a5355b`). Local `main` matches production.
Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_8uqQjrzcQ55QpHyjEUj7DJe2gLzj` = `98e47c9`. Previous production `dpl_BLGhLW7PmX3xJd8nUS1LGeiV8BoK` (`7fe263b`, S round). Checked on production: BTC 45m (button shows 45m), ETH 2d at 375×812 (header 95 px, chart 597 px, countdown 19:09:53 to 00:00 UTC 15 Dec, 1d source pages of 1,000). A git push does not deploy; deploy with the Vercel connector `create_deployment` (team `team_GnsAjrVeFLelWqAmiF7ZKfZZ`, project `prj_F1OwPDQZoU1PAjIyE55rOiGvoqP6`, gitSource sha) only after the owner says so.

## M round (live)

- `6c5b850` VWAP band: ±1 volume-weighted stdev of hlc3, green lines plus fill that restarts each UTC day (`src/band-fill.ts` groups).
- `83eb5e9` CDC ActionZone V3: Smoothing input (xsmooth, default 1) and fixed timeframe 1h/4h/1d/1w. Fixed mode fetches 500 HTF klines, uses the previous closed HTF bar (like `f_secureSecurity`), step lines. Zones compare the smoothed price.
- `ee25d78` Heikin Ashi chart style; studies, alerts, drawings stay on real prices; the countdown follows the HA close.
- `d674ad6` 1M interval: calendar-month boundaries via `candleClose`/`barsBetween`/`addBars` in `src/timeframes.ts`. Picker: capital `M` = months.
- `bda4d60` Custom intervals (TradingView-like): type 45, 45m, 2d, 2w… in the timeframe picker (I). Built by `mergeIntoBuckets` (`src/custom-candles.ts`) from the largest Binance interval that divides the size. Intraday sizes must divide a day; d ≤ 30, w ≤ 12 (weeks start Monday). No websocket: polls every 12 s. The timeframe button shows the current interval when it is not a quick button. Forex and market-cap charts keep fixed lists.
- `3797f67` Phone layout (owner asked): pair, price and change on one row, status dot only, 28 px tool buttons, 26 px drawing buttons, 10 px axis numbers; header 164 → 95 px, chart 552 → 597 px at 375×812. Fixed the selected custom-interval timeframe button (white text on white).
- `55ec501` Self-review fixes: fixed-timeframe CDC clears the old symbol's EMAs and retries failed loads (once a minute); custom intervals poll 500-candle pages; prefetch covers 1M.

## Verification (local preview, port 8787)

- TypeScript clean, 42/42 tests (`node --test scripts/*.test.mjs`, after `npm run build`).
- BTC 15m VWAP legend and bands; CDC fixed 1d on 1h (one 1d klines request, red/blue step lines); smoothing 3; Heikin Ashi on 1h; 1M ("Dec 2026", countdown 18d 7h).
- BTC 45m via picker "45"+Enter: 15m source, older pages load and join without gaps (back to 2 Dec), polling pages 500. ETH 2d by URL: countdown 1d 7h, no console errors.
- Not verified: CDC fixed mode against TradingView numbers; VWAP band values vs TradingView (its band default could not be confirmed from docs); real phones (only a 375×812 emulation was checked: 45m picker, HA, VWAP, CDC fixed); fixed timeframe restore after reload looked unrestored once, not investigated.

## Next

- Production not yet checked by hand for 1M, Heikin Ashi, VWAP band and CDC fixed (all checked locally).
- `685d7a3` (live in `3a5355b`): a link to another pair no longer loads BTC first. Startup waits for the pair directory (8 s fallback to BTC). Checked locally: ETH 4h and NVDAUSDT.P send one klines request; ETH/BTC ratio two (both legs); an unknown symbol falls back to BTC. The 8 s fallback was not triggered in a test.
- Live in `442a8ab`: `3b4e002` stops visibility/online/retry from loading BTCUSDT 1h while the chart still waits (seen once on production: the tab became visible during the wait). Checked locally with repeated visibilitychange and online events, and on production: ETH 4h sends one klines request.
- Behaviour change to mention: a bare number + Enter in the picker now means minutes (4 → 4m, not 4h), as on TradingView.
- Remaining plan after M: L-round items from the audit report [docs/tradingview-audit-2026-12-13.html](docs/tradingview-audit-2026-12-13.html).

## Still open from before

- Thai stocks paused per owner. Google OAuth External/Testing. Neon Free `iad1`. Optional `COINGECKO_DEMO_API_KEY`.
- Confirm the GitHub TOTAL sampler runs (`.github/workflows/sample-market-cap.yml`); public-repo schedules stop after 60 days without activity.
- Real-phone speed, LINE/Facebook share previews, alert chime and notifications are unverified.

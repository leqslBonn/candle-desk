# Candle Wolf (Candle Desk)

Last agent · Codex · 2027-01-02 Bangkok

## Local change
- App commit `e0002ee` adds sortable headers to the watchlist in `index.html`, `src/market-picker.ts` and `src/style.css`.
- Click a header to sort by symbol, price, 24h price change, or 24h percentage change. Click it again to reverse the direction. The wide desktop table shows all four columns.
- Sorting applies to the current market section and its filtered rows during the session. It leaves the saved watchlist arrangement intact. Rows without a numeric value stay at the bottom in either direction.
- Verified TypeScript, worker build, Vercel build and all 57 automated tests. Chrome checked all four columns in both directions, search, favorites, and section switching with mocked Binance data. Also checked sorting at 375 px in English.

## Verified production
- `dpl_BxydL18CBFqRiZbJF2ztb3hw7WN6` = `c7752ec` (verified 2026-12-31 Bangkok). Fills the newest Thai daily close using the quote when Yahoo blanks it. Seven listings showed the 30 Dec bar. `def764c` records the deployment.
- Local sorting changes are pending a release. The ETF workflow writes to main daily. Pull before working. Pushing alone does not deploy. Deploy only on the owner's instruction via the Vercel connector with the Candle Desk project and the intended GitHub SHA.

## Existing features and open checks
- Thai stock charts cover 915 SET and mai listings with Thai names and logos. Quotes come from Yahoo Finance with an approximately 15-minute delay. Market-hours updates are unverified. Public-display permission from Yahoo, SET and logo hosts is unresolved. Settrade was contacted on 12 Dec.
- Strategy BTC cost basis comes from Strategy's filing ledger. US spot ETF cost basis is rebuilt by the daily GitHub workflow, and the chart reads the latest JSON from GitHub. Both are BTC-only studies. Full Farside data remains in the public repo.
- Google OAuth remains External/Testing. Monitor the GitHub TOTAL sampler. Real-phone performance, share previews, alert sound and notifications, and Windows taskbar rendering still need a check.
- Previous release IDs, architecture notes, and checks are in `git show def764c:HANDOFF.md`.

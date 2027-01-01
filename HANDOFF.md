# Candle Wolf (Candle Desk)

Last agent · Codex · 2027-01-02 Bangkok

## Local change
- App commit `ee6142b` remembers the last watchlist sort column and direction in the same browser. `src/market-picker.ts` stores separate preferences for Crypto, Stocks, and Gold & Oil. Older sessions and invalid preferences use the default order. Pending production release.
- TypeScript, both builds and all 57 automated tests passed. Chrome with mocked Binance data restored the sort after reload in all three sections and in a new tab at 375 px. An invalid saved column fell back to the default order.

## Verified production
- [Candle Wolf](https://candle-wolf.vercel.app/) serves `dpl_63JzEQfV31gNTKzmn2VWCmKZRueq` = app commit `e0002ee` (2027-01-02 Bangkok, deployed on the owner's instruction). Vercel reported Ready and assigned the production domain.
- The release adds sortable watchlist headers in `index.html`, `src/market-picker.ts` and `src/style.css`.
- Click a header to sort by symbol, price, 24h price change, or 24h percentage change. Click it again to reverse the direction. The wide desktop table shows all four columns.
- Sorting applies to the current market section and its filtered rows during the session. It leaves the saved watchlist arrangement intact. Rows without a numeric value stay at the bottom in either direction.
- Homepage and `/api/ready` returned HTTP 200. Chrome on the production domain checked all four columns in both directions, search, favorites, and section switching with mocked Binance data. Sorting also passed at 375 px in English. No errors or fatal entries appeared in the new release's runtime log scan. TypeScript, both local builds and 57 automated tests passed before release.
- Previous production `dpl_BxydL18CBFqRiZbJF2ztb3hw7WN6` = `c7752ec` (verified 2026-12-31 Bangkok). Fills the newest Thai daily close using the quote when Yahoo blanks it. Seven listings showed the 30 Dec bar. `def764c` records that deployment.
- The ETF workflow writes to main daily. Pull before working. Pushing alone does not deploy. Deploy only on the owner's instruction via the Vercel connector with the Candle Desk project and the intended GitHub SHA.

## Existing features and open checks
- Thai stock charts cover 915 SET and mai listings with Thai names and logos. Quotes come from Yahoo Finance with an approximately 15-minute delay. Market-hours updates are unverified. Public-display permission from Yahoo, SET and logo hosts is unresolved. Settrade was contacted on 12 Dec.
- Strategy BTC cost basis comes from Strategy's filing ledger. US spot ETF cost basis is rebuilt by the daily GitHub workflow, and the chart reads the latest JSON from GitHub. Both are BTC-only studies. Full Farside data remains in the public repo.
- Google OAuth remains External/Testing. Monitor the GitHub TOTAL sampler. Real-phone performance, share previews, alert sound and notifications, and Windows taskbar rendering still need a check.
- Previous release IDs, architecture notes, and checks are in `git show def764c:HANDOFF.md`.

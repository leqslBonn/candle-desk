# Candle Wolf (Candle Desk)

Last agent · Claude · 2026-12-31 Bangkok · production `dpl_A55M56LZQD4nxFT7GwHZzZ5dNoWE` = `9a4ec80` (Thai names, logos, labelled indicator toggle). Checked live: 915 rows with Thai names, first logos, GST and PTT candles, unknown symbol 400, Strategy route and `/api/ready` 200.
**Committed, not deployed:** Yahoo blanks the close of the newest daily bar after hours, so the live 1d/1w/1M/1y charts lack 30 Dec; `src/thai-candles.ts` now fills it from the market price (57/57 tests, 8 listings checked). Needs the owner's word to deploy.
Previous production `dpl_GxnHi7SNCf7rkAU7LHF3i2ZbQ9ix` = `0bfc3a0` (Thai stocks, public). Checked live: Yahoo answers Vercel; PTT, KBANK, SE-ED, YGG, CPNREIT, S&J, F&D, L&E return candles, unknown symbols 400, Strategy route and `/api/ready` 200.
Older production `dpl_xnfxMvJyNJHezRhNvu5AwRep9eoM` = `9b7d285` (includes Strategy route fix `46e91c6`). Checked on production: `/api/strategy-cost` 200 (132 rows, last 21 Dec $75,340 · 855,000 BTC), all 5 cost lines on BTC 1d, ETF JSON read from raw.githubusercontent.com (200).
Older production `dpl_7DBdA8sx4PNizjVtrULdkpwc57Mg` = `c326d2b` (Strategy route answered 400: Vercel's rewrite adds a query parameter). A git push does not deploy; deploy with the Vercel connector `create_deployment` (team `team_GnsAjrVeFLelWqAmiF7ZKfZZ`, project `prj_F1OwPDQZoU1PAjIyE55rOiGvoqP6`, gitSource github leqslBonn/candle-desk sha) only after the owner says so. The ETF workflow commits to main daily: pull before working.

## Thai stocks (owner asked 2026-12-29 to chart them "like tradingvibe.co")

- tradingvibe.co proxies Yahoo Finance (`PTT.BK`) through its own server and shows "15 min delayed". We call Yahoo ourselves; nothing of theirs is used.
- 915 listings (692 SET, 223 mai: shares, REITs, funds, ETFs; no depositary receipts or RABBIT.P) now open in our chart: หุ้นไทย dialog, stock search, favorites, layouts, drawings, `?symbol=PTT.BK`. Intervals 5m 15m 30m (60 days), 1h 4h (730 days), 1d 1w 1M 1y (all history, PTT from 2001). No alerts, compare, volume profile, second chart, SET index (Yahoo has no index history).
- `/api/thai-stock` (`worker/thai-stock.ts`, worker + Vercel, no account or DB): allowlist, 60 s memo, 30 s backoff. Parsing and merging in `src/thai-candles.ts`, list in `src/thai-stock-list.ts` (written by `node scripts/build-thai-list.mjs` from TradingView's public screener, since set.or.th refuses scripts; rerun for new listings), feed in `src/thai-feed.ts`.
- Live since 31 Dec: all 915 listings have a Thai name and a logo. Names come from Wikidata (CC0) plus checked overrides in `scripts/build-thai-list.mjs`; the script stops if a new listing lacks either. Logos are hotlinked from TradingView's symbol logo host (no permission confirmed), with issuer sites for BANPU, FINNO, FLE, ITD, QUICK, TIPAK and nine renamed companies (GST, ASTR, TL...). TradingView's mark still looks like the former company for QDC, EMPIRE, ROCTEC, and possibly MADAME, XBIO, TBSP, AS. All 915 images answered. Related funds share a sponsor's logo.
- Live since 31 Dec: the indicator text button on the chart is now labelled (ซ่อน / อินดิเคเตอร์ N), 28 px high on phones, and touch screens start with the text hidden (`src/readout-toggle.ts`). 56/56 tests; checked at 375×812.
- Checked on 8787: PTT 1d matches tradingvibe (38.80, +1.57 %, vol 79,556,904), all quick intervals except 1m, DELTA 1M, phone size, favorite, drawing after reload, back to BTC live. S&J, SE-ED, B-WORK, CPNREIT, YGG, 1DIV open; every listing answered on Yahoo 29 Dec. 55/55 tests, `build:vercel` passes.
- Owner first kept this local (29 Dec), then ordered the production release the same day, knowing the endpoint is unofficial and no public-display permission from Yahoo or SET was found. Not verified: updates during market hours. Yahoo reports zero volume for the first intraday bar of a day.

## Treasury cost basis (local, owner asked 2026-12-21)

- New BTC-only studies in the BTC On-chain group: Strategy (MSTR), all US spot BTC ETFs, IBIT, FBTC, GBTC. Legend shows avg cost, BTC held, date. State field `treasuryCosts` (optional, validated in `src/state-schema.ts`).
- Strategy: `/api/strategy-cost` (worker + Vercel, no account, no DB) proxies `api.strategy.com/v2/btc/ledgerData` (public JSON, no CORS) and returns the filing's own `avg_btc_cost_usd` per 8-K date. CDN 1 h, 15 min instance memo, 1 min failure backoff, query strings ignored (a cache-busting query only reaches the memo). Each figure is dated the day before its filing (8-K holdings are as of that day). Updates without a deploy.
- ETF: `public/btc-etf-costs.json`, built by `node scripts/build-etf-costs.mjs` from `data/farside-btc-etf-flows.csv` + Binance daily closes. Model (`src/etf-costs.ts`): inflow buys at UTC close, outflow sells at running average; GBTC starts with 619,220 BTC at the 10 Jan 2024 close; 26,935.84 BTC moved to Mini (BTC) on 31 Jul 2024. Total = sum of all 12 funds.
- Check: model total 1,165,827 BTC vs strategy.com `etfBtcHeld` 1,182,331 (−1.4 %); GBTC 30 Jul 2024 271,699 vs filing-implied 269,358 (+0.9 %, fees not modelled).
- ETF data is automatic: `.github/workflows/update-etf-costs.yml` runs 23:30 and 03:30 UTC (06:30 / 10:30 Bangkok), `scripts/fetch-farside.mjs` parses the page (`src/farside-html.ts`, refuses lost days/columns or >20 rewritten rows older than 30 days), rebuilds the JSON and commits both when changed. The chart reads the JSON from raw.githubusercontent.com (falls back to the bundled copy; later `lastFlow` wins), so no deploy is needed. Farside answers GitHub runners (probe run 50823180764) but returns 403 to the home IP. DefiLlama ETF API is Pro-only.

## Verification (local preview, port 8787)

- `npm run build:vercel` passes (run `npm run build` again before tests: it rewrites `dist`). TypeScript clean, 49/49 tests (`npm run build`, then `node --test scripts/*.test.mjs`); new `scripts/treasury-costs.test.mjs` and a Vercel route test (no account, no DATABASE_URL, query → 400, memo).
- BTC 1d and 4h: 5 lines and legend (Strategy $75,340 · 855,000 BTC as of 20 Dec; ETF $75,771; IBIT $80,751; FBTC $75,128; GBTC $49,696), no console errors. ETH 4h: group and legend hidden. Selection restored after reload.
- Phone 375×812: legend 101 px, five rows, readable, collapsible. Colours changed to mid tones for the light theme, but the light-theme screenshot did not switch, so contrast is not verified.
- Not verified: Vercel route on production, per-fund holdings vs issuer sites.
- The full Farside table is committed in `data/` of a public repo; owner may prefer to ship only the derived JSON.

## Next

- ETF workflow run 50825210377 (`48a5373`, push) passed: curl got Farside, rebuild reached Binance, no commit (no new flows). Node fetch was refused on the runner (run 50824951879), so the workflow downloads with curl. First real update expected at the 06:30 Bangkok run on 22 Dec. Watch the first scheduled runs. The runner fetches Binance from data-api.binance.vision; if that is ever blocked from US runners, the rebuild step fails and nothing is committed.
- From before: production hand-check of 1M, Heikin Ashi, VWAP band, CDC fixed; L-round items in [docs/tradingview-audit-2026-12-13.html](docs/tradingview-audit-2026-12-13.html).

## Still open from before

- Google OAuth External/Testing. Neon Free `iad1`. Optional `COINGECKO_DEMO_API_KEY`.
- Confirm the GitHub TOTAL sampler runs (`.github/workflows/sample-market-cap.yml`); public-repo schedules stop after 60 days without activity.
- Real-phone speed, LINE/Facebook share previews, alert chime and notifications are unverified.

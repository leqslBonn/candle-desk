# Candle Wolf (Candle Desk)

Last agent · Codex · 2026-12-12 (Bangkok) · App commit `00e5982`.

Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_8yWgeadArXDrnS4u9ZBXR9kGVhNn` · [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`.

## Done

- Published to the [existing ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site). The client and Worker shipped together so the shared state schema accepts `.P` keys in drawings, favorites, and layouts. This release has no D1 migration.
- The owner set the Site link to Public on 9 Dec. Guests can open the chart. Saving and syncing personal data uses each visitor's ChatGPT account.
- The watchlist has separate คริปโต, หุ้น, and ทอง·น้ำมัน tabs. Stocks and commodities use Binance Futures perpetual contracts. Stocks have Tech, ETF, and All groups. See `src/futures-markets.ts`, `src/market-picker.ts`, and `src/binance.ts`.
- Ratios support stock and commodity legs such as `NVDA/QQQ` and `BTC/QQQ`. Compare supports BTC vs QQQ. Alerts and watchlist ordering stay crypto-only. See `src/ratio.ts`, `src/comparison.ts`, and `src/state-schema.ts`.
- Indicator readouts overlay the top left of the chart in 11px. The chevron collapses them, and each line has settings and remove controls. See `src/readout-toggle.ts`, `src/readout-actions.ts`, and `src/advanced-studies.ts`.
- Both charts pan vertically and horizontally when a finger or mouse drags the candles. `src/price-pan.ts` unlocks price autoscale before the native pan and restores it after a horizontal-only gesture. The right axis still stretches, pinch still zooms, and swipes outside the chart scroll the page. Active drawing edits own their touch gesture.
- The chart header copies the current symbol and interval and offers a selectable link when Clipboard API access fails. Donate opens the owner-supplied Wallet of Satoshi receiving QR with a download option. The release serves the exact verified PNG, and both header buttons fit at 320 px and 390 px in Chrome.
- Market marks now include issuer logos, FX flag pairs and commodity icons. The searchable Thai Stocks panel has 24 companies and links to their SET charts on TradingView. The roadmap shows open work.
- Previous BTC On-chain, Volume Profile, and TOTAL charts remain in the app. TOTAL uses CoinGecko samples collected since launch. The browser fallback was verified in v21.

## Verification

- `npm run check`, `npm run build`, and `node --test scripts/*.test.mjs` all passed (25 tests).
- On v22, the stock tab displayed NVDA quotes and the commodity tab listed gold, silver, and WTI. NVDA and NVDA/QQQ displayed ราคาสด, which the feed sets only after it has history and receives a valid WebSocket candle. The chart reported synced.
- The latest Chrome touch test at 390×844 reproduced the old page scroll and verified candle pan up/down with the page fixed, horizontal time pan, pinch, price-axis stretch and scroll outside the chart. A physical phone check is pending.
- After the access change, the chart home returned HTTP 200 without sign-in. `/api/state` returned HTTP 401 without sign-in and returned saved items in the existing signed-in session.

## Vercel migration

- `leqslbonn/candle-desk` serves the public chart and install page on `candle-wolf.vercel.app`; the existing `candle-desk-kappa.vercel.app` public alias still serves the same release. Vercel Standard Protection covers the team alias and generated deployment URLs. `candle-desk.vercel.app` belongs to another project.
- The chart, install page, roadmap, favicon and PWA icons use the gold wolf and candle mark. `public/wolf.ico` serves the new `Candle Wolf.lnk` desktop shortcut; existing Chrome shortcuts were preserved. The Sites build now packages ICO as a binary asset.
- Google Cloud project `Candle Desk` (`custom-library-517213-f8`) has the `Candle Desk Web` OAuth client with callbacks for Candle Wolf and both prior Vercel aliases. Audience remains External/Testing. Auth.js requests only `openid profile email`. Production holds the credentials and session secret as sensitive variables.
- Neon Free `candle-desk-db` is linked to Vercel Production only, in `iad1` to match the default Vercel Function region. The one-time protected build `dpl_2LMFMoTC1oG5nhQ1bDELV6TRAjCa` applied `server/desk-schema.sql`. The live build uses the regular build command. Email verification is only needed for the Neon Console account.
- `src/account.ts` starts Google directly through Auth.js with its CSRF protection. `server/vercel.ts` validates the session and strips request-supplied identity. `npm run build:vercel` bundles the Vercel Function, and `npm run build` packages the Sites Worker.
- Live Chrome Google sign-in returned to Candle Wolf with `ซิงก์แล้ว` on the branding release. The current public URL serves `chart-CN1CgJNR.js`. Browser checks covered link copy and fallback, Thai symbol filtering, and the NVDA, gold and EUR/USD marks. TypeScript, both builds and all 30 local tests passed for the feature release. The final CSS-only adjustment passed the Vercel build.
- Personal data remains in Sites D1. A verified account-by-account transfer would be needed for previous drawings, history, layouts and favorites. Move CoinGecko samples separately. A second live Google account and alert delivery have not been tested.

## Next

- Thai stocks must load automatically. [Settrade Open API](https://developer.settrade.com/open-api/api-reference/reference/sdkv2/python/market-historical-data/2_getCandlestick) supports candles via a broker account, but public display from those credentials is unverified. [SET daily OAQ](https://www.set.or.th/app/online-data/oaq-data?lang=en) offers a separate redistribution route. [DataCedar](https://datacedar.com/terms) limits its free plan to internal use and [Twelve Data](https://twelvedata.com/exchanges) lists XBKK under Pro/Venture. Investing.com's widget configurator returned no PTT equity; Stockdio supports SET but raw-data display requires licensing. No qualifying free native feed or app release. Start with daily OHLCV for the 24 listed symbols once display rights are confirmed.
- Confirm chart gestures on a physical phone and add automatic indicator preference sync.
- TOTAL legs such as `TOTAL3/BTCUSDT` and unattended CoinGecko sampling stay open. Stock alerts would need a Binance Futures path.

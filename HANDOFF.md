# Candle Wolf (Candle Desk)

Last agent · Codex · 2026-12-10 (Bangkok) · App commit `0fcc7ce`.

Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_5CVLEaThHw7ALkbWdWEf6eb6NAHb` · [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`.

## Done

- Published to the [existing ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site). The client and Worker shipped together so the shared state schema accepts `.P` keys in drawings, favorites, and layouts. This release has no D1 migration.
- The owner set the Site link to Public on 9 Dec. Guests can open the chart. Saving and syncing personal data uses each visitor's ChatGPT account.
- The watchlist has separate คริปโต, หุ้น, and ทอง·น้ำมัน tabs. Stocks and commodities use Binance Futures perpetual contracts. Stocks have Tech, ETF, and All groups. See `src/futures-markets.ts`, `src/market-picker.ts`, and `src/binance.ts`.
- Ratios support stock and commodity legs such as `NVDA/QQQ` and `BTC/QQQ`. Compare supports BTC vs QQQ. Alerts and watchlist ordering stay crypto-only. See `src/ratio.ts`, `src/comparison.ts`, and `src/state-schema.ts`.
- Indicator readouts overlay the top left of the chart in 11px. The chevron collapses them, and each line has settings and remove controls. See `src/readout-toggle.ts`, `src/readout-actions.ts`, and `src/advanced-studies.ts`.
- A one-finger drag on a phone price axis stretches the scale. Vertical swipes over candles still scroll the page. See `src/touch-price-scale.ts`.
- Desktop left-drag on the candle pane now pans vertically as well as horizontally. `src/mouse-price-pan.ts` unlocks the price scale for native panning and restores auto scale after a horizontal-only gesture. Both charts use it.
- Previous BTC On-chain, Volume Profile, and TOTAL charts remain in the app. TOTAL uses CoinGecko samples collected since launch. The browser fallback was verified in v21.

## Verification

- `npm run check`, `npm run build`, and `node --test scripts/*.test.mjs` all passed (25 tests).
- On v22, the stock tab displayed NVDA quotes and the commodity tab listed gold, silver, and WTI. NVDA and NVDA/QQQ displayed ราคาสด, which the feed sets only after it has history and receives a valid WebSocket candle. The chart reported synced.
- The deployed chart fit a narrow phone-width viewport without horizontal overflow. Claude's synthetic touch test at 375 px verified axis stretching and unaffected candle-area swipes. A physical phone check is still pending.
- After the access change, the chart home returned HTTP 200 without sign-in. `/api/state` returned HTTP 401 without sign-in and returned saved items in the existing signed-in session.

## Vercel migration

- `leqslbonn/candle-desk` serves the public chart and install page on `candle-wolf.vercel.app`; the existing `candle-desk-kappa.vercel.app` public alias still serves the same release. Vercel Standard Protection covers the team alias and generated deployment URLs. `candle-desk.vercel.app` belongs to another project.
- The chart, install page, roadmap, favicon and PWA icons use the gold wolf and candle mark. `public/wolf.ico` serves the new `Candle Wolf.lnk` desktop shortcut; existing Chrome shortcuts were preserved. The Sites build now packages ICO as a binary asset.
- Google Cloud project `Candle Desk` (`custom-library-517213-f8`) has the `Candle Desk Web` OAuth client with callbacks for Candle Wolf and both prior Vercel aliases. Audience remains External/Testing. Auth.js requests only `openid profile email`. Production holds the credentials and session secret as sensitive variables.
- Neon Free `candle-desk-db` is linked to Vercel Production only, in `iad1` to match the default Vercel Function region. The one-time protected build `dpl_2LMFMoTC1oG5nhQ1bDELV6TRAjCa` applied `server/desk-schema.sql`. The live build uses the regular build command. Email verification is only needed for the Neon Console account.
- `src/account.ts` starts Google directly through Auth.js with its CSRF protection. `server/vercel.ts` validates the session and strips request-supplied identity. `npm run build:vercel` bundles the Vercel Function, and `npm run build` packages the Sites Worker.
- Live Chrome Google sign-in returned to Candle Wolf with `ซิงก์แล้ว`. The new header logo loaded at its expected size. Anonymous checks returned 200 for the chart, install page, manifest, app icon and `/api/ready`, and 401 for `/api/state`. TypeScript, both builds and all 27 local tests passed, including Postgres account isolation.
- Personal data remains in Sites D1. A verified account-by-account transfer would be needed for previous drawings, history, layouts and favorites. Move CoinGecko samples separately. A second live Google account and alert delivery have not been tested.

## Next

- Confirm the price-axis gesture on a physical phone.
- TOTAL legs such as `TOTAL3/BTCUSDT` and unattended CoinGecko sampling stay open. Stock alerts would need a Binance Futures path.

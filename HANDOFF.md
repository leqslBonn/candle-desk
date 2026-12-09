# Candle Desk

Last agent · Codex · 2026-12-09 (Bangkok) · Public ChatGPT Site v22 · Release `e910cd60a7ce31e30f701740da7b6546935a3ed9` (app changes through `6bb2df9`).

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

- The user chose Google login. Vercel project `leqslbonn/candle-desk` has a [protected staging deployment](https://candle-desk-djbrx2f8j-leqslbonn.vercel.app) (`dpl_ED2A2AFtY3QuDqmEtr4DgQFPefoB`). Keep staging until Google OAuth and storage are ready.
- Google Cloud project `Candle Desk` (`custom-library-517213-f8`) has its OAuth consent screen configured. The Web application client form is prepared for `https://candle-desk-leqslbonn.vercel.app/api/auth/callback/google`. Creating the client and storing its credentials in Vercel await owner confirmation.
- `npm run build:vercel` bundles the server Function for Vercel. `npm run build` still packages the Sites Worker. `worker/api.ts` shares app routes. Vercel validates the Auth.js Google session and strips caller-supplied Sites identity headers. `server/desk-schema.sql` defines the Postgres tables.
- TypeScript, both builds, and 27 local tests passed. Browser testing reproduced the immobile price axis and verified vertical pan, horizontal pan, and reset after the fix. Staging served the matching chart bundle. Google sign-in and storage health still need live configuration.
- Connect a dedicated Postgres database (Neon on Vercel is the intended option) and apply the schema. Enter `DATABASE_URL`, `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` directly in Vercel settings. Register the final domain's `/api/auth/callback/google` in Google Cloud. The Vercel dashboard Storage page requires owner sign-in.
- Personal data remains in Sites D1. Its site-scoped ChatGPT IDs differ from Google IDs. Prepare a verified account-by-account transfer for drawings, history, layouts, and favorites before switching. Migrate CoinGecko samples separately. Verify Google login, persistence, account separation, and alert delivery before promotion.

## Next

- Confirm the price-axis gesture on a physical phone.
- TOTAL legs such as `TOTAL3/BTCUSDT` and unattended CoinGecko sampling stay open. Stock alerts would need a Binance Futures path.

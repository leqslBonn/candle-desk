# Candle Wolf (Candle Desk)

Last agent · Codex · 2026-12-12 Bangkok · app commit `102a6a1`.
Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_7ch1jy9279hVRk3N2GQpofMQaob5`. Previous production `dpl_EBR69Qy4wrwKV96cPGAXX492eEti`, commit `e280681`. The [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) is on v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`.

## Done

- TOTAL, TOTAL2, and TOTAL3 now use server-fetched CoinGecko observations only. The browser no longer submits market data. Opening the chart triggers refresh, with a shared two-minute attempt gate and ten-minute sampling cadence. The old mixed-provenance table `market_cap_samples` is archived in place. Charts start the verified history in `market_cap_verified_samples`.
- Auth.js sign-out now posts with CSRF protection and verifies the session closed. Tabs on the same app origin/profile receive the sign-out event, clear cached private state and authenticated pending operations, and reload. Guest data remains local. Late responses cannot restore an ended session. Cloud state remains available after signing back in.
- Sync allows 120 reads and 40 writes per account per minute with atomic Postgres counters. The browser honors `429 Retry-After`. Vercel creates the two additive tables in a transaction under an advisory lock. The D1 definition is `drizzle/0004_secure_sync_market_cap.sql` for a future Sites release.
- New charts start at 1D. Shared URLs and saved layouts retain their specified interval. The transparent oversized taskbar wolf uses pixel-size ICO frames from 16 to 256 and separate any-purpose PWA PNGs. The existing local Desktop shortcut now points to `public/wolf-taskbar.ico`. A Windows/Chrome window already open can retain the previous icon until it is reopened or accepts the manifest icon update.
- Active indicators including CDC, EMA, RSI, BTC on-chain studies, Volume Profile, and the last Pine script automatically sync under `studies:active`. The chart, install, and roadmap pages still switch between Thai and English.

## Verification

- TypeScript, both builds, and all 30 tests passed. Postgres checks covered separate account quotas, atomic exhaustion, `Retry-After`, independent read/write budgets, and window reset. Market tests verify server ingestion, removal of client writes, and retained legacy rows.
- Chrome with real Auth.js and a test session verified two tabs, sign-out, an in-flight stale response, clearing private snapshot and queued edits, keeping guest data, a 429 retry, daily default, and an explicit 1H URL. The icon has a 27×27 solid mark at 32 px and a transparent background.
- Public Vercel home serves the locally tested `chart-Dsgqniop.js` and the new ICO matches byte-for-byte. Neon readiness returned 200 and guest state returned 401. In the existing signed-in Chrome session, live daily TOTAL showed a current numeric value, CoinGecko as the source, and Synced.
- On 12 Dec, Codex restored the running Windows Candle Wolf window, confirmed `Synced` on BTC/USDT 1D, closed it at the owner's request, and verified the old window had closed. The owner stopped Windows automation with Esc while Explorer was being used to open the shortcut. At the last observation, Candle Wolf had not reopened and actual taskbar rendering was still unverified.

## Next

- When the owner asks to resume the desktop check, first see whether Candle Wolf is already open. Launch `C:\Users\wongsakorn.p\Desktop\Candle Wolf.lnk` if needed, then check the actual Windows taskbar against the owner's screenshot. The shortcut points to the verified transparent `public/wolf-taskbar.ico`. A running or installed Chrome app can keep an older icon pending refresh or the Chrome app-update review.
- Thai stocks remain paused per the owner. The Settrade inquiry concerns free public display of daily OHLCV for 24 stocks. No paid plan requested.
- Google OAuth remains External/Testing in Cloud project `custom-library-517213-f8`. Auth.js uses production credentials and Neon Free in `iad1`. `COINGECKO_DEMO_API_KEY` is an optional server-only setting. Unattended Vercel sampling remains separate from on-demand fetching.
- Still open are a physical Android/iPhone pass, two real Google accounts on production, optional account-by-account migration from the original Site, TOTAL ratio legs, Vercel alerts, and CSP from the previous audit.

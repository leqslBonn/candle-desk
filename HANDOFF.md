# Candle Wolf (Candle Desk)

Last agent · Codex · 2026-12-12 Bangkok · app commit `e280681`.
Live · [Candle Wolf on Vercel](https://candle-wolf.vercel.app/) production `dpl_EBR69Qy4wrwKV96cPGAXX492eEti`. Previous Vercel release `dpl_F2tRkT4RnjX4G9qGkeohoRyhdupJ`, app commit `4c4fd98`. The [ChatGPT Site](https://candle-desk-bonn.leqslbonn.chatgpt.site) remains v22, release `e910cd60a7ce31e30f701740da7b6546935a3ed9`.

## Done

- The Windows favicon and installed app use a larger wolf mark. `public/wolf-app.ico` has native frames from 16 to 256 pixels, including 20/24/40 for display scaling. The manifest uses new 192/512 px PNGs for standard icons and the original padded 512 px image for maskable launchers. The Windows Desktop shortcut points to the new ICO. Existing Chrome app installs may show **Review app update** before applying an icon change.
- Live sync automatically saves active study choices to the account, including EMA/RSI/Volume, CDC settings and markers, BTC on-chain studies, Volume Profile settings, and the last run Pine script. Applying a named preset or layout also updates the active settings. Existing presets and layouts are preserved.
- Active settings use `studies:active` in the existing Desk state API and Postgres operation table. No schema migration. The guest workspace is stored separately, including settings read from the old device storage. Account switches restore the new account's values or account defaults. Cloud values are never written into the guest preference keys.
- The `EN` / `ไทย` control is in the chart, installation, and roadmap headers. It remembers the choice per browser and reloads the current page. The app retains the symbol, timeframe, and saved settings. The narrow chart header keeps all controls visible at 320 px.
- Source entry points are `src/active-studies.ts`, `src/state-store.ts`, `src/state-schema.ts`, `src/main.ts`, `src/language.ts`, `src/language-picker.ts`, `src/static-english.ts`, and `roadmap.html`. The UI writers provide Thai and English for dynamic tooltips, statuses, dialogs, and chart labels.

## Verification

- Icon checks measured the gold mark width at 16 px as 10 pixels (previously 8) and at 32 px as 22 (previously 16). TypeScript and both builds passed. The public favicon, manifest, and both PNGs were verified, and all three live icon files match the workspace bytes. Wallet of Satoshi Donate QR was decoded offline as LNURL. No email or explicit personal fields were present in the decoded link.
- TypeScript, the Sites build, the Vercel build, and all 30 tests passed. The Postgres test writes different settings to two account IDs, rejects a wrong-owner write, and verifies favorites stay private. Auth.js accepts two independently signed test sessions.
- Chrome using independent browser contexts and test accounts verified desktop-to-mobile CDC/EMA, same-device A→B→A switching, separate favorites, and English/Thai chart, install, and roadmap. In the 390×844 touch emulation, one-finger vertical pan moved the price scale with the page and time window fixed, and a horizontal drag moved time. The header fit at 320 px in both languages.
- The public URL serves `chart-C2K-qS62.js`, matching the local Vercel build. Home, Install, Roadmap, database readiness, and Auth.js Google provider returned 200. State API returned 401 to guests. Physical Android/iPhone and two real production Google logins remain unverified.

## Next

- Thai stocks are paused per the owner. The 24 existing TradingView links remain. On 12 Dec, Settrade received an inquiry about free public display of daily OHLCV, including cache/history terms. Resume only when requested and after verifying free public-display permission. No paid plan was requested.
- Google OAuth remains External/Testing in Cloud project `custom-library-517213-f8`. Auth.js uses Production credentials and Neon Free in `iad1`. Thai/English and automatic preferences are published to Vercel only.
- Old personal data remains in Sites D1. A verified account-by-account transfer is still pending. TOTAL3 ratio legs, scheduled CoinGecko sampling, and Vercel alert delivery also remain open.

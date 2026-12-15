# Trading Curve × Solana: the long tail, charted

**Live app:** [tradingcurve.com](https://tradingcurve.com) · **Charts:** [app.tradingcurve.com/chart](https://app.tradingcurve.com/chart)

Built for the **CoinGecko API × Superteam Long Tail hackathon** (December 2026).

Trading Curve is a professional charting platform for crypto traders. For this hackathon we brought the long tail of Solana into it: any Solana pool, the moment it exists, with live candles, a safety check before you buy, a DEX screener with a new pool radar, swaps and wallet sign-in, all without leaving the chart.

> **About this repository.** Trading Curve is a closed source product. This repository is a read-only excerpt of the Solana integration layer we built during the hackathon, published so the judges can review the work. It is not the full application and does not build on its own. See [LICENSE](LICENSE).

---

## Try it (no setup needed)

The full app is live, so judges can run everything in the browser. No account, wallet or API key is needed to look around.

1. Open **[app.tradingcurve.com/chart](https://app.tradingcurve.com/chart)**.
2. Press **Ctrl+K** (or **/**) and type a Solana token such as `bonk` or `wif`, or paste any token contract or pool address. Pick a pool from the results: it opens as a chart with live candles.
3. Next to the name in the legend, tap **Info** to open the token card with the checks before you buy.
4. Tap **Swap** to open **The Curve Swap** (Jupiter). Connecting a wallet is optional; you sign in your own wallet and Trading Curve never holds funds.
5. Open the **Solana DEX screener** at **[app.tradingcurve.com/chart?screener=dex](https://app.tradingcurve.com/chart?screener=dex)** (trending, new and top volume pools, plus the new pool radar).
6. To try **Sign in with Phantom**, use the Phantom button on the login page.

This repository is an excerpt of a closed source product, so it does not build on its own; the live app above is the way to run it.

---

## What we built

| Feature | What it does |
|---|---|
| **Any Solana pool on the chart** | Search by name or ticker, or paste a token contract or pool address. The pool opens as a chart with live candles, next to every indicator and drawing tool of the platform. |
| **Live candles** | OHLCV from the CoinGecko on-chain API (1m, 5m, 15m, 1h, 4h, 1D), with the forming candle updated from pool quotes every 15 seconds. |
| **Token card** | One tap on **Info**: price, 24h change, liquidity, volume, market cap, FDV, buys and sells, pool age, and the CoinGecko trust score. |
| **Checks before you buy** | Mint authority, freeze authority, honeypot flag, share held by the top 10 wallets, liquidity and holders, shown as clear pass or warning lines. |
| **Solana DEX screener** | Trending pools, brand new pools and top volume (60 pools each), sortable, with filters by liquidity and by DEX. |
| **New pool radar** | Optional alert that fires the moment a new pool matching your filters appears. |
| **The Curve Swap** | Swap any Solana token from the chart or the screener, powered by Jupiter (Jupiter Plugin, integrated mode). The user signs in their own wallet; Trading Curve never holds funds. |
| **Sign in with Phantom** | Passwordless login with a signed message (Sign In With Solana), verified on the server with ed25519. |
| **Phones** | The chart, the token card and the screener are laid out for phones too. |

## Screenshots

<p>
  <img src="docs/screenshots/chart.jpg" width="49%" alt="A Solana pool opened on the chart with live candles">
  <img src="docs/screenshots/token-card.jpg" width="49%" alt="Token card with the checks before you buy">
</p>
<p>
  <img src="docs/screenshots/dex-screener.jpg" width="49%" alt="Solana DEX screener">
  <img src="docs/screenshots/the-curve-swap.png" width="24%" alt="The Curve Swap powered by Jupiter">
  <img src="docs/screenshots/phone-token-card.jpg" width="20%" alt="Token card on a phone">
</p>

Screenshots were captured with sample data in a local build; the live app shows real CoinGecko data.

## How it uses the CoinGecko API

All market data for Solana pools comes from the **CoinGecko on-chain (GeckoTerminal) endpoints**, always called from our server so the API key never reaches the browser:

| Endpoint | Used for |
|---|---|
| `/onchain/search/pools?network=solana` | Search by name, ticker, token contract or pool address |
| `/onchain/networks/solana/pools/{address}` | Opening one pool |
| `/onchain/networks/solana/tokens/{address}/pools` | A token contract opens its most liquid pool |
| `/onchain/networks/solana/pools/multi/{addresses}` | Batched live quotes (up to 30 pools per call) |
| `/onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | Candles |
| `/onchain/networks/solana/tokens/{address}/info` | Token card: trust score, holders, mint and freeze authority, honeypot, socials |
| `/onchain/networks/solana/trending_pools`, `/new_pools`, `/pools?sort=h24_volume_usd_desc` | The three screener lists |

**Built to scale with the plan, not against it:**
- Every answer is cached in memory on the server and at the CDN (`s-maxage`), with times tuned per endpoint, so a thousand users watching the same pool cost one call.
- Quotes are batched with `pools/multi` and cached per pool, so lists never multiply calls.
- If the paid key fails (expired or revoked), the server falls back to the public API for a few hours on its own, so nothing breaks ([`coingecko.ts`](src/lib/market/coingecko.ts)).
- Every screen that shows this data carries **"Data by CoinGecko API"**.

## Architecture

```
Browser (Next.js, React)                     Server (Next.js route handlers on Vercel)
──────────────────────────                   ─────────────────────────────────────────
Chart (KLineChart) ── SolanaFeed ──────────▶ /api/solana/ohlcv     ─┐
Legend chips: Info, Swap                     /api/solana/quotes    │
Token card ───────────────────────────────▶  /api/solana/token     ├─▶ CoinGecko on-chain API
DEX screener + new pool radar ────────────▶  /api/solana/list      │   (key on the server only,
Symbol search ────────────────────────────▶  /api/solana/search    │    memory + CDN cache)
                                             /api/solana/pool     ─┘
The Curve Swap ── Jupiter Plugin (in the page; the user signs in their own wallet)
Sign in with Phantom ─────────────────────▶  /api/auth/solana/challenge, /login (ed25519 check)
```

## What is in this repository

```
src/
  lib/market/coingecko.ts         Host, key and automatic fallback for CoinGecko
  lib/market/solana-server.ts     CoinGecko on-chain calls, parsing and caching
  lib/market/solana-shared.ts     Types and helpers shared by server and browser
  lib/market/solana-client.ts     Browser hooks, token info and the Jupiter swap mount
  lib/market/solana-radar.ts      New pool radar
  lib/wallet-login/solana.ts      Sign In With Solana: ed25519 signature check
  app/api/solana/*                Route handlers (search, pool, quotes, ohlcv, list, token)
  app/api/auth/solana/*           Phantom sign-in (challenge and login)
  components/terminal/            Legend chips, token card, DEX screener, swap window
  components/app/SolanaLogin.tsx  Phantom button on the login page
```

These files import other parts of the platform (chart engine, terminal store, styles, account and session code) that are not published here.

## Team

Trading Curve. Contact through [tradingcurve.com](https://tradingcurve.com).

## License

Copyright © 2026 Trading Curve. All rights reserved. Published for review in the CoinGecko API × Superteam Long Tail hackathon only. See [LICENSE](LICENSE).

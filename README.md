# Solana Rotation Radar

Which Solana narratives are actually gaining capital, measured as **share of a tracked universe** rather than price.

**Live board:** https://kulijarno.github.io/solana-rotation-radar/ · **Demo (89s):** [screenshots/demo.mp4](screenshots/demo.mp4)

The board has one row per narrative (RWA, DeFi, AI & Agents, DePIN, Memecoins, Solana Memecoins, Gaming, Liquid Staking), ranked by the change in its share of tracked market cap over 24 hours, 7 days or 30 days. Each row opens a detail page with the tokens inside that narrative. A separate page reads any Solana wallet and shows which narratives its tokens are exposed to.

Built for the **Long Tail** hackathon by CoinGecko API and Superteam, entered in the **Analytics, Data & Media** track.

![Board](screenshots/01-board.png)

## Quick start

Requires Node.js 22.18 or later. No dependencies to install.

```bash
npm run fetch   # CoinGecko + Solana RPC -> data/snapshot.json
npm run build   # render the static site into dist/
npm run serve   # http://localhost:4173
```

`npm run fetch` needs no API key. It uses CoinGecko's public API with polite spacing and retries, which is rate limited, so a cold run takes a few minutes. With a key it uses the pro API and runs in seconds:

```bash
cp .env.example .env      # then set COINGECKO_API_KEY
```

The built site is plain HTML, CSS and JS with the snapshot inlined, so `dist/` can be served by anything, including `file://`.

## How the CoinGecko API is used

| Endpoint | What it feeds |
| --- | --- |
| `/coins/categories` | resolves each narrative to a live CoinGecko category id, so a renamed or retired category is caught instead of silently returning the whole market |
| `/coins/markets?category=…&price_change_percentage=24h,7d,30d` | the top 60 tokens per narrative with market cap, price, volume and 24h/7d/30d changes: the whole board is computed from this |
| `/coins/list?include_platform=true` | maps each tracked token to its Solana mint address, which is what makes the wallet page possible |
| `/global`, `/simple/price` | market context and the SOL price shown in the header |

Every number on the board is derived from those responses. Nothing is hardcoded except the list of narratives to look for.

## How Solana is used

- **Onchain data, at build time**: `getEpochInfo`, `getVoteAccounts`, `getSupply` and `getRecentPerformanceSamples` from Solana mainnet RPC produce the onchain pulse (epoch and progress, active and delinquent validators, active stake, circulating supply, average throughput).
- **Onchain data, in the browser**: the wallet page takes any Solana address, calls `getTokenAccountsByOwner` and `getBalance` on Solana mainnet RPC, matches the SPL mints against the tracked token set, and aggregates the wallet's value into narrative exposure.
- **Solana-native universe**: the tracked tokens include a dedicated Solana memecoin category plus the Solana mint of every multichain token in the set, so the wallet view only counts what actually lives on Solana.

## The calculation

For narrative *n* and window *w*:

1. `M(n) = Σ market_cap` over the narrative's tracked tokens.
2. `M₀(n) = Σ market_cap / (1 + change_w)` per token, using that token's own change over the window.
3. `share(n) = M(n) / Σ M` and `share₀(n) = M₀(n) / Σ M₀`.
4. `Δ(n) = share(n) − share₀(n)`, in percentage points.

A narrative can gain dollars and lose share. That is the signal the board is built to show.

## What it cannot tell you

- It is a **tracked universe**, not the whole market: top 60 tokens per narrative, so share means share of that set.
- Implied past market caps are **back-solved from price change**, so they assume supply was roughly flat over the window. Tokens with heavy emissions or burns drift.
- CoinGecko categories **overlap**, so narratives are not mutually exclusive.
- It describes rotation that already happened. It is not a forecast and not financial advice.

## Layout

```
scripts/fetch-data.mjs   data collection (CoinGecko + Solana RPC)
scripts/build.mjs        static site generator
scripts/serve.mjs        local preview server
scripts/lib/cg.mjs       CoinGecko client: pro/public switch, cache, backoff
scripts/lib/rpc.mjs      Solana RPC client
web/style.css, web/app.js  the site's assets, copied into dist/
data/snapshot.json       the last snapshot
```

## Data attribution

Market data by [CoinGecko API](https://www.coingecko.com/en/api). Onchain data from Solana mainnet RPC. Prices and market caps are point-in-time and refresh when the snapshot is rebuilt.

## License

MIT

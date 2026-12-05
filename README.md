# QRAFT Quantum Exposure Index

**How much of Solana hangs on one key?**

Live: **https://qraftchain.com/qday/index** · Single-token scanner: **https://qraftchain.com/qday/scan**

On Solana, every wallet address is an Ed25519 public key. A large enough quantum computer could derive the private key behind it with Shor's algorithm. This project measures, every day, how much token value and liquidity depends on a single such key.

Built for the Superteam × CoinGecko **Long Tail** hackathon (Analytics, Data & Media).

## What it does

1. **Universe & prices (CoinGecko API).** `/coins/list?include_platform=true` maps coins to their Solana mint. `/coins/markets?category=solana-ecosystem` gives prices and market caps. Categories (`solana-meme-coins`, `stablecoins`, `real-world-assets-rwa`, `xstocks-ecosystem`, `tokenized-products`) power the filters.
2. **Value on Solana.** On-chain supply × CoinGecko price, capped at circulating market cap, so multi-chain and mostly-locked tokens are not overstated. The top 100 by this value are scanned.
3. **On-chain scan (Solana mainnet), per token:**
   - mint, freeze and Token-2022 permanent-delegate authorities: single Ed25519 key, multisig, program (PDA) or revoked;
   - the largest pools (via DexScreener) and who can upgrade each pool's program;
   - who controls the liquidity: LP-token holders and burned LP (PumpSwap, Raydium AMM v4 / CPMM, Meteora DAMM v1), position owners (Meteora DAMM v2), largest positions (Orca Whirlpool, Raydium CLMM, Meteora DLMM, approximate).
4. **Grade A–F** per token, headline numbers and a daily history. Stablecoins and tokenized assets are reported apart: their issuers keep control by design.

## Run it

```bash
npm install
SOLANA_RPC=https://your-mainnet-rpc COINGECKO_API_KEY=optional node src/build.mjs 100
```

The result is written to `out/qindex.json`. `web/` holds the public pages (`idx.html`, `scan.html`).

## Limits

Structure, not code bugs: this is not a security audit and not financial advice. Concentrated-liquidity pools use their 30 largest positions, an approximation. No quantum computer can break Ed25519 today; the index measures exposure for the day one can.

## About QRAFT

QRAFT is a post-quantum vault program live on Solana mainnet: funds only move with an SLH-DSA signature (NIST FIPS 205). https://qraftchain.com · X: [@Qraftchaindcom](https://x.com/Qraftchaindcom)

Data by [CoinGecko API](https://www.coingecko.com/en/api).

License: MIT

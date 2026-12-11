import fs from 'node:fs';
import { cg, usingKey } from './lib/cg.mjs';
import { solanaOnchain } from './lib/rpc.mjs';

const SIX_HOURS = 6 * 60 * 60 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Solana-relevant narratives. A category is picked when its id or name matches
// one of these patterns; everything unmatched is ignored.
const NARRATIVES = [
  { key: 'solana-meme', label: 'Solana Memecoins', match: /^solana-meme-coins$/ },
  { key: 'ai', label: 'AI & Agents', match: /artificial-intelligence|^ai-agents?$|ai-agent/ },
  { key: 'depin', label: 'DePIN', match: /^depin$|decentralized-physical/ },
  { key: 'rwa', label: 'RWA & Tokenized Stocks', match: /real-world-assets|tokenized-stocks|rwa/ },
  { key: 'memes', label: 'Memecoins', match: /^meme-token$|solana-meme/ },
  { key: 'defi', label: 'DeFi', match: /^decentralized-finance-defi$/ },
  { key: 'gaming', label: 'Gaming', match: /^gaming$|gamefi/ },
  { key: 'lst', label: 'Liquid Staking', match: /liquid-staking/ },
];

async function main() {
  const snapshot = { generatedAt: new Date().toISOString(), usingKey };

  const categories = await cg('/coins/categories', { name: 'categories', maxAgeMs: SIX_HOURS });
  snapshot.categoriesFetched = categories.length;

  const picked = [];
  for (const n of NARRATIVES) {
    const hit = categories.find((c) => n.match.test(c.id) || n.match.test(String(c.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')));
    if (hit) picked.push({ ...n, id: hit.id, name: hit.name, marketCap: hit.market_cap, change24h: hit.market_cap_change_24h });
  }
  snapshot.narratives = picked;
  process.stdout.write(`narratives: ${picked.map((p) => `${p.label}=${p.id}`).join(', ')}\n`);

  if (!fs.existsSync('data/raw/global.json')) await sleep(6000);
  const global = await cg('/global', { name: 'global', maxAgeMs: SIX_HOURS });
  snapshot.global = {
    totalMarketCapUsd: global.data.total_market_cap.usd,
    totalVolumeUsd: global.data.total_volume.usd,
    marketCapChange24hPct: global.data.market_cap_change_percentage_24h_usd,
    btcDominance: global.data.market_cap_percentage.btc,
    updatedAt: global.data.updated_at,
  };

  if (!fs.existsSync('data/raw/sol-price.json')) await sleep(6000);
  const sol = await cg(
    '/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true&include_market_cap=true&include_24hr_vol=true',
    { name: 'sol-price', maxAgeMs: 60 * 1000 },
  );
  snapshot.sol = {
    priceUsd: sol.solana.usd,
    change24hPct: sol.solana.usd_24h_change,
    marketCapUsd: sol.solana.usd_market_cap,
    volume24hUsd: sol.solana.usd_24h_vol,
  };

  const sectors = [];
  for (const n of picked) {
    if (!fs.existsSync(`data/raw/markets-${n.key}.json`)) await sleep(7000);
    const markets = await cg(
      `/coins/markets?vs_currency=usd&category=${encodeURIComponent(n.id)}&order=market_cap_desc&per_page=60&page=1&price_change_percentage=24h,7d,30d`,
      { name: `markets-${n.key}`, maxAgeMs: SIX_HOURS },
    );
    const coins = (Array.isArray(markets) ? markets : [])
      .filter((c) => c.market_cap && c.current_price)
      .map((c) => ({
        id: c.id,
        symbol: (c.symbol || '').toUpperCase(),
        name: c.name,
        image: c.image,
        price: c.current_price,
        marketCap: c.market_cap,
        volume24h: c.total_volume,
        rank: c.market_cap_rank,
        ch24h: c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h ?? null,
        ch7d: c.price_change_percentage_7d_in_currency ?? null,
        ch30d: c.price_change_percentage_30d_in_currency ?? null,
      }));
    sectors.push({ ...n, coins });
    process.stdout.write(`  ${n.label}: ${coins.length} coins\n`);
  }
  snapshot.sectors = sectors;

  try {
    snapshot.solana = await solanaOnchain();
  } catch (err) {
    process.stderr.write(`solana rpc failed: ${err.message}\n`);
    snapshot.solana = null;
  }

  fs.mkdirSync('data', { recursive: true });
  fs.writeFileSync('data/snapshot.json', JSON.stringify(snapshot, null, 2));
  process.stdout.write(`snapshot written: ${snapshot.sectors.length} sectors, key=${usingKey}\n`);
}

main().catch((err) => { process.stderr.write(`${err.stack}\n`); process.exit(1); });

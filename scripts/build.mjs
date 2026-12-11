import fs from 'node:fs';
import path from 'node:path';

const snap = JSON.parse(fs.readFileSync('data/snapshot.json', 'utf8'));
const coinlist = JSON.parse(fs.readFileSync('data/raw/coinlist.json', 'utf8'));

const OUT = 'dist';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'sector'), { recursive: true });

const WINDOWS = [
  { key: '24h', label: '24 hours', field: 'ch24h' },
  { key: '7d', label: '7 days', field: 'ch7d' },
  { key: '30d', label: '30 days', field: 'ch30d' },
];

const coinById = new Map(coinlist.map((c) => [c.id, c]));
const mintMap = {};
for (const s of snap.sectors) {
  for (const c of s.coins) {
    const entry = coinById.get(c.id);
    const mint = entry?.platforms?.solana;
    if (mint) mintMap[mint] = { id: c.id, symbol: c.symbol, name: c.name, sector: s.key, sectorLabel: s.label, price: c.price, marketCap: c.marketCap };
  }
}

function pastMcap(coin, field) {
  const ch = coin[field];
  if (ch === null || ch === undefined || !Number.isFinite(ch)) return null;
  return coin.marketCap / (1 + ch / 100);
}

function boardFor(field) {
  const rows = snap.sectors.map((s) => {
    const now = s.coins.reduce((a, c) => a + c.marketCap, 0);
    let past = 0;
    let covered = 0;
    for (const c of s.coins) {
      const p = pastMcap(c, field);
      if (p !== null) { past += p; covered += 1; }
    }
    return { key: s.key, label: s.label, id: s.id, now, past, covered, coins: s.coins };
  });
  const totalNow = rows.reduce((a, r) => a + r.now, 0);
  const totalPast = rows.reduce((a, r) => a + r.past, 0);
  return rows
    .map((r) => {
      const shareNow = totalNow ? r.now / totalNow : 0;
      const sharePast = totalPast ? r.past / totalPast : 0;
      const sane = (c) => Number.isFinite(c[field]) && c.marketCap >= 5e6 && Math.abs(c[field]) < 1000;
      const mover = [...r.coins].filter(sane).sort((a, b) => b[field] - a[field])[0];
      const laggard = [...r.coins].filter(sane).sort((a, b) => a[field] - b[field])[0];
      return {
        key: r.key,
        label: r.label,
        id: r.id,
        shareNow,
        sharePast,
        deltaPp: (shareNow - sharePast) * 100,
        mcapNow: r.now,
        mcapChangePct: r.past ? (r.now / r.past - 1) * 100 : null,
        coins: r.coins.length,
        mover: mover ? { symbol: mover.symbol, name: mover.name, chg: mover[field] } : null,
        haystack: r.coins.map((c) => `${c.symbol} ${c.name}`).join(' ').toLowerCase(),
        laggard: laggard ? { symbol: laggard.symbol, name: laggard.name, chg: laggard[field] } : null,
      };
    })
    .sort((a, b) => b.deltaPp - a.deltaPp);
}

const boards = {};
for (const w of WINDOWS) boards[w.key] = boardFor(w.field);

const fmtUsd = (v) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${v.toFixed(a < 1 ? 4 : 2)}`;
};
const fmtPct = (v, digits = 1) => (v === null || v === undefined || !Number.isFinite(v) ? 'n/a' : `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`);
const fmtPp = (v) => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}pp` : 'n/a');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const generated = new Date(snap.generatedAt);
const stamp = generated.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const sol = snap.sol || {};
const onchain = snap.solana || {};

const payload = {
  generatedAt: snap.generatedAt,
  stamp,
  windows: WINDOWS.map((w) => ({ key: w.key, label: w.label })),
  boards,
  sol: { priceUsd: sol.priceUsd, change24hPct: sol.change24hPct, marketCapUsd: sol.marketCapUsd },
  solana: onchain,
  global: snap.global,
};

const head = (title, desc, extra = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="stylesheet" href="${extra}assets/style.css">
<link rel="icon" href="${extra}assets/favicon.svg" type="image/svg+xml">
</head>
<body>`;

const nav = (extra = '') => `<header class="topbar">
  <a class="brand" href="${extra}index.html"><span class="dot"></span>Solana Rotation Radar</a>
  <nav>
    <a href="${extra}index.html">Board</a>
    <a href="${extra}wallet.html">Wallet exposure</a>
    <a href="${extra}method.html">Method</a>
  </nav>
</header>`;

const footer = (extra = '') => `<footer class="site">
  <p><strong>Data:</strong> CoinGecko API (market caps, 24h/7d/30d changes) and Solana mainnet RPC (epoch, validators, throughput, supply). Prices and market caps are point-in-time and refresh when the snapshot is rebuilt.</p>
  <p>Attribution: market data by <a href="https://www.coingecko.com/en/api">CoinGecko API</a>. Built for the Long Tail hackathon by CoinGecko and Superteam. Not financial advice.</p>
  <p class="muted">Snapshot ${esc(stamp)} · ${snap.sectors.length} narratives · ${snap.sectors.reduce((a, s) => a + s.coins.length, 0)} tokens tracked</p>
</footer>
<script src="${extra}assets/data.js"></script>
<script src="${extra}assets/app.js"></script>
</body>
</html>`;

// ---------- index ----------
const indexHtml = `${head('Solana Rotation Radar — which narratives are gaining share', 'Tracked market-share rotation across Solana narratives, from CoinGecko data and Solana onchain stats.')}
${nav()}
<main>
  <section class="hero">
    <div>
      <h1>Which Solana narratives are gaining share?</h1>
      <p class="lede">A market-share board across ${snap.sectors.length} Solana narratives, rebuilt from CoinGecko API data and Solana onchain stats. Share is measured inside the tracked universe, so it answers "where is capital rotating" rather than "is the market up".</p>
    </div>
    <div class="solcard">
      <div class="label">SOL</div>
      <div class="price">${fmtUsd(sol.priceUsd)}</div>
      <div class="chg ${(sol.change24hPct || 0) >= 0 ? 'up' : 'down'}">${fmtPct(sol.change24hPct)} 24h</div>
      <dl>
        <div><dt>Epoch</dt><dd>${onchain.epoch ?? 'n/a'} <span class="muted">${onchain.epochProgressPct ?? ''}%</span></dd></div>
        <div><dt>Validators</dt><dd>${onchain.validatorsActive ?? 'n/a'}</dd></div>
        <div><dt>Throughput</dt><dd>${onchain.tps ? onchain.tps.toLocaleString('en-US') + ' TPS' : 'n/a'}</dd></div>
        <div><dt>Circulating</dt><dd>${onchain.circulatingSol ? (onchain.circulatingSol / 1e6).toFixed(2) + 'M SOL' : 'n/a'}</dd></div>
      </dl>
    </div>
  </section>

  <section class="controls">
    <div class="segmented" role="tablist" aria-label="Window">
      ${WINDOWS.map((w) => `<button role="tab" data-window="${w.key}" class="${w.key === '7d' ? 'active' : ''}">${w.label}</button>`).join('')}
    </div>
    <input id="q" type="search" placeholder="Filter narratives or tokens…" aria-label="Filter narratives or tokens">
    <span class="hint" id="count"></span>
  </section>

  <section class="board" id="board" aria-live="polite"></section>

  <section class="two">
    <div class="panel">
      <h2>How to read this</h2>
      <p>Each row is one narrative. The filled bar is its share of the tracked universe now. The grey tick marks its share at the start of the selected window, so the gap between the two is the move.</p>
      <p><strong>Δ share</strong> is the change in percentage points. A narrative can rise in dollars and still lose share, which is the rotation signal this board is built for.</p>
      <p><a href="method.html">Method and limits →</a></p>
    </div>
    <div class="panel">
      <h2>Solana onchain pulse</h2>
      <dl class="grid">
        <div><dt>Epoch</dt><dd>${onchain.epoch ?? 'n/a'}</dd></div>
        <div><dt>Epoch progress</dt><dd>${onchain.epochProgressPct ?? 'n/a'}%</dd></div>
        <div><dt>Slot</dt><dd>${onchain.slot ? onchain.slot.toLocaleString('en-US') : 'n/a'}</dd></div>
        <div><dt>Validators active</dt><dd>${onchain.validatorsActive ?? 'n/a'}</dd></div>
        <div><dt>Delinquent</dt><dd>${onchain.validatorsDelinquent ?? 'n/a'}</dd></div>
        <div><dt>Active stake</dt><dd>${onchain.activeStakeSol ? (onchain.activeStakeSol / 1e6).toFixed(1) + 'M SOL' : 'n/a'}</dd></div>
        <div><dt>Total supply</dt><dd>${onchain.totalSol ? (onchain.totalSol / 1e6).toFixed(2) + 'M SOL' : 'n/a'}</dd></div>
        <div><dt>Avg throughput</dt><dd>${onchain.tps ? onchain.tps.toLocaleString('en-US') + ' TPS' : 'n/a'}</dd></div>
      </dl>
      <p class="muted">Read live from Solana mainnet RPC at build time (${esc(onchain.rpc || 'public endpoint')}).</p>
    </div>
  </section>
</main>
${footer()}`;

fs.writeFileSync(path.join(OUT, 'index.html'), indexHtml);

// ---------- sector pages ----------
for (const s of snap.sectors) {
  const rows = boards['7d'].find((b) => b.key === s.key);
  const rows24 = boards['24h'].find((b) => b.key === s.key);
  const rows30 = boards['30d'].find((b) => b.key === s.key);
  const totalMc = s.coins.reduce((a, c) => a + c.marketCap, 0);
  const sorted = [...s.coins].sort((a, b) => b.marketCap - a.marketCap);
  const top = sorted.slice(0, 12);
  const gainers = [...s.coins].filter((c) => Number.isFinite(c.ch7d)).sort((a, b) => b.ch7d - a.ch7d).slice(0, 3);
  const losers = [...s.coins].filter((c) => Number.isFinite(c.ch7d)).sort((a, b) => a.ch7d - b.ch7d).slice(0, 3);
  const dir = rows.deltaPp >= 0 ? 'gained' : 'lost';
  const note = `${s.label} ${dir} ${Math.abs(rows.deltaPp).toFixed(2)}pp of tracked share over 7 days, with its tracked market cap ${rows.mcapChangePct >= 0 ? 'up' : 'down'} ${Math.abs(rows.mcapChangePct).toFixed(1)}%. ${gainers[0] ? `${esc(gainers[0].symbol)} led the narrative at ${fmtPct(gainers[0].ch7d)} on the week` : ''}${losers[0] ? `, while ${esc(losers[0].symbol)} lagged at ${fmtPct(losers[0].ch7d)}` : ''}. Over 24 hours the same share moved ${fmtPp(rows24.deltaPp)}, and over 30 days ${fmtPp(rows30.deltaPp)}.`;

  const page = `${head(`${s.label} — Solana Rotation Radar`, `${s.label}: tracked market share, coins and 7-day rotation.`, '../')}
${nav('../')}
<main>
  <p class="crumb"><a href="../index.html">← Board</a></p>
  <h1>${esc(s.label)}</h1>
  <p class="lede">${note}</p>
  <section class="statrow">
    <div class="stat"><div class="label">Tracked market cap</div><div class="value">${fmtUsd(totalMc)}</div></div>
    <div class="stat"><div class="label">Share now</div><div class="value">${(rows.shareNow * 100).toFixed(2)}%</div></div>
    <div class="stat"><div class="label">Share 7d ago</div><div class="value">${(rows.sharePast * 100).toFixed(2)}%</div></div>
    <div class="stat ${rows.deltaPp >= 0 ? 'up' : 'down'}"><div class="label">Δ share 7d</div><div class="value">${fmtPp(rows.deltaPp)}</div></div>
    <div class="stat ${rows30.deltaPp >= 0 ? 'up' : 'down'}"><div class="label">Δ share 30d</div><div class="value">${fmtPp(rows30.deltaPp)}</div></div>
  </section>

  <section class="panel">
    <h2>Tokens in this narrative</h2>
    <table class="tokens">
      <thead><tr><th>#</th><th>Token</th><th class="num">Price</th><th class="num">Market cap</th><th class="num">24h</th><th class="num">7d</th><th class="num">30d</th><th class="num">Share of narrative</th></tr></thead>
      <tbody>
      ${top.map((c, i) => `<tr>
        <td class="muted">${i + 1}</td>
        <td><span class="sym">${esc(c.symbol)}</span> <span class="muted">${esc(c.name)}</span></td>
        <td class="num">${fmtUsd(c.price)}</td>
        <td class="num">${fmtUsd(c.marketCap)}</td>
        <td class="num ${(c.ch24h || 0) >= 0 ? 'up' : 'down'}">${fmtPct(c.ch24h)}</td>
        <td class="num ${(c.ch7d || 0) >= 0 ? 'up' : 'down'}">${fmtPct(c.ch7d)}</td>
        <td class="num ${(c.ch30d || 0) >= 0 ? 'up' : 'down'}">${fmtPct(c.ch30d)}</td>
        <td class="num">${totalMc ? ((c.marketCap / totalMc) * 100).toFixed(1) + '%' : 'n/a'}</td>
      </tr>`).join('')}
      </tbody>
    </table>
    <p class="muted">Top 12 by market cap, of ${s.coins.length} tokens tracked in this narrative (CoinGecko category <code>${esc(s.id)}</code>).</p>
  </section>

  <section class="two">
    <div class="panel"><h2>7-day leaders</h2><ul class="list">${gainers.map((c) => `<li><span class="sym">${esc(c.symbol)}</span> ${esc(c.name)} <span class="up">${fmtPct(c.ch7d)}</span></li>`).join('')}</ul></div>
    <div class="panel"><h2>7-day laggards</h2><ul class="list">${losers.map((c) => `<li><span class="sym">${esc(c.symbol)}</span> ${esc(c.name)} <span class="down">${fmtPct(c.ch7d)}</span></li>`).join('')}</ul></div>
  </section>
</main>
${footer('../')}`;
  fs.writeFileSync(path.join(OUT, 'sector', `${s.key}.html`), page);
}

// ---------- method ----------
const methodHtml = `${head('Method — Solana Rotation Radar', 'How the rotation board is calculated, and what it cannot tell you.')}
${nav()}
<main>
  <h1>Method</h1>
  <p class="lede">Every number on the board comes from two live sources and one formula. This page states both, so the board can be argued with.</p>
  <section class="panel">
    <h2>Data</h2>
    <ul class="list">
      <li><strong>CoinGecko API</strong> — <code>/coins/categories</code> to resolve each narrative to a CoinGecko category id, <code>/coins/markets</code> per category for the top 60 tokens by market cap with 24h, 7d and 30d price changes, <code>/global</code> for market context, and <code>/simple/price</code> for SOL.</li>
      <li><strong>Solana mainnet RPC</strong> — <code>getEpochInfo</code>, <code>getVoteAccounts</code>, <code>getSupply</code> and <code>getRecentPerformanceSamples</code> for the onchain pulse: epoch, validator counts, active stake, supply and throughput.</li>
    </ul>
  </section>
  <section class="panel">
    <h2>The share calculation</h2>
    <p>For each narrative <em>n</em> and each window (24h, 7d, 30d):</p>
    <ol class="list">
      <li>Tracked market cap now: <code>M(n) = Σ market_cap</code> over the narrative's tracked tokens.</li>
      <li>Tracked market cap at the start of the window: <code>M₀(n) = Σ market_cap / (1 + change)</code>, token by token, using that token's own change over the window.</li>
      <li>Share now: <code>s(n) = M(n) / Σ M</code>; share then: <code>s₀(n) = M₀(n) / Σ M₀</code>.</li>
      <li>Rotation: <code>Δ(n) = s(n) − s₀(n)</code>, reported in percentage points.</li>
    </ol>
    <p>The board sorts by Δ, so the top row is the narrative that took the most share from the others in that window. A narrative can be up in dollars and still lose share; that is the point of measuring share instead of price.</p>
  </section>
  <section class="panel">
    <h2>What it cannot tell you</h2>
    <ul class="list">
      <li><strong>It is a tracked universe, not the whole market.</strong> Only the top 60 tokens per narrative by market cap are counted, so share means "share of the tracked set". A token outside the top 60 is invisible to the board.</li>
      <li><strong>Implied past market caps are derived, not historical.</strong> <code>M₀</code> is back-solved from today's market cap and the token's price change, so it assumes supply did not move much over the window. Tokens with large emissions or burns drift.</li>
      <li><strong>Categories overlap.</strong> A token can sit in two CoinGecko categories, so the narratives are not mutually exclusive and shares can sum oddly at the edges.</li>
      <li><strong>Not a forecast.</strong> The board describes what already rotated. It does not predict the next rotation, and it is not financial advice.</li>
    </ul>
  </section>
  <section class="panel">
    <h2>Reproduce it</h2>
    <pre><code>npm run fetch   # CoinGecko + Solana RPC into data/snapshot.json
npm run build   # renders this site into dist/
npm run serve   # http://localhost:4173</code></pre>
    <p>With <code>COINGECKO_API_KEY</code> set in <code>.env</code> the fetcher uses the CoinGecko pro API; without it, the public API and slower polling.</p>
  </section>
</main>
${footer()}`;
fs.writeFileSync(path.join(OUT, 'method.html'), methodHtml);

// ---------- wallet ----------
const walletHtml = `${head('Wallet exposure — Solana Rotation Radar', 'Read any Solana wallet and see which narratives its tokens belong to.')}
${nav()}
<main>
  <h1>Wallet exposure</h1>
  <p class="lede">Paste a Solana address. The page reads its token accounts from Solana mainnet RPC, matches the mints against the ${Object.keys(mintMap).length} tracked tokens, and shows which narratives the wallet is actually exposed to.</p>
  <section class="controls">
    <input id="addr" type="text" placeholder="Solana address, e.g. 4fQg…Tcxa" aria-label="Solana address" spellcheck="false">
    <button id="go" class="primary">Read wallet</button>
    <span class="hint" id="wstatus"></span>
  </section>
  <section id="wout" class="board"></section>
</main>
${footer()}`;
fs.writeFileSync(path.join(OUT, 'wallet.html'), walletHtml);

fs.writeFileSync(path.join(OUT, 'assets', 'data.js'), `window.RADAR = ${JSON.stringify(payload)};\nwindow.MINTS = ${JSON.stringify(mintMap)};\n`);
for (const f of ['style.css', 'app.js']) {
  fs.copyFileSync(path.join('web', f), path.join(OUT, 'assets', f));
}
fs.writeFileSync(path.join(OUT, 'assets', 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#0b0f14"/><circle cx="16" cy="16" r="6" fill="#14F195"/><circle cx="16" cy="16" r="10" fill="none" stroke="#9945FF" stroke-width="2"/></svg>`);
fs.writeFileSync(path.join(OUT, 'data.json'), JSON.stringify(payload, null, 2));

console.log(`built: index, ${snap.sectors.length} sector pages, method, wallet, ${Object.keys(mintMap).length} mints mapped`);

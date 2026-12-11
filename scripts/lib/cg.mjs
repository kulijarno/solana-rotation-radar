import fs from 'node:fs';
import path from 'node:path';

const RAW = 'data/raw';

function envKey() {
  if (process.env.COINGECKO_API_KEY) return process.env.COINGECKO_API_KEY.trim();
  try {
    const txt = fs.readFileSync('.env', 'utf8');
    const m = txt.match(/^\s*COINGECKO_API_KEY\s*=\s*(.+)$/m);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  } catch { return ''; }
}

const KEY = envKey();
const BASE = KEY
  ? 'https://pro-api.coingecko.com/api/v3'
  : 'https://api.coingecko.com/api/v3';

export const usingKey = Boolean(KEY);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cachePath(name) {
  return path.join(RAW, `${name}.json`);
}

export async function cg(endpoint, { name, maxAgeMs = 0, attempts = 4 } = {}) {
  const file = cachePath(name);
  if (maxAgeMs > 0 && fs.existsSync(file)) {
    const age = Date.now() - fs.statSync(file).mtimeMs;
    if (age < maxAgeMs) return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  let wait = 15000;
  for (let i = 1; i <= attempts; i += 1) {
    const url = `${BASE}${endpoint}`;
    const headers = { accept: 'application/json' };
    if (KEY) headers['x-cg-pro-api-key'] = KEY;
    let res;
    try {
      res = await fetch(url, { headers });
    } catch (err) {
      if (i === attempts) throw err;
      await sleep(wait); wait *= 2; continue;
    }
    if (res.ok) {
      const body = await res.json();
      fs.mkdirSync(RAW, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(body));
      return body;
    }
    if (res.status === 429 || res.status >= 500) {
      const retry = Number(res.headers.get('retry-after')) || 0;
      const pause = Math.max(wait, retry * 1000);
      process.stderr.write(`  ${endpoint} -> ${res.status}, waiting ${Math.round(pause / 1000)}s\n`);
      if (i === attempts) {
        if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
        throw new Error(`${endpoint} failed with ${res.status}`);
      }
      await sleep(pause); wait *= 2; continue;
    }
    throw new Error(`${endpoint} failed with ${res.status} ${await res.text()}`);
  }
  throw new Error(`${endpoint} exhausted attempts`);
}

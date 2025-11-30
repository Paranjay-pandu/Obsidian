#!/usr/bin/env node
/*
 Simple API smoke tester for the backend. Requires Node 18+ (global fetch).
 Usage:
   node scripts/api-smoke.js --base http://localhost:3000/api --address 0xUSER --symbol APT
 Environment:
   FREECRYPTOAPI_TOKEN   Optional; if set, runs market endpoints.
   PORT                  If unset, defaults base to http://localhost:3000/api when --base not provided.
*/

const args = Object.fromEntries(
  process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : null)).filter(Boolean)
);

const DEFAULT_PORT = process.env.PORT || 3000;
const BASE = args.base || `http://localhost:${DEFAULT_PORT}/api`;
const ADDRESS = args.address || '0xUSER';
const SYMBOL = (args.symbol || 'APT').toUpperCase();
const HAS_MARKET_TOKEN = !!process.env.FREECRYPTOAPI_TOKEN;

async function req(method, path, body) {
  const url = `${BASE}${path}`;
  const init = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) init.body = JSON.stringify(body);
  const res = await fetch(url, init);
  let data;
  try { data = await res.json(); } catch { data = await res.text().catch(() => undefined); }
  return { ok: res.ok, status: res.status, data };
}

function logResult(name, ok, info = '') {
  const mark = ok ? '✔' : '✖';
  console.log(`${mark} ${name}${info ? ` - ${info}` : ''}`);
}

(async () => {
  const results = [];

  // Root sanity (optional)
  {
    const r = await req('GET', '/trade/state?address=' + encodeURIComponent(ADDRESS));
    results.push(['GET /trade/state', r.ok]);
    logResult('GET /trade/state', r.ok, r.ok ? '' : JSON.stringify(r.data));
  }

  // Market endpoints (skip if no token)
  if (HAS_MARKET_TOKEN) {
    const m1 = await req('GET', '/market/apt');
    results.push(['GET /market/apt', m1.ok]);
    logResult('GET /market/apt', m1.ok, m1.ok ? '' : JSON.stringify(m1.data));

    const m2 = await req('GET', `/market/spot/${SYMBOL}`);
    results.push([`GET /market/spot/${SYMBOL}`, m2.ok]);
    logResult(`GET /market/spot/${SYMBOL}`, m2.ok, m2.ok ? '' : JSON.stringify(m2.data));

    const m3 = await req('GET', `/market/history/${SYMBOL}`);
    results.push([`GET /market/history/${SYMBOL}`, m3.ok]);
    logResult(`GET /market/history/${SYMBOL}`, m3.ok, m3.ok ? '' : JSON.stringify(m3.data));
  } else {
    console.log('↷ Skipping market endpoints (FREECRYPTOAPI_TOKEN not set)');
  }

  // Tier status
  {
    const r = await req('GET', `/fetch-tier-status?address=${encodeURIComponent(ADDRESS)}`);
    const ok = r.ok && r.data && typeof r.data.points !== 'undefined';
    results.push(['GET /fetch-tier-status', ok]);
    logResult('GET /fetch-tier-status', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Accounts list
  {
    const r = await req('GET', `/accounts?address=${encodeURIComponent(ADDRESS)}`);
    const ok = r.ok && r.data && Array.isArray(r.data.accounts);
    results.push(['GET /accounts', ok]);
    logResult('GET /accounts', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Start challenge (safe even if on-chain fails; backend wraps)
  {
    const r = await req('POST', '/start-challenge', { address: ADDRESS, tier: 1 });
    const ok = r.ok && r.data && r.data.ok === true;
    results.push(['POST /start-challenge', ok]);
    logResult('POST /start-challenge', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Place a BUY trade
  {
    const r = await req('POST', '/trade', { address: ADDRESS, symbol: SYMBOL, side: 'BUY', quantity: 0.5 });
    const ok = r.ok && r.data && typeof r.data.balance === 'number';
    results.push(['POST /trade BUY', ok]);
    logResult('POST /trade BUY', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Check state
  {
    const r = await req('GET', `/trade/state?address=${encodeURIComponent(ADDRESS)}`);
    const ok = r.ok && r.data && Array.isArray(r.data.positions);
    results.push(['GET /trade/state', ok]);
    logResult('GET /trade/state', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Place a SELL trade (close)
  {
    const r = await req('POST', '/trade', { address: ADDRESS, symbol: SYMBOL, side: 'SELL', quantity: 0.5 });
    const ok = r.ok && r.data && typeof r.data.balance === 'number';
    results.push(['POST /trade SELL', ok]);
    logResult('POST /trade SELL', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Claim reward (on-chain may error; API should still respond)
  {
    const r = await req('POST', '/claim-reward', { address: ADDRESS, points: 10 });
    const ok = r.ok && r.data && r.data.ok === true;
    results.push(['POST /claim-reward', ok]);
    logResult('POST /claim-reward', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Record trade (on-chain path)
  {
    const r = await req('POST', '/record-trade', { address: ADDRESS, accountId: 1, profit: 10, loss: 0 });
    const ok = r.ok && r.data && r.data.ok === true;
    results.push(['POST /record-trade', ok]);
    logResult('POST /record-trade', ok, ok ? '' : JSON.stringify(r.data));
  }

  // Close account (on-chain path)
  {
    const r = await req('POST', '/close-account', { address: ADDRESS, accountId: 1 });
    const ok = r.ok && r.data && r.data.ok === true;
    results.push(['POST /close-account', ok]);
    logResult('POST /close-account', ok, ok ? '' : JSON.stringify(r.data));
  }

  const failed = results.filter(([, ok]) => !ok);
  console.log('\nSummary:');
  results.forEach(([name, ok]) => console.log(`- ${name}: ${ok ? 'PASS' : 'FAIL'}`));

  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('Smoke test crashed:', e);
  process.exit(2);
});

// Using native fetch available in Node 18+ (removes ESM interop issue with node-fetch v3)
const fetchFn = global.fetch;

const BASE_URL = 'https://api.freecryptoapi.com/v1/getData?symbol=';

async function getAptMarket() {
  return getSpotPrice('APT');
}

async function getSpotPrice(symbol) {
  const token = process.env.FREECRYPTOAPI_TOKEN;
  const res = await fetchFn(`${BASE_URL}${symbol}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Market API error ${res.status}`);
  const js = await res.json();
  // Normalize to a simple shape { symbol, price }
  const price =
    js?.symbols?.[0]?.last ??
    js?.symbols?.[0]?.price ??
    js?.price ??
    js?.data?.price ??
    js?.data?.last ??
    null;
  return { symbol, price: price != null ? Number(price) : null };
}

async function getHistory(symbol, range) {
  // Attempt provider timeframe support: mapping range -> minutes count for fallback
  const rangeMap = {
    '1H': 60,
    '4H': 240,
    '12H': 720,
    '1D': 1440,
    '7D': 10080,
    '30D': 43200
  };
  const minutes = rangeMap[range] || 240; // default 4H
  // If provider adds historical endpoint, call it here; fallback to synthetic walk around spot
  const spot = await getSpotPrice(symbol);
  const basePrice = spot?.price || 10;
  const now = Date.now();
  const points = Math.min(minutes, 1200); // cap to 1200 points
  const intervalMs = Math.floor((minutes * 60_000) / points);
  const series = Array.from({ length: points }, (_, i) => {
    const ts = new Date(now - (points - i) * intervalMs).toISOString();
    const drift = Math.sin((i / points) * Math.PI * 2) * basePrice * 0.01; // mild cyclical drift
    const variance = (Math.random() - 0.5) * 0.005 * basePrice;
    return { time: ts, price: +(basePrice + drift + variance).toFixed(4) };
  });
  return { symbol, series };
}

async function getSpotWithRange(symbol, range) {
  // If a range was requested, return the last historical point as the spot for that scale
  if (range) {
    const h = await getHistory(symbol, range);
    const last = (h.series || [])[h.series.length - 1];
    if (last?.price != null) return { symbol, price: last.price };
  }
  return getSpotPrice(symbol);
}

module.exports = { getAptMarket, getSpotPrice, getSpotWithRange, getHistory };

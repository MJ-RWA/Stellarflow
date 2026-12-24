export interface PricePoint {
  time: number;
  price: number;
}

export type PricePeriodDays = 1 | 7 | 30;

interface CoinGeckoMarketChartResponse {
  prices?: [number, number][];
}

export function buildFlatUsdcHistory(days: PricePeriodDays, now = Date.now()): PricePoint[] {
  const count = days === 1 ? 25 : days + 1;
  const stepMs = (days * 86_400_000) / (count - 1);
  const start = now - days * 86_400_000;
  return Array.from({ length: count }, (_, idx) => ({
    time: Math.round(start + idx * stepMs),
    price: 1.0,
  }));
}

export async function fetchXlmPriceHistory(
  days: PricePeriodDays,
  fetchImpl: typeof fetch = fetch,
): Promise<PricePoint[]> {
  const interval = days === 1 ? 'hourly' : 'daily';
  const baseUrl = `https://api.coingecko.com/api/v3/coins/stellar/market_chart?vs_currency=usd&days=${days}`;
  let response = await fetchImpl(`${baseUrl}&interval=${interval}`);
  if (days === 1 && (response.status === 400 || response.status === 401)) {
    response = await fetchImpl(baseUrl);
  }
  if (!response.ok) {
    throw new Error(`Failed to fetch XLM price history (${response.status})`);
  }
  const data = (await response.json()) as CoinGeckoMarketChartResponse;
  const raw = Array.isArray(data.prices) ? data.prices : [];
  return raw
    .filter((entry): entry is [number, number] => Array.isArray(entry) && Number.isFinite(entry[0]) && Number.isFinite(entry[1]))
    .map(([time, price]) => ({ time, price }));
}

export interface PriceSummary {
  currentPrice: number;
  minPrice: number;
  maxPrice: number;
  changePercent: number;
  isPositive: boolean;
}

export function computePriceSummary(points: PricePoint[]): PriceSummary {
  if (points.length === 0) {
    return { currentPrice: 0, minPrice: 0, maxPrice: 0, changePercent: 0, isPositive: true };
  }
  const firstPrice = points[0].price;
  const currentPrice = points[points.length - 1].price;
  let minPrice = firstPrice;
  let maxPrice = firstPrice;
  for (const pt of points) {
    if (pt.price < minPrice) minPrice = pt.price;
    if (pt.price > maxPrice) maxPrice = pt.price;
  }
  const changePercent = firstPrice > 0 ? ((currentPrice - firstPrice) / firstPrice) * 100 : 0;
  const isPositive = currentPrice >= firstPrice;
  return { currentPrice, minPrice, maxPrice, changePercent, isPositive };
}

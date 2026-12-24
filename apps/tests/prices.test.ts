import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFlatUsdcHistory,
  computePriceSummary,
  fetchXlmPriceHistory,
} from '../src/lib/prices.ts';

test('fetchXlmPriceHistory requests hourly for 1d and daily for 7d/30d without API key', async () => {
  const urls: string[] = [];
  const fakeFetch: typeof fetch = async input => {
    urls.push(String(input));
    return new Response(
      JSON.stringify({
        prices: [
          [1_700_000_000_000, 0.38],
          [1_700_040_000_000, 0.412],
        ],
      }),
      { status: 200 },
    );
  };

  const oneDay = await fetchXlmPriceHistory(1, fakeFetch);
  assert.equal(oneDay.length, 2);
  assert.deepEqual(oneDay[1], { time: 1_700_040_000_000, price: 0.412 });
  assert.match(urls[0], /coins\/stellar\/market_chart\?vs_currency=usd&days=1&interval=hourly$/);

  await fetchXlmPriceHistory(7, fakeFetch);
  assert.match(urls[1], /coins\/stellar\/market_chart\?vs_currency=usd&days=7&interval=daily$/);

  await fetchXlmPriceHistory(30, fakeFetch);
  assert.match(urls[2], /coins\/stellar\/market_chart\?vs_currency=usd&days=30&interval=daily$/);
});

test('fetchXlmPriceHistory falls back cleanly if hourly query returns 401 and throws on failure', async () => {
  let calls = 0;
  const fallbackFetch: typeof fetch = async () => {
    calls += 1;
    if (calls === 1) return new Response('unauthorized', { status: 401 });
    return new Response(JSON.stringify({ prices: [[1, 0.4], [2, 0.42]] }), { status: 200 });
  };
  const points = await fetchXlmPriceHistory(1, fallbackFetch);
  assert.equal(calls, 2);
  assert.equal(points.length, 2);

  await assert.rejects(
    () => fetchXlmPriceHistory(7, async () => new Response('err', { status: 503 })),
    /Failed to fetch XLM price history \(503\)/,
  );
});

test('computePriceSummary and buildFlatUsdcHistory compute positive, negative, and flat $1.00 series', () => {
  const up = computePriceSummary([
    { time: 1, price: 0.4 },
    { time: 2, price: 0.35 },
    { time: 3, price: 0.42 },
  ]);
  assert.equal(up.isPositive, true);
  assert.equal(up.minPrice, 0.35);
  assert.equal(up.maxPrice, 0.42);
  assert.ok(Math.abs(up.changePercent - 5) < 1e-9);

  const down = computePriceSummary([
    { time: 1, price: 0.5 },
    { time: 2, price: 0.45 },
  ]);
  assert.equal(down.isPositive, false);
  assert.ok(Math.abs(down.changePercent - -10) < 1e-9);

  const usdc = buildFlatUsdcHistory(7, 1_700_000_000_000);
  assert.equal(usdc.length, 8);
  assert.ok(usdc.every(pt => pt.price === 1.0));
  assert.equal(computePriceSummary(usdc).changePercent, 0);
});

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowUpDown, RefreshCw } from 'lucide-react';
import AssetBadge from '../components/AssetBadge';
import PriceChart from '../components/PriceChart';
import { useWallet } from '../context/WalletContext';
import { useBalances } from '../hooks/useBalances';
import {
  buildFlatUsdcHistory,
  computePriceSummary,
  fetchXlmPriceHistory,
  type PricePeriodDays,
  type PricePoint,
} from '../lib/prices';

const PERIODS: { label: string; badge: string; days: PricePeriodDays }[] = [
  { label: '24H', badge: '24h', days: 1 },
  { label: '7D', badge: '7d', days: 7 },
  { label: '30D', badge: '30d', days: 30 },
];

export default function AssetDetailPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { address } = useWallet();
  const { balances } = useBalances(address);

  const assetCode = (code ?? 'XLM').toUpperCase();
  const isUsdc = assetCode === 'USDC';
  const [days, setDays] = useState<PricePeriodDays>(7);
  const [reloadNonce, setReloadNonce] = useState(0);
  const fetchKey = `${assetCode}:${days}:${reloadNonce}`;
  const [xlmResult, setXlmResult] = useState<{
    key: string;
    points: PricePoint[];
    error: string | null;
  }>({ key: '', points: [], error: null });

  useEffect(() => {
    if (isUsdc) return;
    let cancelled = false;
    fetchXlmPriceHistory(days)
      .then(data => {
        if (!cancelled) setXlmResult({ key: fetchKey, points: data, error: null });
      })
      .catch(err => {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Could not load price chart';
          setXlmResult({ key: fetchKey, points: [], error: message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [days, fetchKey, isUsdc]);

  const usdcPoints = useMemo(() => buildFlatUsdcHistory(days), [days]);
  const points = isUsdc ? usdcPoints : xlmResult.key === fetchKey ? xlmResult.points : [];
  const loading = !isUsdc && xlmResult.key !== fetchKey;
  const error = !isUsdc && xlmResult.key === fetchKey ? xlmResult.error : null;

  const summary = computePriceSummary(points);
  const activePeriod = PERIODS.find(p => p.days === days)!;
  const rawBalance = parseFloat(balances.find(b => b.assetCode === assetCode)?.amount ?? '0');
  const safeBalance = Number.isFinite(rawBalance) ? rawBalance : 0;
  const usdValue = (safeBalance * summary.currentPrice).toFixed(2);
  const priceDisplay = isUsdc
    ? '$1.00'
    : summary.currentPrice > 0
      ? `$${summary.currentPrice.toFixed(4)}`
      : '—';
  const pctAbs = Math.abs(summary.changePercent).toFixed(2);
  const pctSign = summary.isPositive ? '+' : '-';

  return (
    <div className="min-h-screen pb-24 px-4 pt-6 max-w-md mx-auto">
      <div className="flex items-center justify-between mb-6">
        <Link
          to="/dashboard"
          className="flex items-center gap-1.5 text-stellar-500 hover:text-stellar-300 text-sm font-display font-semibold transition-colors"
        >
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="flex items-center gap-2">
          <AssetBadge asset={assetCode} size="sm" />
          <h1 className="font-display text-xl font-bold text-white">{assetCode}</h1>
        </div>
      </div>

      <div className="glass glow rounded-2xl p-6 mb-6">
        <div className="flex items-baseline justify-between flex-wrap gap-2 mb-4">
          <span className="font-display text-4xl font-bold text-white">{priceDisplay}</span>
          <span
            className={`font-mono text-sm font-medium px-2.5 py-1 rounded-lg ${
              summary.isPositive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
            }`}
          >
            {summary.isPositive ? '▲' : '▼'} {pctSign}{pctAbs}% ({activePeriod.badge})
          </span>
        </div>

        {loading ? (
          <div className="h-44 flex items-center justify-center text-stellar-600 text-sm font-body animate-pulse">
            Loading price history…
          </div>
        ) : error ? (
          <div className="h-44 flex flex-col items-center justify-center gap-3 text-center">
            <p className="text-red-400 text-sm font-body">{error}</p>
            <button
              onClick={() => setReloadNonce(n => n + 1)}
              className="flex items-center gap-1.5 text-xs text-stellar-400 border border-border rounded-lg px-3 py-1.5 hover:border-stellar-500"
            >
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        ) : (
          <PriceChart points={points} isPositive={summary.isPositive} />
        )}

        <div className="grid grid-cols-3 gap-2 mt-5">
          {PERIODS.map(period => (
            <button
              key={period.days}
              onClick={() => setDays(period.days)}
              className={`py-2 rounded-xl font-display text-xs font-semibold transition-all ${
                days === period.days
                  ? 'bg-stellar-500 text-white'
                  : 'bg-card border border-border text-stellar-600 hover:text-stellar-400'
              }`}
            >
              {period.label}
            </button>
          ))}
        </div>
      </div>

      <div className="glass rounded-2xl p-4 mb-6 flex items-center justify-between">
        <span className="text-stellar-600 text-sm font-body">Your balance</span>
        <span className="font-mono text-sm text-white">
          {safeBalance.toFixed(2)} {assetCode} <span className="text-stellar-500">≈ ${usdValue} USD</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => navigate(`/send?asset=${assetCode}`)} className="btn-primary flex items-center justify-center gap-2">
          Send <ArrowRight size={16} />
        </button>
        <button
          onClick={() => navigate(`/swap?from=${assetCode}`)}
          className="glass rounded-xl px-6 py-3 font-display font-600 text-stellar-400 hover:border-stellar-500/50 transition-all flex items-center justify-center gap-2"
        >
          Swap <ArrowUpDown size={16} />
        </button>
      </div>
    </div>
  );
}

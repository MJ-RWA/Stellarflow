import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronRight, Loader2, Route, Search, Star } from 'lucide-react';
import { useWallet } from '../context/WalletContext';
import { useBalances } from '../hooks/useBalances';
import { findAllPaths } from '../lib/stellar';
import {
  buildAssetChoices,
  buildUseRouteSwapUrl,
  makeAssetKey,
  type AssetChoice,
} from '../lib/paths';
import type { PathOption } from '../types';
import AssetBadge from '../components/AssetBadge';

function pickInitialKey(
  choices: AssetChoice[],
  codeParam: string | null,
  issuerParam: string | null,
  fallbackCode: string
): string {
  if (codeParam) {
    if (issuerParam) {
      const exact = choices.find(c => c.code === codeParam && c.issuer === issuerParam);
      if (exact) return exact.key;
    }
    const byCode = choices.find(c => c.code === codeParam);
    if (byCode) return byCode.key;
    return makeAssetKey(codeParam, issuerParam ?? undefined);
  }
  return choices.find(c => c.code === fallbackCode)?.key ?? makeAssetKey(fallbackCode);
}

export default function PathExplorerPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { address } = useWallet();
  const { balances } = useBalances(address);

  const choices = useMemo(() => buildAssetChoices(balances), [balances]);
  const initFromCode = searchParams.get('from');
  const initFromIssuer = searchParams.get('fromIssuer');
  const initToCode = searchParams.get('to');
  const initToIssuer = searchParams.get('toIssuer');
  const initAmount = searchParams.get('amount') ?? '';

  const [fromKey, setFromKey] = useState(() =>
    pickInitialKey(choices, initFromCode, initFromIssuer, 'XLM')
  );
  const [toKey, setToKey] = useState(() =>
    pickInitialKey(choices, initToCode, initToIssuer, initFromCode === 'USDC' ? 'XLM' : 'USDC')
  );
  const [amount, setAmount] = useState(initAmount);
  const [routes, setRoutes] = useState<PathOption[]>([]);
  const [loading, setLoading] = useState(() => parseFloat(initAmount) > 0);
  const [hasSearched, setHasSearched] = useState(false);
  const autoSearchedRef = useRef(false);

  const fromChoice =
    choices.find(c => c.key === fromKey) ?? {
      key: fromKey,
      code: fromKey.split(':')[0],
      issuer: fromKey.includes(':') ? fromKey.split(':')[1] : undefined,
      balance: '0.0000',
    };
  const toChoice =
    choices.find(c => c.key === toKey) ?? {
      key: toKey,
      code: toKey.split(':')[0],
      issuer: toKey.includes(':') ? toKey.split(':')[1] : undefined,
      balance: '0.0000',
    };

  useEffect(() => {
    if (autoSearchedRef.current) return;
    if (!initAmount || parseFloat(initAmount) <= 0) return;
    autoSearchedRef.current = true;
    void (async () => {
      const found = await findAllPaths(
        fromChoice.code,
        toChoice.code,
        initAmount,
        fromChoice.issuer,
        toChoice.issuer
      );
      setRoutes(found);
      setHasSearched(true);
      setLoading(false);
    })();
  }, [fromChoice.code, fromChoice.issuer, initAmount, toChoice.code, toChoice.issuer]);

  async function handleFindRoutes(e?: React.FormEvent) {
    e?.preventDefault();
    if (!amount || parseFloat(amount) <= 0 || fromChoice.key === toChoice.key) {
      setRoutes([]);
      setHasSearched(true);
      return;
    }
    setLoading(true);
    const found = await findAllPaths(
      fromChoice.code,
      toChoice.code,
      amount,
      fromChoice.issuer,
      toChoice.issuer
    );
    setRoutes(found);
    setHasSearched(true);
    setLoading(false);
  }

  return (
    <div className="min-h-screen pb-24 px-4 pt-6 max-w-md mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Link
          to="/swap"
          className="glass border-border rounded-xl p-2 text-stellar-400 hover:border-stellar-500 transition-colors"
          aria-label="Back to Swap"
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Route size={20} className="text-stellar-400" /> Path Explorer
          </h1>
          <p className="text-xs text-stellar-700 font-body">
            Compare multi-hop Stellar DEX routes ranked by output
          </p>
        </div>
      </div>

      <form onSubmit={handleFindRoutes} className="glass rounded-2xl p-5 mb-6 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-stellar-700 font-body mb-1.5">From</label>
            <select
              value={fromKey}
              onChange={e => setFromKey(e.target.value)}
              className="w-full bg-ink border border-border rounded-xl px-3 py-2.5 text-sm text-white font-display focus:outline-none focus:border-stellar-500"
            >
              {choices.map(c => (
                <option key={c.key} value={c.key}>
                  {c.code} ({c.balance})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-stellar-700 font-body mb-1.5">To</label>
            <select
              value={toKey}
              onChange={e => setToKey(e.target.value)}
              className="w-full bg-ink border border-border rounded-xl px-3 py-2.5 text-sm text-white font-display focus:outline-none focus:border-stellar-500"
            >
              {choices.map(c => (
                <option key={c.key} value={c.key}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs text-stellar-700 font-body mb-1.5">Amount</label>
          <input
            type="number"
            min="0"
            step="any"
            placeholder="100"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            className="w-full bg-ink border border-border rounded-xl px-3 py-2.5 text-white font-mono text-lg focus:outline-none focus:border-stellar-500 placeholder-stellar-800"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !amount || parseFloat(amount) <= 0 || fromChoice.key === toChoice.key}
          className="w-full btn-primary flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Finding routes…
            </>
          ) : (
            <>
              <Search size={16} /> Find Routes
            </>
          )}
        </button>
      </form>

      {loading ? (
        <div className="glass rounded-2xl p-8 text-center">
          <Loader2 size={24} className="animate-spin text-stellar-400 mx-auto mb-3" />
          <p className="text-sm text-stellar-600 font-body">Searching Horizon order books…</p>
        </div>
      ) : routes.length > 0 ? (
        <div className="space-y-3">
          {routes.map(option => (
            <div
              key={`${option.rank}-${option.pathLabels.join('-')}`}
              className={`glass rounded-2xl p-4 transition-all ${
                option.isBest ? 'border border-stellar-500/50 glow' : ''
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                {option.isBest ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-stellar-500/20 text-stellar-300">
                    <Star size={12} className="fill-stellar-300" /> ★ Best Rate
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono text-stellar-600 bg-ink">
                    #{option.rank}
                  </span>
                )}
                <span className="text-xs font-mono text-stellar-600">
                  1 {fromChoice.code} = {option.rate} {toChoice.code}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 mb-3">
                {option.pathLabels.map((label, idx) => (
                  <div key={`${label}-${idx}`} className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 bg-ink border border-border rounded-lg px-2 py-1 text-xs font-display text-white">
                      <AssetBadge asset={label} size="sm" />
                      {label}
                    </span>
                    {idx < option.pathLabels.length - 1 && (
                      <ChevronRight size={14} className="text-stellar-600" />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border/50">
                <div>
                  <span className="text-xs text-stellar-700 font-body block">You get</span>
                  <span className="font-mono text-lg font-semibold text-white">
                    {option.destinationAmount} {toChoice.code}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      buildUseRouteSwapUrl({
                        from: fromChoice.code,
                        to: toChoice.code,
                        amount,
                        option,
                        fromIssuer: fromChoice.issuer,
                        toIssuer: toChoice.issuer,
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-stellar-500/20 text-stellar-300 hover:bg-stellar-500/30 border border-stellar-500/40 transition-colors"
                >
                  Use this route <ArrowRight size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : hasSearched ? (
        <div className="glass rounded-2xl p-8 text-center">
          <p className="text-sm text-stellar-500 font-body">
            No routes found. Try a smaller amount.
          </p>
        </div>
      ) : null}
    </div>
  );
}

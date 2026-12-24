import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useWallet } from '../context/WalletContext';
import { useBalances } from '../hooks/useBalances';
import { buildSwapTx, findAllPaths, getSwapQuote, submitTx } from '../lib/stellar';
import type { SwapQuoteResult } from '../lib/stellar';
import {
  buildAssetChoices,
  buildExploreRoutesUrl,
  makeAssetKey,
  parsePathAssets,
  serializePathAssets,
  type AssetChoice,
} from '../lib/paths';
import AssetBadge from '../components/AssetBadge';
import toast from 'react-hot-toast';
import { ArrowRight, ArrowUpDown, CheckCircle, Info, Loader2, Route } from 'lucide-react';

function resolveChoice(
  choices: AssetChoice[],
  code: string | null,
  issuer: string | null,
  fallbackCode: string
): AssetChoice {
  if (code) {
    if (issuer) {
      const exact = choices.find(c => c.code === code && c.issuer === issuer);
      if (exact) return exact;
    }
    const byCode = choices.find(c => c.code === code);
    if (byCode) return byCode;
    return {
      key: makeAssetKey(code, issuer ?? undefined),
      code,
      issuer: issuer ?? undefined,
      balance: '0.0000',
    };
  }
  return (
    choices.find(c => c.code === fallbackCode) ?? {
      key: makeAssetKey(fallbackCode),
      code: fallbackCode,
      balance: '0.0000',
    }
  );
}

export default function SwapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { address, signTx } = useWallet();
  const { balances, refresh } = useBalances(address);
  const choices = useMemo(() => buildAssetChoices(balances), [balances]);

  const initialFrom = resolveChoice(
    choices,
    searchParams.get('from'),
    searchParams.get('fromIssuer'),
    'XLM'
  );
  const initialTo = resolveChoice(
    choices,
    searchParams.get('to'),
    searchParams.get('toIssuer'),
    initialFrom.code === 'USDC' ? 'XLM' : 'USDC'
  );
  const initialAmount = searchParams.get('amount') ?? '';
  const initialPathParam = searchParams.get('path');
  const initialDestAmount = searchParams.get('destAmount');

  const [fromKey, setFromKey] = useState(initialFrom.key);
  const [toKey, setToKey] = useState(initialTo.key);
  const [amount, setAmount] = useState(initialAmount);
  const [usePreselectedPath, setUsePreselectedPath] = useState(() =>
    Boolean(initialPathParam && initialAmount && parseFloat(initialAmount) > 0)
  );
  const [fetchedQuote, setFetchedQuote] = useState<SwapQuoteResult | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [swapLoading, setSwapLoading] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);

  const fromChoice =
    choices.find(c => c.key === fromKey) ??
    resolveChoice(choices, fromKey.split(':')[0], fromKey.split(':')[1] ?? null, 'XLM');
  const toChoice =
    choices.find(c => c.key === toKey) ??
    resolveChoice(choices, toKey.split(':')[0], toKey.split(':')[1] ?? null, 'USDC');

  const preselectedAssets = useMemo(
    () => (usePreselectedPath ? parsePathAssets(initialPathParam, balances) : null),
    [balances, initialPathParam, usePreselectedPath]
  );

  const preselectedQuote = useMemo<SwapQuoteResult | null>(() => {
    if (!preselectedAssets || !amount || parseFloat(amount) <= 0) return null;
    if (!initialDestAmount || parseFloat(initialDestAmount) <= 0) return null;
    const destNum = parseFloat(initialDestAmount);
    return {
      fromAsset: fromChoice.code,
      toAsset: toChoice.code,
      fromAmount: amount,
      toAmount: destNum.toFixed(4),
      rate: (destNum / parseFloat(amount)).toFixed(6),
      path: preselectedAssets.map(a => (a.isNative() ? 'XLM' : a.getCode())),
      pathAssets: preselectedAssets,
    };
  }, [amount, fromChoice.code, initialDestAmount, preselectedAssets, toChoice.code]);

  const fromBalance = fromChoice.balance;
  const nonXlmTrustlines = balances.filter(b => b.assetCode !== 'XLM').length;
  const maxSwappable =
    fromChoice.code === 'XLM'
      ? Math.max(0, parseFloat(fromBalance) - (2 + nonXlmTrustlines) * 0.5 - 0.001).toFixed(4)
      : fromBalance;

  const hasDestTrustline =
    toChoice.code === 'XLM' || balances.some(b => b.assetCode === toChoice.code);
  const trustlineWarning = toChoice.code !== 'XLM' && !hasDestTrustline;

  useEffect(() => {
    if (preselectedQuote) return;
    if (!amount || parseFloat(amount) <= 0 || fromChoice.key === toChoice.key) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      setQuoteLoading(true);
      if (preselectedAssets) {
        const all = await findAllPaths(fromChoice.code, toChoice.code, amount, fromChoice.issuer, toChoice.issuer);
        const target = serializePathAssets(preselectedAssets);
        const matched = all.find(o => serializePathAssets(o.pathAssets) === target);
        if (!cancelled) {
          setFetchedQuote(
            matched
              ? {
                  fromAsset: fromChoice.code,
                  toAsset: toChoice.code,
                  fromAmount: amount,
                  toAmount: matched.destinationAmount,
                  rate: matched.rate,
                  path: preselectedAssets.map(a => (a.isNative() ? 'XLM' : a.getCode())),
                  pathAssets: preselectedAssets,
                }
              : null
          );
          setQuoteLoading(false);
        }
        return;
      }
      const q = await getSwapQuote(
        fromChoice.code,
        toChoice.code,
        amount,
        fromChoice.issuer,
        toChoice.issuer
      );
      if (!cancelled) {
        setFetchedQuote(q);
        setQuoteLoading(false);
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [amount, fromChoice.code, fromChoice.issuer, fromChoice.key, preselectedAssets, preselectedQuote, toChoice.code, toChoice.issuer, toChoice.key]);

  const quote =
    preselectedQuote ??
    (!amount || parseFloat(amount) <= 0 || fromChoice.key === toChoice.key ? null : fetchedQuote);

  function clearPreselection() {
    if (usePreselectedPath) {
      setUsePreselectedPath(false);
      setSearchParams({}, { replace: true });
    }
  }

  function flipAssets() {
    clearPreselection();
    setFromKey(toChoice.key);
    setToKey(fromChoice.key);
    setFetchedQuote(null);
    setAmount('');
  }

  async function handleSwap() {
    if (!address || !quote) return;
    setSwapLoading(true);
    try {
      const minReceive = (parseFloat(quote.toAmount) * 0.99).toFixed(7);
      const xdr = await buildSwapTx(
        address,
        fromChoice.code,
        toChoice.code,
        amount,
        minReceive,
        quote.pathAssets,
        fromChoice.issuer,
        toChoice.issuer
      );

      const signedXdr = await signTx(xdr);
      const result = await submitTx(signedXdr);
      setTxHash(result.hash);
      toast.success('Swap complete!');
      refresh();
      clearPreselection();
      setAmount('');
      setFetchedQuote(null);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Swap failed');
      console.error(e);
    } finally {
      setSwapLoading(false);
    }
  }

  if (txHash) {
    return (
      <div className="min-h-screen pb-24 px-4 pt-6 max-w-md mx-auto flex flex-col items-center justify-center">
        <div className="glass glow rounded-2xl p-8 text-center w-full animate-slide-up">
          <CheckCircle size={48} className="text-stellar-400 mx-auto mb-4" />
          <h2 className="font-display text-2xl font-bold text-white mb-2">Swapped!</h2>
          <p className="font-mono text-xs text-stellar-700 break-all mb-6 p-3 bg-ink rounded-xl">{txHash}</p>
          <a
            href={`https://stellar.expert/explorer/public/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary block mb-3"
          >
            View on Explorer
          </a>
          <button onClick={() => setTxHash(null)} className="text-stellar-600 hover:text-stellar-400 text-sm">
            Swap again
          </button>
        </div>
      </div>
    );
  }

  const exploreRoutesUrl = buildExploreRoutesUrl({
    from: fromChoice.code,
    to: toChoice.code,
    amount,
    fromIssuer: fromChoice.issuer,
    toIssuer: toChoice.issuer,
  });

  return (
    <div className="min-h-screen pb-24 px-4 pt-6 max-w-md mx-auto">
      <div className="flex items-center justify-between mb-8">
        <h1 className="font-display text-2xl font-bold text-white">Swap</h1>
        <Link
          to={exploreRoutesUrl}
          className="inline-flex items-center gap-1.5 text-xs text-stellar-400 hover:text-stellar-300 font-body"
        >
          <Route size={14} /> Route Explorer
        </Link>
      </div>

      {trustlineWarning && (
        <div className="glass border-yellow-500/30 rounded-xl p-3 mb-5 flex gap-2 items-start">
          <Info size={15} className="text-yellow-400 flex-shrink-0 mt-0.5" />
          <p className="text-yellow-300 text-xs font-body">
            You don&apos;t have a {toChoice.code} trustline. Add one in Freighter (Settings → Add Asset → {toChoice.code}) before swapping.
          </p>
        </div>
      )}

      <div className="glass rounded-2xl p-5 mb-2">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <AssetBadge asset={fromChoice.code} size="sm" />
            <select
              value={fromKey}
              onChange={e => {
                clearPreselection();
                setFromKey(e.target.value);
              }}
              className="bg-transparent font-display font-semibold text-white focus:outline-none cursor-pointer"
            >
              {choices.map(c => (
                <option key={c.key} value={c.key} className="bg-ink text-white">
                  {c.code}
                </option>
              ))}
            </select>
          </div>
          <span className="text-stellar-700 text-xs font-mono">Balance: {fromBalance}</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            className="bg-transparent text-white font-mono text-2xl font-medium flex-1 focus:outline-none placeholder-stellar-800"
            placeholder="0.00"
            type="number"
            min="0"
            step="any"
            value={amount}
            onChange={e => {
              clearPreselection();
              setAmount(e.target.value);
            }}
          />
          <button
            onClick={() => {
              clearPreselection();
              setAmount(maxSwappable);
            }}
            className="text-xs text-stellar-600 hover:text-stellar-400 border border-border rounded-lg px-2 py-1 transition-colors"
          >
            Max
          </button>
        </div>
      </div>

      <div className="flex justify-center my-1 relative z-10">
        <button
          onClick={flipAssets}
          className="glass border-border rounded-full p-2 hover:border-stellar-500 transition-all hover:rotate-180 duration-300"
        >
          <ArrowUpDown size={16} className="text-stellar-400" />
        </button>
      </div>

      <div className="glass rounded-2xl p-5 mb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <AssetBadge asset={toChoice.code} size="sm" />
            <select
              value={toKey}
              onChange={e => {
                clearPreselection();
                setToKey(e.target.value);
              }}
              className="bg-transparent font-display font-semibold text-white focus:outline-none cursor-pointer"
            >
              {choices.map(c => (
                <option key={c.key} value={c.key} className="bg-ink text-white">
                  {c.code}
                </option>
              ))}
            </select>
          </div>
          <span className="text-stellar-700 text-xs font-mono">You receive</span>
        </div>
        <div className="flex items-center gap-2">
          {quoteLoading && !preselectedQuote ? (
            <Loader2 size={20} className="animate-spin text-stellar-600" />
          ) : (
            <span className="font-mono text-2xl font-medium text-white">
              {quote ? quote.toAmount : '0.00'}
            </span>
          )}
        </div>
      </div>

      {quote && (
        <div className="glass rounded-xl p-4 mb-3 animate-fade-in text-sm space-y-1.5">
          <div className="flex justify-between text-stellar-600 font-body">
            <span>Rate</span>
            <span className="font-mono text-stellar-400">
              1 {fromChoice.code} = {quote.rate} {toChoice.code}
            </span>
          </div>
          <div className="flex justify-between text-stellar-600 font-body">
            <span>Min received (1% slippage)</span>
            <span className="font-mono text-stellar-400">
              {(parseFloat(quote.toAmount) * 0.99).toFixed(4)} {toChoice.code}
            </span>
          </div>
          <div className="flex justify-between text-stellar-600 font-body">
            <span>{preselectedAssets ? 'Selected route' : 'Route'}</span>
            <span className="text-stellar-400 text-xs">
              {[fromChoice.code, ...quote.path, toChoice.code].join(' → ')}
            </span>
          </div>
          <div className="flex justify-between text-stellar-600 font-body">
            <span>Protocol</span>
            <span className="text-stellar-400">Stellar DEX (on-chain)</span>
          </div>
        </div>
      )}

      <div className="flex justify-end mb-5">
        <Link
          to={exploreRoutesUrl}
          className="inline-flex items-center gap-1.5 text-xs text-stellar-400 hover:text-stellar-300 font-body"
        >
          <Route size={13} /> Explore routes
        </Link>
      </div>

      <button
        onClick={handleSwap}
        disabled={swapLoading || !quote || !amount || trustlineWarning || fromChoice.key === toChoice.key}
        className="w-full btn-primary flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {swapLoading ? (
          'Signing & swapping…'
        ) : !amount ? (
          'Enter amount'
        ) : fromChoice.key === toChoice.key ? (
          'Select two different assets'
        ) : quoteLoading && !preselectedQuote ? (
          'Fetching quote…'
        ) : !quote ? (
          'No route found'
        ) : trustlineWarning ? (
          `Add ${toChoice.code} trustline first`
        ) : (
          <>
            <ArrowRight size={16} /> Swap {fromChoice.code} → {toChoice.code}
          </>
        )}
      </button>

      <p className="text-center text-xs text-stellar-800 mt-4 font-body">
        Powered by Stellar&apos;s on-chain DEX order book
      </p>
    </div>
  );
}

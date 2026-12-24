import * as StellarSdk from '@stellar/stellar-sdk';
import type { Balance, PathOption } from '../types/index.ts';

export const DEFAULT_USDC_ISSUER =
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

export interface HorizonPathAsset {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}

export interface HorizonPathRecord {
  destination_amount: string;
  path: HorizonPathAsset[];
}

export interface AssetChoice {
  key: string;
  code: string;
  issuer?: string;
  balance: string;
}

export function makeAssetKey(code: string, issuer?: string): string {
  return code === 'XLM' ? 'XLM' : `${code}:${issuer ?? DEFAULT_USDC_ISSUER}`;
}

export function resolveStellarAsset(code: string, issuer?: string): StellarSdk.Asset {
  if (code === 'XLM' || code === 'native') {
    return StellarSdk.Asset.native();
  }
  const resolvedIssuer = issuer ?? (code === 'USDC' ? DEFAULT_USDC_ISSUER : undefined);
  if (!resolvedIssuer) {
    throw new Error(`Missing issuer for asset ${code}`);
  }
  return new StellarSdk.Asset(code, resolvedIssuer);
}

export function buildAssetChoices(balances: Balance[]): AssetChoice[] {
  const map = new Map<string, AssetChoice>();
  const xlmBal = balances.find(b => b.assetCode === 'XLM')?.amount ?? '0.0000';
  map.set('XLM', { key: 'XLM', code: 'XLM', balance: xlmBal });

  const usdcLine = balances.find(b => b.assetCode === 'USDC');
  const usdcIssuer = usdcLine?.assetIssuer ?? DEFAULT_USDC_ISSUER;
  map.set(makeAssetKey('USDC', usdcIssuer), {
    key: makeAssetKey('USDC', usdcIssuer),
    code: 'USDC',
    issuer: usdcIssuer,
    balance: usdcLine?.amount ?? '0.0000',
  });

  for (const b of balances) {
    if (b.assetCode === 'XLM') continue;
    const key = makeAssetKey(b.assetCode, b.assetIssuer);
    if (!map.has(key)) {
      map.set(key, {
        key,
        code: b.assetCode,
        issuer: b.assetIssuer,
        balance: b.amount,
      });
    }
  }
  return Array.from(map.values());
}

export function mapHorizonPathsToOptions(
  records: HorizonPathRecord[],
  fromAssetCode: string,
  toAssetCode: string,
  sendAmount: string
): PathOption[] {
  const numericAmount = parseFloat(sendAmount);
  if (!records.length || Number.isNaN(numericAmount) || numericAmount <= 0) {
    return [];
  }

  const sorted = [...records].sort(
    (a, b) => parseFloat(b.destination_amount) - parseFloat(a.destination_amount)
  );

  return sorted.map((record, index) => {
    const pathAssets = record.path.map(hop =>
      hop.asset_type === 'native'
        ? StellarSdk.Asset.native()
        : new StellarSdk.Asset(hop.asset_code!, hop.asset_issuer!)
    );
    const destNumeric = parseFloat(record.destination_amount);
    const hopLabels = pathAssets.map(a => (a.isNative() ? 'XLM' : a.getCode()));
    return {
      rank: index + 1,
      pathLabels: [fromAssetCode, ...hopLabels, toAssetCode],
      pathAssets,
      destinationAmount: destNumeric.toFixed(4),
      rate: (destNumeric / numericAmount).toFixed(6),
      isBest: index === 0,
    };
  });
}

export function serializePathAssets(pathAssets: StellarSdk.Asset[]): string {
  if (pathAssets.length === 0) return 'direct';
  return pathAssets
    .map(a => (a.isNative() ? 'XLM' : `${a.getCode()}:${a.getIssuer()}`))
    .join(',');
}

export function parsePathAssets(
  rawPath: string | null,
  balances: Balance[] = []
): StellarSdk.Asset[] | null {
  if (rawPath === null) return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed === 'direct') return [];

  const assets: StellarSdk.Asset[] = [];
  for (const token of trimmed.split(',')) {
    const part = token.trim();
    if (!part) return null;
    if (part === 'XLM' || part === 'native') {
      assets.push(StellarSdk.Asset.native());
      continue;
    }
    const colonIdx = part.indexOf(':');
    if (colonIdx > 0) {
      const code = part.slice(0, colonIdx);
      const issuer = part.slice(colonIdx + 1);
      if (!code || !issuer) return null;
      assets.push(new StellarSdk.Asset(code, issuer));
      continue;
    }
    const matched = balances.find(b => b.assetCode === part && b.assetIssuer);
    const issuer = matched?.assetIssuer ?? (part === 'USDC' ? DEFAULT_USDC_ISSUER : undefined);
    if (!issuer) return null;
    assets.push(new StellarSdk.Asset(part, issuer));
  }
  return assets;
}

export function buildExploreRoutesUrl(params: {
  from: string;
  to: string;
  amount: string;
  fromIssuer?: string;
  toIssuer?: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('from', params.from);
  qs.set('to', params.to);
  if (params.amount) qs.set('amount', params.amount);
  if (params.from !== 'XLM' && params.fromIssuer && params.fromIssuer !== DEFAULT_USDC_ISSUER) {
    qs.set('fromIssuer', params.fromIssuer);
  }
  if (params.to !== 'XLM' && params.toIssuer && params.toIssuer !== DEFAULT_USDC_ISSUER) {
    qs.set('toIssuer', params.toIssuer);
  }
  return `/paths?${qs.toString()}`;
}

export function buildUseRouteSwapUrl(params: {
  from: string;
  to: string;
  amount: string;
  option: PathOption;
  fromIssuer?: string;
  toIssuer?: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('from', params.from);
  qs.set('to', params.to);
  qs.set('amount', params.amount);
  qs.set('path', serializePathAssets(params.option.pathAssets));
  qs.set('destAmount', params.option.destinationAmount);
  if (params.from !== 'XLM' && params.fromIssuer && params.fromIssuer !== DEFAULT_USDC_ISSUER) {
    qs.set('fromIssuer', params.fromIssuer);
  }
  if (params.to !== 'XLM' && params.toIssuer && params.toIssuer !== DEFAULT_USDC_ISSUER) {
    qs.set('toIssuer', params.toIssuer);
  }
  return `/swap?${qs.toString()}`;
}

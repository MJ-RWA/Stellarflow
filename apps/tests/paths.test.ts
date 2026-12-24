import assert from 'node:assert/strict';
import test from 'node:test';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  buildAssetChoices,
  buildExploreRoutesUrl,
  buildUseRouteSwapUrl,
  DEFAULT_USDC_ISSUER,
  mapHorizonPathsToOptions,
  parsePathAssets,
  serializePathAssets,
} from '../src/lib/paths.ts';
import { findAllPaths, server } from '../src/lib/stellar.ts';

const YXLM_ISSUER = 'GARDNV3Q7YGT4AKSDF25LT32YSCCW4EV22Y2TV3I2PU2MMXJTEDL5T55';
const AQUA_ISSUER = 'GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA';

test('mapHorizonPathsToOptions sorts descending by destinationAmount and marks rank 1 as isBest', () => {
  const records = [
    {
      destination_amount: '41.1800000',
      path: [{ asset_type: 'credit_alphanum4', asset_code: 'yXLM', asset_issuer: YXLM_ISSUER }],
    },
    {
      destination_amount: '41.2300000',
      path: [],
    },
    {
      destination_amount: '40.9500000',
      path: [
        { asset_type: 'credit_alphanum4', asset_code: 'AQUA', asset_issuer: AQUA_ISSUER },
        { asset_type: 'credit_alphanum4', asset_code: 'yXLM', asset_issuer: YXLM_ISSUER },
      ],
    },
  ];

  const options = mapHorizonPathsToOptions(records, 'XLM', 'USDC', '100');
  assert.equal(options.length, 3);

  assert.equal(options[0].rank, 1);
  assert.equal(options[0].isBest, true);
  assert.equal(options[0].destinationAmount, '41.2300');
  assert.equal(options[0].rate, '0.412300');
  assert.deepEqual(options[0].pathLabels, ['XLM', 'USDC']);
  assert.equal(options[0].pathAssets.length, 0);

  assert.equal(options[1].rank, 2);
  assert.equal(options[1].isBest, false);
  assert.equal(options[1].destinationAmount, '41.1800');
  assert.deepEqual(options[1].pathLabels, ['XLM', 'yXLM', 'USDC']);
  assert.equal(options[1].pathAssets.length, 1);
  assert.equal(options[1].pathAssets[0].getCode(), 'yXLM');

  assert.equal(options[2].rank, 3);
  assert.equal(options[2].isBest, false);
  assert.deepEqual(options[2].pathLabels, ['XLM', 'AQUA', 'yXLM', 'USDC']);
  assert.equal(options[2].pathAssets.length, 2);
});

test('serializePathAssets and parsePathAssets round-trip direct, single-hop, and multi-hop routes', () => {
  assert.equal(serializePathAssets([]), 'direct');
  assert.deepEqual(parsePathAssets('direct'), []);
  assert.equal(parsePathAssets(null), null);
  assert.equal(parsePathAssets('   '), null);
  assert.equal(parsePathAssets('UNKNOWN_NO_ISSUER'), null);

  const hops = [
    StellarSdk.Asset.native(),
    new StellarSdk.Asset('yXLM', YXLM_ISSUER),
    new StellarSdk.Asset('AQUA', AQUA_ISSUER),
  ];
  const encoded = serializePathAssets(hops);
  assert.equal(encoded, `XLM,yXLM:${YXLM_ISSUER},AQUA:${AQUA_ISSUER}`);

  const parsed = parsePathAssets(encoded);
  assert.ok(parsed);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].isNative(), true);
  assert.equal(parsed[1].getCode(), 'yXLM');
  assert.equal(parsed[1].getIssuer(), YXLM_ISSUER);
  assert.equal(parsed[2].getCode(), 'AQUA');
  assert.equal(parsed[2].getIssuer(), AQUA_ISSUER);
});

test('buildAssetChoices, buildExploreRoutesUrl, and buildUseRouteSwapUrl support custom balance assets', () => {
  const choices = buildAssetChoices([
    { asset: 'XLM', amount: '250.0000', assetCode: 'XLM' },
    { asset: `yXLM:${YXLM_ISSUER}`, amount: '90.0000', assetCode: 'yXLM', assetIssuer: YXLM_ISSUER },
  ]);
  assert.equal(choices.length, 3);
  assert.deepEqual(
    choices.map(c => c.code),
    ['XLM', 'USDC', 'yXLM']
  );
  assert.equal(choices[1].issuer, DEFAULT_USDC_ISSUER);

  const exploreUrl = buildExploreRoutesUrl({
    from: 'yXLM',
    to: 'USDC',
    amount: '50',
    fromIssuer: YXLM_ISSUER,
  });
  assert.equal(exploreUrl, `/paths?from=yXLM&to=USDC&amount=50&fromIssuer=${YXLM_ISSUER}`);

  const swapUrl = buildUseRouteSwapUrl({
    from: 'XLM',
    to: 'USDC',
    amount: '100',
    option: {
      rank: 2,
      pathLabels: ['XLM', 'yXLM', 'USDC'],
      pathAssets: [new StellarSdk.Asset('yXLM', YXLM_ISSUER)],
      destinationAmount: '41.1800',
      rate: '0.411800',
      isBest: false,
    },
  });
  assert.equal(
    swapUrl,
    `/swap?from=XLM&to=USDC&amount=100&path=yXLM%3A${YXLM_ISSUER}&destAmount=41.1800`
  );
});

test('findAllPaths queries Horizon strictSendPaths and handles empty or same-asset inputs', async () => {
  assert.deepEqual(await findAllPaths('XLM', 'USDC', '0'), []);
  assert.deepEqual(await findAllPaths('XLM', 'XLM', '100'), []);

  const origStrictSend = server.strictSendPaths;
  try {
    (server as unknown as { strictSendPaths: () => { call: () => Promise<unknown> } }).strictSendPaths =
      () => ({
        call: async () => ({
          records: [
            { destination_amount: '19.5000000', path: [] },
            {
              destination_amount: '20.1250000',
              path: [{ asset_type: 'credit_alphanum4', asset_code: 'yXLM', asset_issuer: YXLM_ISSUER }],
            },
          ],
        }),
      });

    const paths = await findAllPaths('XLM', 'USDC', '50');
    assert.equal(paths.length, 2);
    assert.equal(paths[0].isBest, true);
    assert.equal(paths[0].destinationAmount, '20.1250');
    assert.deepEqual(paths[0].pathLabels, ['XLM', 'yXLM', 'USDC']);
    assert.equal(paths[1].rank, 2);
    assert.equal(paths[1].destinationAmount, '19.5000');
  } finally {
    server.strictSendPaths = origStrictSend;
  }
});

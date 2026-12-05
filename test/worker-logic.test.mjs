import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Interface, ZeroAddress } from 'ethers';
import worker from '../dashboard-worker/src/index.ts';
import { LIVE_PROOF } from '../dashboard-worker/src/proof.ts';
import { verifyAllLiveProofs } from '../dashboard-worker/src/rpc.ts';
import {
  buildVaultEnrollment,
  encodeEnrollVaultCalldata,
  isValidSafeHarbor,
  parseRadarTarget,
  rpcBatch,
  slotToAddress,
} from '../dashboard-worker/src/logic.mts';

const vault = '0xABcdEF0123456789abCdef0123456789Abcdef01';
const safeHarbor = '0x2222222222222222222222222222222222222222';
const implementation = '0x3333333333333333333333333333333333333333';
const target = { name: 'Test vault', category: 'Vault', address: vault };
const word = (address) => '0x' + address.slice(2).padStart(64, '0');
const zeroWord = word(ZeroAddress);
const calls = [
  { method: 'eth_blockNumber', params: [] },
  { method: 'eth_getTransactionReceipt', params: ['0x01'] },
];
const rpcResponse = (id, result) => ({ jsonrpc: '2.0', id, result });
const responseUrl = (payload) => 'data:application/json,' + encodeURIComponent(JSON.stringify(payload));

test('Worker rejects unsupported or absent inspection chains before contacting RPC', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected RPC call'));
  for (const chain of ['invalidchain', '', null]) {
    const url = new URL('https://worker.test/api/inspect');
    url.searchParams.set('address', vault);
    if (chain !== null) url.searchParams.set('chain', chain);
    const response = await worker.fetch(new Request(url), {}, {});
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /^Invalid chain/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('Worker returns JSON 404 and serves favicon 204 without contacting RPC', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected RPC call'));
  const missing = await worker.fetch(new Request('https://worker.test/api/nonexistent'), {}, {});
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(await missing.json(), { error: 'API route not found' });
  const favicon = await worker.fetch(new Request('https://worker.test/favicon.ico'), {}, {});
  assert.equal(favicon.status, 204);
  assert.equal(await favicon.text(), '');
  assert.equal(fetch.mock.callCount(), 0);
});

test('Worker returns CORS preflight 204 without contacting RPC', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected RPC call'));
  const request = new Request('https://worker.test/api/inspect', {
    method: 'OPTIONS',
    headers: { Origin: 'https://judge.test', 'Access-Control-Request-Headers': 'x-audit' },
  });
  const response = await worker.fetch(request, {}, {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'GET, OPTIONS');
  assert.equal(response.headers.get('Access-Control-Allow-Headers'), '*');
  assert.equal(await response.text(), '');
  assert.equal(fetch.mock.callCount(), 0);
});

test('missing cross-chain callback fails the expected 19-hop proof before contacting RPC', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected RPC call'));
  const incomplete = structuredClone(LIVE_PROOF);
  incomplete.crossChainProof.execution.callbackTxHash = null;

  const result = await verifyAllLiveProofs(incomplete);
  assert.equal(result.allConfirmed, false);
  assert.equal(result.totalChecked, 0);
  assert.equal(result.expectedCount, 19);
  assert.deepEqual(result.missingHops, ['cross-chain-base-to-sepolia:callback:eth']);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Moonwell Comptroller getter resolves upgradeability without a populated proxy slot', () => {
  const moonwell = { name: 'Moonwell Comptroller', category: 'Lending', address: '0xfBb21d0380beE3312B33c4353c8936a0F13EF26C' };
  const noSlots = ['0x6000', zeroWord, zeroWord, zeroWord, zeroWord];
  const result = parseRadarTarget(moonwell, noSlots, word(implementation));
  assert.equal(result.upgradeable, true);
  assert.equal(result.proxyStandard, 'Compound Comptroller Implementation');
  assert.equal(result.implementation, implementation);
  assert.match(result.recommendedShield, /Compound upgrade events require an adapter/);
  for (const empty of [null, '0x', zeroWord, '0x01' + word(implementation).slice(4)]) {
    assert.equal(parseRadarTarget(moonwell, noSlots, empty).upgradeable, false);
  }
});

test('Safe Transaction Builder and cast outputs carry identical Registry enrollment calldata', () => {
  const registryAddress = LIVE_PROOF.contracts.FlashSentinelRegistry;
  const owner = safeHarbor;
  const { abi } = JSON.parse(readFileSync(new URL('../artifacts/FlashSentinelRegistry.json', import.meta.url), 'utf8'));
  const registry = new Interface(abi);
  const tools = buildVaultEnrollment({
    chainId: 84532, registry: registryAddress, rpcUrl: 'https://sepolia.base.org',
    owner, vault, safeHarbor, allowlistedImpl: implementation, maxDrainBps: 2500,
  });
  const data = registry.encodeFunctionData('enrollVault', [vault.toLowerCase(), safeHarbor, implementation, 2500]);
  assert.equal(tools.enrollVaultCalldata, data);
  assert.equal(tools.castCommand, ['cast send --rpc-url https://sepolia.base.org --from', owner,
    '--interactive --data', data, registryAddress].join(' '));
  assert.equal(tools.safeTxBuilderJson.version, '1.0');
  assert.equal(tools.safeTxBuilderJson.chainId, '84532');
  assert.equal(tools.safeTxBuilderJson.meta.createdFromSafeAddress, owner);
  assert.ok(Number.isSafeInteger(tools.safeTxBuilderJson.createdAt));
  assert.deepEqual(tools.safeTxBuilderJson.transactions, [{ to: registryAddress, value: '0', data }]);
});

test('optional guard eth_call tolerates an EVM revert and surfaces provider errors', async () => {
  const optional = [{ method: 'eth_call', params: [{ to: vault, data: '0x583ee5e0' }, 'latest'], allowCallRevert: true }];
  const error = (code, message) => responseUrl([{ jsonrpc: '2.0', id: 1, error: { code, message } }]);
  assert.deepEqual(await rpcBatch(error(3, 'execution reverted'), optional), [null]);
  await assert.rejects(rpcBatch(error(-32005, 'rate limit exceeded'), optional), /rate limit exceeded/);
});

test('enrollVault calldata matches the compiled Registry ABI', () => {
  const { abi } = JSON.parse(readFileSync(new URL('../artifacts/FlashSentinelRegistry.json', import.meta.url), 'utf8'));
  const registry = new Interface(abi);
  for (const [allowlistedImpl, maxDrainBps] of [[implementation, 500], [ZeroAddress, 10000]]) {
    assert.equal(
      encodeEnrollVaultCalldata(vault, safeHarbor, allowlistedImpl, maxDrainBps),
      registry.encodeFunctionData('enrollVault', [vault.toLowerCase(), safeHarbor, allowlistedImpl, maxDrainBps]),
    );
  }
});

test('SafeHarbor validation and enrollment encoding reject zero or malformed addresses and invalid uint16 values', () => {
  assert.equal(isValidSafeHarbor(safeHarbor), true);
  for (const invalidHarbor of ['', null, undefined, ZeroAddress, '0x12', '0x' + 'g'.repeat(40)]) {
    assert.equal(isValidSafeHarbor(invalidHarbor), false);
  }
  assert.throws(() => encodeEnrollVaultCalldata(vault, '0x12', implementation, 2500), /Invalid enrollVault address/);
  assert.throws(() => encodeEnrollVaultCalldata(vault, ZeroAddress, implementation, 2500), /SafeHarbor address must be nonzero/);
  for (const invalidBps of [-1, 500.5, 65536, NaN]) {
    assert.throws(() => encodeEnrollVaultCalldata(vault, safeHarbor, ZeroAddress, invalidBps), /uint16/);
  }
});

test('rpcBatch orders results by ID, preserves explicit null, and handles an empty list', async () => {
  const endpoint = responseUrl([rpcResponse(2, null), rpcResponse(1, '0x2a')]);
  assert.deepEqual(await rpcBatch(endpoint, calls), ['0x2a', null]);
  assert.deepEqual(await rpcBatch([], []), []);
});

test('rpcBatch rejects a JSON-RPC item error even when another item succeeds', async () => {
  const endpoint = responseUrl([
    rpcResponse(1, '0x2a'),
    { jsonrpc: '2.0', id: 2, error: { code: -32000, message: 'upstream failed' } },
  ]);
  await assert.rejects(rpcBatch(endpoint, calls), /upstream failed/);
});

test('rpcBatch sends a JSON-RPC POST and rejects a non-success HTTP status', async (t) => {
  const endpoint = 'https://rpc.example.test/';
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  await assert.rejects(rpcBatch(endpoint, calls), /RPC batch HTTP 429/);
  assert.equal(transport.mock.callCount(), 1);
  const [url, request] = transport.mock.calls[0].arguments;
  assert.equal(url, endpoint);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(request.body), calls.map((call, index) => ({ jsonrpc: '2.0', id: index + 1, ...call })));
});

test('rpcBatch rejects malformed, missing, duplicate, and unexpected response items', async () => {
  const first = rpcResponse(1, '0x2a');
  const second = rpcResponse(2, null);
  for (const [batch, message] of [
    [{ error: { code: -32600 } }, /Invalid batch response/],
    [[first], /Incomplete batch response/],
    [[first, second, first], /Incomplete batch response/],
    [[first, first], /Invalid batch response item or ID/],
    [[first, rpcResponse(3, null)], /Invalid batch response item or ID/],
    [[first, rpcResponse('2', null)], /Invalid batch response item or ID/],
    [[first, null], /Invalid batch response item or ID/],
    [[first, { id: 2, result: null }], /Invalid batch response item or ID/],
    [[first, { jsonrpc: '2.0', id: 2 }], /Missing batch result/],
  ]) {
    await assert.rejects(rpcBatch(responseUrl(batch), calls), message);
  }
});

test('rpcBatch retries an invalid response on the next endpoint', async () => {
  const invalid = responseUrl([rpcResponse(1, '0x99')]);
  const valid = responseUrl([rpcResponse(1, '0x2a'), rpcResponse(2, null)]);
  assert.deepEqual(await rpcBatch([invalid, valid], calls), ['0x2a', null]);
});

test('slotToAddress extracts the low 20 bytes of a storage word', () => {
  assert.equal(slotToAddress('0x' + 'f'.repeat(24) + implementation.slice(2)), implementation);
  for (const invalid of [null, zeroWord, '0xabc', '0x' + 'g'.repeat(64), word(implementation) + '00']) {
    assert.equal(slotToAddress(invalid), null);
  }
});

test('parseRadarTarget distinguishes EIP-1967, legacy, and direct contracts without arbitrary numeric risk scores', () => {
  const code = '0x6080';
  const eip1967 = parseRadarTarget(target, [code, word(implementation), word(safeHarbor), word(vault), word(vault)]);
  assert.equal(eip1967.address, target.address);
  assert.equal(eip1967.bytecodeBytes, 2);
  assert.equal(eip1967.proxyStandard, 'EIP-1967 Implementation Slot');
  assert.equal(eip1967.slotStatus, 'Proxy slot populated');
  assert.equal('takeoverRiskScore' in eip1967, false);
  assert.equal(eip1967.implementation, implementation);
  assert.equal(eip1967.proxyAdmin, safeHarbor);
  assert.equal(eip1967.upgradeable, true);

  const legacy = parseRadarTarget(target, [code, zeroWord, zeroWord, word(implementation), word(safeHarbor)]);
  assert.equal(legacy.proxyStandard, 'OZ Legacy Proxy Slot');
  assert.equal(legacy.slotStatus, 'Proxy slot populated');
  assert.equal(legacy.implementation, implementation);
  assert.equal(legacy.proxyAdmin, safeHarbor);
  assert.equal(legacy.upgradeable, true);

  const direct = parseRadarTarget(target, [code, zeroWord, zeroWord, zeroWord, zeroWord]);
  assert.equal(direct.proxyStandard, 'No known proxy slots');
  assert.equal(direct.slotStatus, 'No proxy slot');
  assert.equal(direct.implementation, null);
  assert.equal(direct.proxyAdmin, null);
  assert.equal(direct.upgradeable, false);
});

test('parseRadarTarget rejects empty or malformed bytecode and incomplete or invalid storage words', () => {
  const slots = [zeroWord, zeroWord, zeroWord, zeroWord];
  for (const invalid of [
    ['0x', ...slots],
    ['0x1', ...slots],
    ['0xzz', ...slots],
    ['0x60', ...slots.slice(1)],
    ['0x60', ...slots, zeroWord],
    ['0x60', ...slots.slice(1), '0x1234'],
    ['0x60', ...slots.slice(1), null],
  ]) {
    assert.throws(() => parseRadarTarget(target, invalid), /Missing contract bytecode or proxy storage/);
  }
});

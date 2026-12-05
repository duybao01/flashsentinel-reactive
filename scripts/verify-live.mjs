import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Agent, request } from 'node:https';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';
import { compileAll } from './compile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const proofPath = path.resolve(__dirname, '..', 'deployments', 'live-proof.json');
const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));

const BASE_RPCS = ['https://base-sepolia-rpc.publicnode.com', 'https://base-sepolia.drpc.org', 'https://sepolia.base.org'];
const ETH_RPCS = [
  'https://ethereum-sepolia-rpc.publicnode.com',
  'https://sepolia.gateway.tenderly.co',
  'https://ethereum-sepolia.publicnode.com',
];
const LASNA_RPCS = ['https://lasna-rpc.rnk.dev/'];
const OMNI_SYSTEM = proof.network.systemContract.toLowerCase();
// Matches AbstractReactive's wildcard for unfiltered indexed topics.
const REACTIVE_IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313adn;

const EVENT_IFACE = new ethers.Interface([
  'event CooldownUpdated(uint64 oldCooldownSeconds, uint64 newCooldownSeconds)',
  'event Upgraded(address indexed implementation)',
  'event AdminChanged(address previousAdmin, address newAdmin)',
  'event LargeDrainDetected(address indexed actor, uint256 amountWei, uint256 drainBps, uint64 originTimestamp)',
  'event VaultEnrolled(address indexed vault, address indexed safeHarbor, address allowlistedImpl, uint16 maxDrainBps, uint64 enrolledAt)',
  'event BenignUpgradeIgnored(address indexed vault, address indexed allowlistedImpl, uint64 reactiveTimestamp)',
  'event PolicySyncedAndSubscribed(address indexed vault, address allowlistedImpl, uint16 maxDrainBps, uint64 reactiveTimestamp)',
  'event Subscribe(address indexed subscriber, uint256 indexed chainId, address indexed vault, uint256 topic0, uint256 topic1, uint256 topic2, uint256 topic3)',
  'event ThreatClassified(bytes32 indexed incidentId, address indexed vault, uint8 threatType, uint8 threatScore, bool callbackRequested, uint64 reactiveTimestamp)',
  'event EmergencyFrozenAndEvacuated(bytes32 indexed incidentId, address indexed safeHarbor, uint256 evacuatedWei, uint64 timestamp)',
  'event ShieldExecuted(bytes32 indexed incidentId, address indexed vault, uint8 indexed threatType, uint8 threatScore, address safeHarbor, uint256 evacuatedWei, uint64 originTimestamp, uint64 reactiveTimestamp, uint64 callbackTimestamp, uint64 endToEndSeconds, bytes32 evidenceHash)',
]);

const SHIELD_IFACE = new ethers.Interface(['function cooldownSeconds() view returns (uint64)']);
const sameAddr = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

const READ_ATTEMPTS = 3;
const READ_TIMEOUT_MS = 12_000;
const READ_BACKOFF_MS = 300;
const lasnaAgent = new Agent({ keepAlive: true, maxSockets: 2 });

async function retryRead(label, urls, read) {
  const failures = [];
  let cause;
  for (let attempt = 0; attempt < READ_ATTEMPTS; attempt += 1) {
    const url = urls[attempt % urls.length];
    try {
      return await read(url, AbortSignal.timeout(READ_TIMEOUT_MS));
    } catch (error) {
      cause = error;
      failures.push(`${url}: ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`);
      if (attempt + 1 < READ_ATTEMPTS) await delay(READ_BACKOFF_MS * (attempt + 1));
    }
  }
  throw new Error(`${label} failed after ${READ_ATTEMPTS} attempts: ${failures.join(' | ')}`, { cause });
}

async function postLasna(url, headers, body, signal) {
  // Reuse a limited number of sockets and apply the attempt deadline during connection setup.
  const response = await new Promise((resolve, reject) => {
    const req = request(url, {
      agent: lasnaAgent, method: 'POST', signal,
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body) },
    }, resolve);
    req.once('error', reject);
    req.end(body);
  });
  if (response.statusCode !== 200) {
    response.resume();
    throw new Error(`HTTP ${response.statusCode}`);
  }
  let text = '';
  response.setEncoding('utf8');
  for await (const chunk of response) text += chunk;
  return JSON.parse(text);
}

async function rpc(urls, method, params = []) {
  const headers = { 'Content-Type': 'application/json' };
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  return retryRead(method, urls, async (url, signal) => {
    let data;
    if (urls === LASNA_RPCS) {
      data = await postLasna(url, headers, body, signal);
    } else {
      const res = await fetch(url, { method: 'POST', headers, body, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    }
    if (data.error) throw new Error(data.error.message || 'RPC error');
    if (data.result == null) throw new Error('Missing JSON-RPC result');
    return data.result;
  });
}

const blockCache = new Map();
async function getBlockTimestamp(chainKey, rpcs, receipt) {
  const key = `${chainKey}:${receipt.blockHash}`;
  if (!blockCache.has(key)) {
    blockCache.set(
      key,
      rpc(rpcs, 'eth_getBlockByNumber', [receipt.blockNumber, false]).then((block) => {
        assert.equal(block.hash, receipt.blockHash, `Receipt block hash mismatch on ${chainKey}`);
        assert.equal(block.number, receipt.blockNumber, `Receipt block number mismatch on ${chainKey}`);
        assert.match(block.timestamp, /^0x[0-9a-f]+$/i, `Invalid block timestamp on ${chainKey}`);
        return Number(BigInt(block.timestamp));
      })
    );
  }
  return blockCache.get(key);
}

async function fetchTxProof(chainKey, rpcs, hash) {
  assert.match(hash, /^0x[0-9a-f]{64}$/i, `Invalid transaction hash on ${chainKey}`);
  const receipt = await rpc(rpcs, 'eth_getTransactionReceipt', [hash]);
  assert.equal(receipt.transactionHash?.toLowerCase(), hash.toLowerCase(), `Wrong receipt on ${chainKey}: ${hash}`);
  assert.equal(receipt.status, '0x1', `TX failed on ${chainKey}: ${hash}`);
  const timestamp = await getBlockTimestamp(chainKey, rpcs, receipt);
  return {
    hash,
    receipt,
    blockNumber: parseInt(receipt.blockNumber, 16),
    gasUsed: parseInt(receipt.gasUsed, 16),
    timestamp,
  };
}

function findEvent(receipt, eventName, emitterAddress = null) {
  for (const log of receipt.logs || []) {
    if (emitterAddress && !sameAddr(log.address, emitterAddress)) continue;
    try {
      const parsed = EVENT_IFACE.parseLog({ topics: log.topics, data: log.data });
      if (parsed && parsed.name === eventName) return { log, args: parsed.args };
    } catch {
      // ignore non-matching logs
    }
  }
  return null;
}

function countEmitterLogs(receipt, emitterAddress) {
  return (receipt.logs || []).filter((l) => sameAddr(l.address, emitterAddress)).length;
}

if (process.argv.includes('--latency-benchmark')) {
  await verifyLatencyBenchmark();
  lasnaAgent.destroy();
  await new Promise((resolve) => process.stdout.write('', resolve));
  process.exit(0);
}

const t0 = Date.now();
console.log('=== FlashSentinel Live 3-Network Deep On-Chain Verifier (Zero-Key) ===\n');

const xc = proof.crossChainProof;
const dynamic = proof.dynamicSubscribeProof;
const dt = dynamic.transactions;
const dc = dynamic.contracts;
const base = proof.contracts;
const eth = xc.contracts;
const shieldValues = (provider, sender, registry) => ({ _SERVICE_PROVIDER: provider, _CALLBACK_SENDER: sender, registry });
const reactiveValues = (originChainId, destinationChainId, registryAddress) => ({
  _SERVICE_PROVIDER: OMNI_SYSTEM, originChainId, destinationChainId, registryAddress,
});

const contractChecks = [
  ['Base Vault', BASE_RPCS, base.MonitoredDeFiVault, 'MonitoredDeFiVault'],
  ['Base Registry', BASE_RPCS, base.FlashSentinelRegistry, 'FlashSentinelRegistry'],
  ['Base Shield', BASE_RPCS, base.FlashSentinelShield, 'FlashSentinelShield',
    shieldValues(proof.network.callbackProxy, base.FlashSentinelReactive, base.FlashSentinelRegistry)],
  ['Base Reactive (Lasna)', LASNA_RPCS, base.FlashSentinelReactive, 'FlashSentinelReactive',
    reactiveValues(proof.network.originChainId, proof.network.originChainId, base.FlashSentinelRegistry)],
  ['Cross-chain Reactive (Lasna)', LASNA_RPCS, eth.LasnaCrossChainReactive, 'FlashSentinelReactive',
    reactiveValues(xc.originChainId, xc.destinationChainId, base.FlashSentinelRegistry)],
  ['Ethereum Treasury Vault', ETH_RPCS, eth.EthSepoliaTreasuryVault, 'MonitoredDeFiVault'],
  ['Ethereum Registry', ETH_RPCS, eth.EthSepoliaRegistry, 'FlashSentinelRegistry'],
  ['Ethereum Shield', ETH_RPCS, eth.EthSepoliaShield, 'FlashSentinelShield',
    shieldValues(xc.ethSepoliaCallbackProxy, eth.LasnaCrossChainReactive, eth.EthSepoliaRegistry)],
  ['Dynamic Reactive (Lasna)', LASNA_RPCS, dc.LasnaDynamicReactive, 'FlashSentinelReactive',
    reactiveValues(dynamic.chainId, dynamic.chainId, eth.EthSepoliaRegistry)],
  ['Ethereum Vault #2', ETH_RPCS, dc.EthSepoliaVault2, 'MonitoredDeFiVault'],
  ['Ethereum Dynamic Shield', ETH_RPCS, dc.EthSepoliaDynamicShield, 'FlashSentinelShield',
    shieldValues(xc.ethSepoliaCallbackProxy, dc.LasnaDynamicReactive, eth.EthSepoliaRegistry)],
];

const sourcifyChecks = contractChecks.filter(([, rpcs]) => rpcs !== LASNA_RPCS);
assert.equal(sourcifyChecks.length, 8);
async function verifySourcify([, rpcs, address]) {
  const chainId = rpcs === BASE_RPCS ? '84532' : '11155111';
  const label = `Sourcify ${chainId}/${address}`;
  const match = await retryRead(label, [`https://sourcify.dev/server/v2/contract/${chainId}/${address}`], async (url, signal) => {
    const response = await fetch(url, { signal });
    assert.equal(response.status, 200, `HTTP ${response.status}`);
    return response.json();
  });
  assert.ok(match.chainId === chainId && sameAddr(match.address, address), `${label} wrong contract`);
  assert.deepEqual([match.match, match.creationMatch, match.runtimeMatch],
    ['exact_match', 'exact_match', 'exact_match'], `${label} exact_match required`);
}
async function checkVaultFilters() {
  const { TopicFilters } = await rpc(LASNA_RPCS, 'rnk_getFilters');
  assert.ok(Array.isArray(TopicFilters), 'Lasna rnk_getFilters missing TopicFilters');
  const activeTopics = new Set(TopicFilters.filter((filter) => filter.ChainId === dynamic.chainId &&
    sameAddr(filter.Contract, dc.EthSepoliaVault2) && filter.Topics?.slice(1).every((topic) => topic === null) &&
    filter.Configs?.some((item) => item.Active === true && sameAddr(item.Contract, dc.LasnaDynamicReactive)))
    .map((filter) => filter.Topics?.[0]));
  const expected = ['Upgraded', 'AdminChanged', 'LargeDrainDetected'].map((event) => EVENT_IFACE.getEvent(event).topicHash);
  assert.ok(expected.every((topic) => activeTopics.has(topic)), 'Lasna rnk_getFilters missing an active Vault #2 topic');
}

const compiled = compileAll({ writeArtifacts: false });

const cooldownHardening = proof.cooldownHardening;
assert.equal(cooldownHardening.cooldownSeconds, 5);
const shieldChecks = [
  ['baseShield', 'Base Shield', 84532, BASE_RPCS, proof.contracts.FlashSentinelShield],
  ['ethereumShield', 'Ethereum L1 Shield', 11155111, ETH_RPCS, xc.contracts.EthSepoliaShield],
  ['ethereumDynamicShield', 'Ethereum Dynamic Shield', 11155111, ETH_RPCS, dc.EthSepoliaDynamicShield],
];

const [codes, scenarioTxs, xcTxs, dynTxs, cooldownChecks] = await Promise.all([
  Promise.all(contractChecks.map(([, rpcs, addr]) => rpc(rpcs, 'eth_getCode', [addr, 'latest']))),
  Promise.all(
    proof.scenarios.map(async (s) => ({
      scenario: s,
      origin: await fetchTxProof('base', BASE_RPCS, s.originTxHash),
      reactive: await fetchTxProof('lasna', LASNA_RPCS, s.reactiveTxHash),
      callback: s.callbackTxHash ? await fetchTxProof('base', BASE_RPCS, s.callbackTxHash) : null,
    }))
  ),
  Promise.all([
    fetchTxProof('base', BASE_RPCS, xc.execution.originTxHash),
    fetchTxProof('lasna', LASNA_RPCS, xc.execution.reactiveTxHash),
    fetchTxProof('eth', ETH_RPCS, xc.execution.callbackTxHash),
  ]),
  Promise.all([
    fetchTxProof('eth', ETH_RPCS, dt.enrollVault2TxHash),
    fetchTxProof('lasna', LASNA_RPCS, dt.lasnaDynamicSubscribeTxHash),
    fetchTxProof('eth', ETH_RPCS, dt.vault2AttackTxHash),
    fetchTxProof('lasna', LASNA_RPCS, dt.lasnaThreatDetectedTxHash),
    fetchTxProof('eth', ETH_RPCS, dt.ethSepoliaEvacuationCallbackTxHash),
  ]),
  Promise.all(shieldChecks.map(async ([key, name, chainId, rpcs, address]) => {
    const recorded = cooldownHardening.transactions[key];
    assert.equal(recorded.chainId, chainId, name + ' cooldown proof chain mismatch');
    assert.ok(sameAddr(recorded.shield, address), name + ' cooldown proof address mismatch');
    const [tx, callResult] = await Promise.all([
      fetchTxProof(chainId, rpcs, recorded.txHash),
      rpc(rpcs, 'eth_call', [{ to: address, data: SHIELD_IFACE.encodeFunctionData('cooldownSeconds') }, 'latest']),
    ]);
    const [cooldown] = SHIELD_IFACE.decodeFunctionResult('cooldownSeconds', callResult);
    assert.equal(cooldown, 5n, name + ' live cooldownSeconds mismatch');
    assert.equal(tx.blockNumber, recorded.blockNumber, name + ' cooldown receipt block mismatch');
    assert.ok(sameAddr(tx.receipt.to, address), name + ' cooldown receipt target mismatch');
    assert.ok(sameAddr(tx.receipt.from, proof.deployer), name + ' cooldown receipt sender mismatch');
    const event = findEvent(tx.receipt, 'CooldownUpdated', address);
    assert.ok(event, name + ' missing CooldownUpdated log');
    assert.equal(event.args.oldCooldownSeconds, 0n);
    assert.equal(event.args.newCooldownSeconds, cooldown);
    return { name, tx, cooldown };
  })),
  Promise.all(sourcifyChecks.map(verifySourcify)),
]);
await checkVaultFilters();

contractChecks.forEach(([name, , address, contractName, values = {}], idx) => {
  const code = codes[idx];
  assert.match(code, /^0x(?:[0-9a-f]{2})+$/i, `Invalid deployed bytecode: ${name}`);
  const { deployedBytecode, immutableReferences } = compiled[contractName];
  const expected = ethers.getBytes(deployedBytecode);
  assert.deepEqual(Object.keys(immutableReferences).sort(), Object.keys(values).sort(), `Unexpected immutables: ${name}`);

  // Instantiate only solc's immutable placeholders, using the expected deployment config.
  // The resulting hash covers every runtime byte, including compiler metadata.
  for (const [key, ranges] of Object.entries(immutableReferences)) {
    for (const { start, length } of ranges) {
      expected.set(ethers.getBytes(ethers.toBeHex(values[key], length)), start);
    }
  }
  const liveHash = ethers.keccak256(code);
  assert.equal(liveHash, ethers.keccak256(expected), `HEAD runtime bytecode mismatch: ${name} at ${address}`);
  console.log(`  [PASS] ${name.padEnd(27)} runtime Keccak-256 ${liveHash}`);
});

console.log('\nShield cooldown hardening (separate from the 19 scenario receipts):');
for (const { name, tx, cooldown } of cooldownChecks) {
  console.log('  [PASS] ' + name + ' cooldownSeconds=' + cooldown + ' status=' + tx.receipt.status + ' block=' + tx.blockNumber + ' CooldownUpdated(0,5) tx=' + tx.hash);
}

let checkedReceipts = 0;

// Assert Base Sepolia Scenarios (0..3)
for (const { scenario: s, origin, reactive, callback } of scenarioTxs) {
  console.log(`\nScenario: ${s.label}`);
  checkedReceipts += 2 + (callback ? 1 : 0);

  if (s.id === 'benign-allowlisted-upgrade') {
    const up = findEvent(origin.receipt, 'Upgraded', proof.contracts.MonitoredDeFiVault);
    assert.ok(up, 'Missing Upgraded log on benign scenario');
    const benign = findEvent(reactive.receipt, 'BenignUpgradeIgnored', proof.contracts.FlashSentinelReactive);
    assert.ok(benign, 'Missing BenignUpgradeIgnored log on Lasna');
    assert.ok(sameAddr(benign.args.vault, proof.contracts.MonitoredDeFiVault), 'Benign vault mismatch');
    assert.ok(sameAddr(benign.args.allowlistedImpl, up.args.implementation), 'Allowlisted impl mismatch');
    assert.equal(findEvent(reactive.receipt, 'ThreatClassified', proof.contracts.FlashSentinelReactive), null);
    assert.equal(countEmitterLogs(reactive.receipt, OMNI_SYSTEM), 0, 'Benign upgrade must emit 0 SYSTEM callbacks');
    assert.equal(callback, null, 'Benign upgrade must have no callback TX');

    console.log(`  [PASS] Origin (Base)          ${origin.hash.slice(0, 14)}... blk=#${origin.blockNumber} ts=${origin.timestamp} Upgraded(${up.args.implementation})`);
    console.log(`  [PASS] Reactive (Lasna)       ${reactive.hash.slice(0, 14)}... blk=#${reactive.blockNumber} ts=${reactive.timestamp} BenignUpgradeIgnored (0 callbacks)`);
    continue;
  }

  const expectedOriginEvent =
    s.threatType === 1 ? 'Upgraded' : s.threatType === 2 ? 'AdminChanged' : 'LargeDrainDetected';
  const originEv = findEvent(origin.receipt, expectedOriginEvent, proof.contracts.MonitoredDeFiVault);
  assert.ok(originEv, `Missing ${expectedOriginEvent} log on ${s.id}`);

  const threat = findEvent(reactive.receipt, 'ThreatClassified', proof.contracts.FlashSentinelReactive);
  assert.ok(threat, `Missing ThreatClassified on ${s.id}`);
  assert.equal(threat.args.incidentId.toLowerCase(), s.incidentId.toLowerCase(), 'Lasna incidentId mismatch');
  assert.ok(sameAddr(threat.args.vault, proof.contracts.MonitoredDeFiVault), 'Lasna vault mismatch');
  assert.equal(Number(threat.args.threatType), s.threatType, 'ThreatType mismatch');
  assert.equal(Number(threat.args.threatScore), s.threatScore, 'ThreatScore mismatch');
  assert.equal(threat.args.callbackRequested, true, 'Callback not requested');
  assert.ok(countEmitterLogs(reactive.receipt, OMNI_SYSTEM) >= 1, 'Missing SYSTEM callback request log');

  assert.ok(callback, `Missing callback TX on ${s.id}`);
  assert.ok(sameAddr(callback.receipt.to, proof.network.callbackProxy), 'Callback not delivered via Callback Proxy');

  const frozen = findEvent(callback.receipt, 'EmergencyFrozenAndEvacuated', proof.contracts.MonitoredDeFiVault);
  const shield = findEvent(callback.receipt, 'ShieldExecuted', proof.contracts.FlashSentinelShield);
  assert.ok(frozen, `Missing EmergencyFrozenAndEvacuated on ${s.id}`);
  assert.ok(shield, `Missing ShieldExecuted on ${s.id}`);

  assert.equal(frozen.args.incidentId.toLowerCase(), threat.args.incidentId.toLowerCase(), 'Vault incidentId != Lasna');
  assert.equal(shield.args.incidentId.toLowerCase(), threat.args.incidentId.toLowerCase(), 'Shield incidentId != Lasna');
  assert.ok(sameAddr(frozen.args.safeHarbor, proof.safeHarbor), 'Vault SafeHarbor mismatch');
  assert.ok(sameAddr(shield.args.safeHarbor, proof.safeHarbor), 'Shield SafeHarbor mismatch');
  assert.equal(frozen.args.evacuatedWei.toString(), s.evacuatedWei, 'Vault evacuatedWei mismatch');
  assert.equal(shield.args.evacuatedWei.toString(), s.evacuatedWei, 'Shield evacuatedWei mismatch');

  const trueDeltaSec = callback.timestamp - origin.timestamp;
  const blockDelta = callback.blockNumber - origin.blockNumber;
  assert.equal(trueDeltaSec, s.endToEndSeconds, `Block-timestamp delta mismatch on ${s.id}`);
  assert.equal(Number(shield.args.endToEndSeconds), trueDeltaSec, `Shield endToEndSeconds mismatch on ${s.id}`);
  assert.equal(blockDelta, s.baseSepoliaBlockDelta, `Base block delta mismatch on ${s.id}`);

  console.log(`  [PASS] Origin (Base)          ${origin.hash.slice(0, 14)}... blk=#${origin.blockNumber} ts=${origin.timestamp} ${expectedOriginEvent}`);
  console.log(`  [PASS] Reactive (Lasna)       ${reactive.hash.slice(0, 14)}... blk=#${reactive.blockNumber} ts=${reactive.timestamp} ThreatClassified(type=${s.threatType}, score=${s.threatScore})`);
  console.log(
    `  [PASS] Callback (Base)        ${callback.hash.slice(0, 14)}... blk=#${callback.blockNumber} ts=${callback.timestamp} delta=${trueDeltaSec}s (${blockDelta} blks) evacuated=${s.evacuatedWei} wei id=${s.incidentId.slice(0, 12)}...`
  );
}

// Assert Cross-Chain Base Sepolia (84532) -> Lasna (5318007) -> Eth Sepolia (11155111)
{
  const ex = xc.execution;
  const [origin, reactive, callback] = xcTxs;
  checkedReceipts += 3;
  console.log(`\nScenario: ${ex.label}`);

  const up = findEvent(origin.receipt, 'Upgraded', xc.contracts.BaseOriginVault);
  assert.ok(up, 'Missing cross-chain Upgraded log on Base');

  const threat = findEvent(reactive.receipt, 'ThreatClassified', xc.contracts.LasnaCrossChainReactive);
  assert.ok(threat, 'Missing cross-chain ThreatClassified on Lasna');
  assert.equal(threat.args.incidentId.toLowerCase(), ex.incidentId.toLowerCase(), 'Cross-chain Lasna incidentId mismatch');
  assert.equal(threat.args.callbackRequested, true);
  assert.ok(countEmitterLogs(reactive.receipt, OMNI_SYSTEM) >= 1, 'Missing SYSTEM callback log for cross-chain');

  assert.ok(sameAddr(callback.receipt.to, xc.ethSepoliaCallbackProxy), 'L1 callback not delivered via Eth Callback Proxy');
  const frozen = findEvent(callback.receipt, 'EmergencyFrozenAndEvacuated', xc.contracts.EthSepoliaTreasuryVault);
  const shield = findEvent(callback.receipt, 'ShieldExecuted', xc.contracts.EthSepoliaShield);
  assert.ok(frozen && shield, 'Missing L1 EmergencyFrozenAndEvacuated or ShieldExecuted');

  assert.equal(frozen.args.incidentId.toLowerCase(), threat.args.incidentId.toLowerCase(), 'L1 Vault incidentId != Lasna');
  assert.equal(shield.args.incidentId.toLowerCase(), threat.args.incidentId.toLowerCase(), 'L1 Shield incidentId != Lasna');
  assert.ok(sameAddr(frozen.args.safeHarbor, proof.safeHarbor), 'L1 SafeHarbor mismatch');
  assert.equal(frozen.args.evacuatedWei.toString(), ex.evacuatedWei, 'L1 Vault evacuatedWei mismatch');
  assert.equal(shield.args.evacuatedWei.toString(), ex.evacuatedWei, 'L1 Shield evacuatedWei mismatch');

  const trueOriginToCallbackSec = callback.timestamp - origin.timestamp;
  const lasnaToCallbackSec = Number(shield.args.endToEndSeconds);
  assert.equal(trueOriginToCallbackSec, ex.endToEndSeconds, 'L2->L1 Origin->Callback block delta mismatch');
  assert.equal(Number(shield.args.originTimestamp), 0, 'Expected originTimestamp=0 on cross-chain destination Shield');
  assert.equal(lasnaToCallbackSec, callback.timestamp - reactive.timestamp, 'L1 Shield Lasna->Callback delta mismatch');

  console.log(`  [PASS] Origin (Base 84532)    ${origin.hash.slice(0, 14)}... blk=#${origin.blockNumber} ts=${origin.timestamp} Upgraded(${up.args.implementation})`);
  console.log(`  [PASS] Reactive (Lasna)       ${reactive.hash.slice(0, 14)}... blk=#${reactive.blockNumber} ts=${reactive.timestamp} ThreatClassified(type=1, score=100)`);
  console.log(
    `  [PASS] Callback (Eth 11155111) ${callback.hash.slice(0, 14)}... blk=#${callback.blockNumber} ts=${callback.timestamp} origin->cb=${trueOriginToCallbackSec}s | lasna->cb=${lasnaToCallbackSec}s (shield) evacuated=${ex.evacuatedWei} wei id=${ex.incidentId.slice(0, 12)}...`
  );
}

// Assert Dynamic Runtime SYSTEM.subscribe() inside react() on Vault #2
{
  const [enroll, dynSub, attack, detect, callback] = dynTxs;
  checkedReceipts += 5;
  console.log('\nScenario: Zero-Admin Dynamic Runtime SYSTEM.subscribe() in react() on Vault #2');

  const enrolled = findEvent(enroll.receipt, 'VaultEnrolled', xc.contracts.EthSepoliaRegistry);
  assert.ok(enrolled, 'Missing VaultEnrolled for Vault #2');
  assert.ok(sameAddr(enrolled.args.vault, dc.EthSepoliaVault2), 'Enrolled vault != Vault #2');
  assert.ok(sameAddr(enrolled.args.safeHarbor, proof.safeHarbor), 'Vault #2 SafeHarbor mismatch');

  const synced = findEvent(dynSub.receipt, 'PolicySyncedAndSubscribed', dc.LasnaDynamicReactive);
  assert.ok(synced, 'Missing PolicySyncedAndSubscribed on Lasna');
  assert.ok(sameAddr(synced.args.vault, dc.EthSepoliaVault2), 'Subscribed vault != Vault #2');
  assert.ok(sameAddr(synced.args.allowlistedImpl, enrolled.args.allowlistedImpl), 'Synced allowlist mismatch');
  assert.equal(synced.args.maxDrainBps, enrolled.args.maxDrainBps, 'Synced drain policy mismatch');
  const sysSubs = countEmitterLogs(dynSub.receipt, OMNI_SYSTEM);
  assert.equal(sysSubs, 3, `Expected 3 SYSTEM.subscribe() logs inside react(), got ${sysSubs}`);
  const subscribedTopics = new Set();
  for (const log of dynSub.receipt.logs.filter((entry) => sameAddr(entry.address, OMNI_SYSTEM))) {
    const subscription = EVENT_IFACE.parseLog(log);
    assert.equal(subscription?.name, 'Subscribe', 'Unexpected SYSTEM event in enrollment receipt');
    const { subscriber, chainId, vault, topic0, topic1, topic2, topic3 } = subscription.args;
    assert.ok(sameAddr(subscriber, dc.LasnaDynamicReactive), 'SYSTEM subscriber mismatch');
    assert.equal(chainId, BigInt(proof.dynamicSubscribeProof.chainId), 'SYSTEM subscription chain mismatch');
    assert.ok(sameAddr(vault, dc.EthSepoliaVault2), 'SYSTEM subscription vault mismatch');
    assert.deepEqual([topic1, topic2, topic3], [REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE]);
    subscribedTopics.add(topic0);
  }
  assert.deepEqual(subscribedTopics, new Set(
    ['Upgraded', 'AdminChanged', 'LargeDrainDetected'].map((name) => BigInt(EVENT_IFACE.getEvent(name).topicHash))
  ), 'SYSTEM subscription topics mismatch');

  const up = findEvent(attack.receipt, 'Upgraded', dc.EthSepoliaVault2);
  assert.ok(up, 'Missing Upgraded attack log on Vault #2');

  const threat = findEvent(detect.receipt, 'ThreatClassified', dc.LasnaDynamicReactive);
  assert.ok(threat, 'Missing ThreatClassified for Vault #2');
  assert.ok(sameAddr(threat.args.vault, dc.EthSepoliaVault2), 'Detected threat vault != Vault #2');
  assert.equal(threat.args.callbackRequested, true);
  assert.ok(countEmitterLogs(detect.receipt, OMNI_SYSTEM) >= 1, 'Missing SYSTEM callback log for Vault #2');

  assert.ok(sameAddr(callback.receipt.to, xc.ethSepoliaCallbackProxy), 'Vault #2 callback not via Eth Callback Proxy');
  const frozen = findEvent(callback.receipt, 'EmergencyFrozenAndEvacuated', dc.EthSepoliaVault2);
  const shield = findEvent(callback.receipt, 'ShieldExecuted', dc.EthSepoliaDynamicShield);
  assert.ok(frozen && shield, 'Missing Vault #2 EmergencyFrozenAndEvacuated or ShieldExecuted');

  assert.equal(frozen.args.incidentId.toLowerCase(), threat.args.incidentId.toLowerCase(), 'Vault #2 incidentId != Lasna');
  assert.equal(shield.args.incidentId.toLowerCase(), threat.args.incidentId.toLowerCase(), 'DynamicShield incidentId != Lasna');
  assert.ok(sameAddr(frozen.args.safeHarbor, proof.safeHarbor), 'Vault #2 SafeHarbor mismatch');
  assert.equal(frozen.args.evacuatedWei.toString(), dt.evacuatedWei, 'Vault #2 evacuatedWei mismatch');
  assert.equal(shield.args.evacuatedWei.toString(), dt.evacuatedWei, 'DynamicShield evacuatedWei mismatch');

  const trueDeltaSec = callback.timestamp - attack.timestamp;
  const l1Blocks = callback.blockNumber - attack.blockNumber;
  assert.equal(sysSubs, dt.lasnaSystemSubscribeCount, "Manifest subscription count mismatch");
  assert.equal(attack.blockNumber, dt.vault2AttackBlock, "Vault #2 origin block mismatch");
  assert.equal(callback.blockNumber, dt.ethSepoliaEvacuationCallbackBlock, "Vault #2 callback block mismatch");
  assert.equal(attack.timestamp, dt.originTimestamp, "Vault #2 origin timestamp mismatch");
  assert.equal(callback.timestamp, dt.callbackTimestamp, "Vault #2 callback timestamp mismatch");
  assert.equal(Number(shield.args.endToEndSeconds), trueDeltaSec, 'Vault #2 Shield endToEndSeconds mismatch');

  console.log(`  [PASS] Enroll Vault #2 (Eth)  ${enroll.hash.slice(0, 14)}... blk=#${enroll.blockNumber} ts=${enroll.timestamp} VaultEnrolled`);
  console.log(`  [PASS] Auto-Subscribe (Lasna) ${dynSub.hash.slice(0, 14)}... blk=#${dynSub.blockNumber} ts=${dynSub.timestamp} PolicySyncedAndSubscribed (${sysSubs}x SYSTEM.subscribe)`);
  console.log(`  [PASS] Attack Vault #2 (Eth)  ${attack.hash.slice(0, 14)}... blk=#${attack.blockNumber} ts=${attack.timestamp} Upgraded(${up.args.implementation})`);
  console.log(`  [PASS] Detect Threat (Lasna)  ${detect.hash.slice(0, 14)}... blk=#${detect.blockNumber} ts=${detect.timestamp} ThreatClassified(type=1, score=100)`);
  console.log(
    `  [PASS] Evacuate Vault #2 (Eth) ${callback.hash.slice(0, 14)}... blk=#${callback.blockNumber} ts=${callback.timestamp} delta=${trueDeltaSec}s (${l1Blocks} L1 blk) evacuated=${dt.evacuatedWei} wei id=${threat.args.incidentId.slice(0, 12)}...`
  );
}

assert.equal(contractChecks.length, 11, 'Expected 11 deployed contracts');
assert.equal(checkedReceipts, 19, 'Expected 19 scenario receipts');
assert.equal(cooldownChecks.length, 3, 'Expected 3 shield cooldowns');
const elapsedMs = Date.now() - t0;
console.log(
  `\nALL DEEP CHECKS PASSED in ${(elapsedMs / 1000).toFixed(2)}s: ${contractChecks.length}/${contractChecks.length} HEAD runtime bytecode parity + 8/8 Sourcify exact_match + 3/3 active Lasna rnk_getFilters + ${checkedReceipts}/${checkedReceipts} receipts status=0x1 + decoded logs, incident IDs, evacuated wei & block-timestamp deltas verified + 3/3 Shield cooldowns = 5!`
);

async function getBenchmarkLasnaReceipts(hashes) {
  const receipts = new Map();
  for (let i = 0; i < hashes.length; i += 5) {
    const group = hashes.slice(i, i + 5);
    const payload = JSON.stringify(group.map((hash, id) => ({
      jsonrpc: '2.0', id, method: 'eth_getTransactionReceipt', params: [hash],
    })));
    const results = await retryRead('Lasna benchmark receipt batch', LASNA_RPCS, async (url, signal) => {
      const response = await postLasna(url, { 'Content-Type': 'application/json' }, payload, signal);
      assert.equal(response?.length, group.length, 'Wrong Lasna batch response length');
      return group.map((hash, id) => {
        const receipt = response.find((item) => item.id === id)?.result;
        assert.equal(receipt?.transactionHash?.toLowerCase(), hash.toLowerCase(), `Wrong Lasna receipt for ${hash}`);
        assert.equal(receipt.status, '0x1', `Lasna transaction failed: ${hash}`);
        return receipt;
      });
    });
    group.forEach((hash, index) => receipts.set(hash, results[index]));
  }
  return receipts;
}

async function verifyLatencyBenchmark() {
  const benchmarkPath = path.resolve(__dirname, '..', 'deployments', 'base-latency-benchmark.json');
  const benchmark = JSON.parse(fs.readFileSync(benchmarkPath, 'utf8'));
  const { vault, registry, reactive, shield } = benchmark.testnetContracts;
  const deployed = {
    registry: proof.contracts.FlashSentinelRegistry,
    reactive: proof.contracts.FlashSentinelReactive,
    shield: proof.contracts.FlashSentinelShield,
    vault: proof.contracts.MonitoredDeFiVault,
  };
  assert.ok(sameAddr(registry, deployed.registry), 'Benchmark Registry differs from submission');
  assert.ok(sameAddr(reactive, deployed.reactive), 'Benchmark Reactive differs from submission');
  assert.ok(sameAddr(shield, deployed.shield), 'Benchmark Shield differs from submission');
  assert.ok(!sameAddr(vault, deployed.vault), 'Benchmark vault must be separate from the demo vault');
  assert.equal(benchmark.cooldownSeconds, 5, 'Unexpected benchmark cooldown');
  const confirmed = benchmark.runs.filter((run) => run.outcome === 'confirmed');
  assert.ok(confirmed.length > 0 && benchmark.runs.length <= benchmark.plannedRuns, 'Invalid benchmark sample count');
  const [enrollment, lasnaReceipts] = await Promise.all([
    fetchTxProof('base', BASE_RPCS, benchmark.enrollmentTx),
    getBenchmarkLasnaReceipts([benchmark.subscriptionTx, ...confirmed.map((run) => run.lasnaTx)]),
  ]);
  const enrolled = findEvent(enrollment.receipt, 'VaultEnrolled', registry);
  const subscribed = findEvent(lasnaReceipts.get(benchmark.subscriptionTx), 'PolicySyncedAndSubscribed', reactive);
  assert.ok(sameAddr(enrolled?.args.vault, vault) && sameAddr(subscribed?.args.vault, vault), 'Benchmark enrollment or subscription mismatch');

  const seen = new Set();
  const blocks = [];
  const seconds = [];
  let previousCallbackTimestamp;
  for (const run of confirmed) {
    const [origin, callback] = await Promise.all([
      fetchTxProof('base', BASE_RPCS, run.originTx),
      fetchTxProof('base', BASE_RPCS, run.callbackTx),
    ]);
    const signal = findEvent(origin.receipt, 'LargeDrainDetected', vault);
    const threat = findEvent(lasnaReceipts.get(run.lasnaTx), 'ThreatClassified', reactive);
    const handled = findEvent(callback.receipt, 'ShieldExecuted', shield);
    const frozen = findEvent(callback.receipt, 'EmergencyFrozenAndEvacuated', vault);
    assert.ok(signal && threat && handled && frozen, `Run ${run.run}: expected four event logs`);
    const incident = ethers.solidityPackedKeccak256(
      ['uint256', 'address', 'uint256', 'uint256', 'uint256'],
      [84532, vault, BigInt(origin.hash), BigInt(signal.log.logIndex), BigInt(signal.log.topics[0])],
    );
    assert.ok(!seen.has(incident), `Run ${run.run}: duplicate incident`);
    seen.add(incident);
    assert.equal(signal.args.drainBps, 5000n, `Run ${run.run}: wrong workload`);
    assert.ok(threat.args.callbackRequested && sameAddr(threat.args.vault, vault) && sameAddr(handled.args.vault, vault));
    for (const event of [threat, handled, frozen]) {
      assert.equal(event.args.incidentId, incident, `Run ${run.run}: incident does not match origin`);
    }
    assert.ok(sameAddr(handled.args.safeHarbor, enrolled.args.safeHarbor) && sameAddr(frozen.args.safeHarbor, enrolled.args.safeHarbor));
    assert.equal(handled.args.evacuatedWei, ethers.parseEther('0.000001'));
    assert.equal(frozen.args.evacuatedWei, handled.args.evacuatedWei);
    assert.equal(String(handled.args.evacuatedWei), run.evacuatedWei);
    assert.equal(run.incidentId, incident);
    assert.equal(origin.timestamp, run.originTimestamp);
    assert.equal(callback.timestamp, run.callbackTimestamp);
    assert.equal(origin.blockNumber, run.originBlock);
    assert.equal(callback.blockNumber, run.callbackBlock);
    if (previousCallbackTimestamp != null) {
      assert.ok(origin.timestamp >= previousCallbackTimestamp + benchmark.cooldownSeconds, `Run ${run.run}: trigger overlaps cooldown`);
    }
    previousCallbackTimestamp = callback.timestamp;
    const blockDelta = callback.blockNumber - origin.blockNumber;
    const blockSeconds = callback.timestamp - origin.timestamp;
    assert.equal(run.blockDelta, blockDelta);
    assert.equal(run.blockSeconds, blockSeconds);
    assert.equal(Number(handled.args.endToEndSeconds), blockSeconds);
    blocks.push(blockDelta);
    seconds.push(blockSeconds);
  }
  function nearestRank(values, quantile) {
    return values.toSorted((a, b) => a - b)[Math.ceil(quantile * values.length) - 1];
  }
  console.log(`BASE LATENCY BENCHMARK VERIFIED: ${confirmed.length}/${benchmark.runs.length} broadcast runs confirmed; ${confirmed.length * 3} run receipts; p50/p95 ${nearestRank(blocks, 0.5)}/${nearestRank(blocks, 0.95)} blocks and ${nearestRank(seconds, 0.5)}/${nearestRank(seconds, 0.95)} s by block timestamp.`);
}

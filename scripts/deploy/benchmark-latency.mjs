import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Agent, request } from 'node:https';
import { ethers } from 'ethers';
import { compileAll } from '../compile.mjs';
import { loadEnv, readProof, requirePrivateKey, sleep } from './env.mjs';

const ETHEREUM = process.argv.includes('--ethereum');
const ORIGIN_CHAIN = ETHEREUM ? 11155111n : 84532n;
const ORIGIN_NAME = ETHEREUM ? 'Ethereum Sepolia' : 'Base Sepolia';
const LASNA_CHAIN = 5318007n;
const DRAIN_BPS = 5000;
const VAULT_FUNDS = ethers.parseEther('0.000001');
const DEFAULT_ORIGIN_RPC = ETHEREUM
  ? 'https://ethereum-sepolia-rpc.publicnode.com'
  : 'https://base-sepolia-rpc.publicnode.com';
const LASNA_RPC = 'https://lasna-rpc.rnk.dev/';
const SAMPLE_TIMEOUT_MS = ETHEREUM ? 60_000 : 35_000;
const POLL_MS = 650;

const lasnaAgent = new Agent({ keepAlive: true, maxSockets: 3 });

async function lasnaRpc(method, params = []) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  const response = await new Promise((resolve, reject) => {
    const req = request(LASNA_RPC, {
      agent: lasnaAgent, method: 'POST', signal: AbortSignal.timeout(6500),
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, resolve);
    req.once('error', reject);
    req.end(body);
  });
  assert.equal(response.statusCode, 200, `Lasna ${method}: HTTP ${response.statusCode}`);
  let text = '';
  for await (const chunk of response) text += chunk;
  const { result, error } = JSON.parse(text);
  assert.ok(!error && result != null, `Lasna ${method}: ${error?.message ?? 'missing result'}`);
  return result;
}

async function poll(label, read, timeoutMs = SAMPLE_TIMEOUT_MS) {
  const until = performance.now() + timeoutMs;
  let consecutiveErrors = 0;
  while (performance.now() < until) {
    try {
      const value = await read();
      if (value != null) return value;
      consecutiveErrors = 0;
    } catch (error) {
      if (++consecutiveErrors === 2) throw new Error(`${label}: two consecutive RPC errors`, { cause: error });
    }
    await sleep(POLL_MS);
  }
  throw new Error(`${label}: no result within ${timeoutMs} ms`);
}

function incidentIdFor(vault, origin, signal) {
  return ethers.solidityPackedKeccak256(
    ['uint256', 'address', 'uint256', 'uint256', 'uint256'],
    [ORIGIN_CHAIN, vault, BigInt(origin.hash), signal.index, BigInt(signal.topics[0])],
  );
}

async function confirmed(tx) {
  const receipt = await tx.wait(1, SAMPLE_TIMEOUT_MS);
  assert.equal(receipt?.status, 1, `Transaction failed: ${tx.hash}`);
  return receipt;
}

async function run() {
  const [rawCount = '20', destination, deadline] = process.argv.slice(2).filter((arg) => arg !== '--ethereum');
  const count = Number(rawCount);
  assert.ok(Number.isInteger(count) && count >= 1 && count <= 40, 'Expected 1 to 40 samples');
  assert.ok(destination, 'Pass a path for the signed-run evidence JSON');
  const stopAt = deadline ? Date.parse(deadline) : Infinity;
  assert.ok(stopAt > Date.now() + 75_000, 'Benchmark deadline is too close');
  loadEnv();
  const manifest = readProof();
  const published = ETHEREUM ? {
    FlashSentinelRegistry: manifest.crossChainProof.contracts.EthSepoliaRegistry,
    FlashSentinelReactive: manifest.dynamicSubscribeProof.contracts.LasnaDynamicReactive,
    FlashSentinelShield: manifest.dynamicSubscribeProof.contracts.EthSepoliaDynamicShield,
  } : manifest.contracts;
  const configuredRpc = ETHEREUM ? process.env.ETH_SEPOLIA_RPC : process.env.BASE_SEPOLIA_RPC;
  const feed = new ethers.FetchRequest(configuredRpc || DEFAULT_ORIGIN_RPC);
  feed.timeout = 7000;
  const provider = new ethers.JsonRpcProvider(feed, undefined, { batchMaxCount: 1, pollingInterval: POLL_MS });

  try {
    const wallet = new ethers.Wallet(requirePrivateKey(), provider);
    const signer = new ethers.NonceManager(wallet);
    const [originNet, reactNet, funds] = await Promise.all([
      provider.getNetwork(), lasnaRpc('eth_chainId'), provider.getBalance(wallet.address),
    ]);
    assert.equal(originNet.chainId, ORIGIN_CHAIN, `Expected ${ORIGIN_NAME}`);
    assert.equal(BigInt(reactNet), LASNA_CHAIN, 'Expected Reactive Lasna');
    assert.ok(funds >= ethers.parseEther('0.0001'), `Need at least 0.0001 testnet ETH on ${ORIGIN_NAME}`);
    const artifacts = compileAll({ writeArtifacts: false });
    const { MonitoredDeFiVault, FlashSentinelRegistry, FlashSentinelShield, FlashSentinelReactive } = artifacts;
    const shield = new ethers.Contract(published.FlashSentinelShield, FlashSentinelShield.abi, provider);
    const registry = new ethers.Contract(published.FlashSentinelRegistry, FlashSentinelRegistry.abi, signer);
    const reactiveABI = new ethers.Interface(FlashSentinelReactive.abi);
    const vaultABI = new ethers.Interface(MonitoredDeFiVault.abi);
    const known = manifest.scenarios.find((scenario) => scenario.threatType === 3);
    const dynamic = manifest.dynamicSubscribeProof.transactions;
    const referenceHash = ETHEREUM ? dynamic.vault2AttackTxHash : known.originTxHash;
    const referenceTopic = vaultABI.getEvent(ETHEREUM ? 'Upgraded' : 'LargeDrainDetected').topicHash;
    const priorReceipt = await provider.getTransactionReceipt(referenceHash);
    const priorSignal = priorReceipt?.logs.find((log) => log.topics[0] === referenceTopic);
    assert.ok(priorSignal, 'Known benchmark reference lacks the signal log');
    let priorIncidentId = known.incidentId;
    if (ETHEREUM) {
      const referenceReaction = await lasnaRpc('eth_getTransactionReceipt', [dynamic.lasnaThreatDetectedTxHash]);
      const threatTopic = reactiveABI.getEvent('ThreatClassified').topicHash;
      const classification = referenceReaction.logs.find((log) => log.topics[0] === threatTopic);
      assert.ok(classification, 'Known Ethereum benchmark reference lacks the Lasna classification log');
      priorIncidentId = reactiveABI.parseLog(classification).args.incidentId;
    }
    assert.equal(incidentIdFor(priorSignal.address, priorReceipt, priorSignal), priorIncidentId, 'Incident ID cross-check failed');
    const drainTopic = vaultABI.getEvent('LargeDrainDetected').topicHash;
    const [cooldown, registryAddress, lasnaStart] = await Promise.all([
      shield.cooldownSeconds(), shield.registry(), lasnaRpc('eth_blockNumber'),
    ]);
    assert.equal(registryAddress.toLowerCase(), published.FlashSentinelRegistry.toLowerCase());
    assert.equal(cooldown, 5n, 'Expected submitted Shield cooldown of five seconds');
    const proof = {
      route: [ORIGIN_NAME, 'Reactive Lasna', ORIGIN_NAME],
      workload: 'Owner-generated 50% test drain signal on a dedicated testnet vault funded with 0.000001 testnet ETH per run',
      measurement: 'Destination callback block timestamp minus origin block timestamp (one-second resolution)',
      observer: `Monotonic time from first origin receipt observed to first matching ShieldExecuted log observed, ${POLL_MS} ms delay between polls plus RPC time`,
      timeoutMs: SAMPLE_TIMEOUT_MS, plannedRuns: count, createdAt: new Date().toISOString(),
      testnetContracts: { registry: published.FlashSentinelRegistry, reactive: published.FlashSentinelReactive, shield: published.FlashSentinelShield },
      cooldownSeconds: Number(cooldown), runs: [],
    };
    const save = () => writeFileSync(destination, JSON.stringify(proof, null, 2) + '\n', 'utf8');
    const factory = new ethers.ContractFactory(MonitoredDeFiVault.abi, MonitoredDeFiVault.bytecode, signer);
    const vault = await factory.deploy(wallet.address, wallet.address, { value: VAULT_FUNDS });
    const deployment = await confirmed(vault.deploymentTransaction());
    const vaultAddress = await vault.getAddress();
    proof.testnetContracts.vault = vaultAddress;
    proof.vaultDeploymentTx = deployment.hash;
    save();
    await confirmed(await vault.setSentinelShield(published.FlashSentinelShield));
    const enrollment = await confirmed(await registry.enrollVault(vaultAddress, wallet.address, ethers.ZeroAddress, 2500));
    proof.enrollmentTx = enrollment.hash;
    save();
    console.log(`TESTNET vault ${vaultAddress}; enrollment ${enrollment.hash}; ${count} planned runs`);
    const vaultTopic = ethers.zeroPadValue(vaultAddress, 32);
    const policyTopic = reactiveABI.getEvent('PolicySyncedAndSubscribed').topicHash;
    const threatTopic = reactiveABI.getEvent('ThreatClassified').topicHash;
    const filterLasna = (fromBlock, topics) => lasnaRpc('eth_getLogs', [{ fromBlock, toBlock: 'latest', address: published.FlashSentinelReactive, topics }]);
    const sync = await poll('Dynamic vault subscription on Lasna', async () => {
      const logs = await filterLasna(lasnaStart, [policyTopic, vaultTopic]);
      return logs[0];
    });
    proof.subscriptionTx = sync.transactionHash;
    save();
    console.log(`SUBSCRIBED ${sync.transactionHash}`);

    let previousCallbackTimestamp;
    for (let i = 1; i <= count; i++) {
      if (Date.now() + (ETHEREUM ? 120_000 : 70_000) >= stopAt) { proof.finishReason = 'Stopped at the run deadline'; break; }
      if (previousCallbackTimestamp != null) {
        await confirmed(await vault.resetAfterGovernanceReview());
        await confirmed(await vault.deposit({ value: VAULT_FUNDS }));
        await poll('Shield cooldown', async () => {
          const latest = await provider.getBlock('latest');
          return latest.timestamp >= previousCallbackTimestamp + Number(cooldown) ? latest : undefined;
        });
      }
      const lasnaBefore = await lasnaRpc('eth_blockNumber');
      const row = { run: i, outcome: 'broadcast' };
      const originTx = await vault.triggerRapidDrain(DRAIN_BPS);
      row.originTx = originTx.hash;
      proof.runs.push(row);
      save();
      try {
        const origin = await confirmed(originTx);
        const observedOrigin = performance.now();
        const signal = origin.logs.find((log) => log.topics[0] === drainTopic);
        assert.equal(signal?.address.toLowerCase(), vaultAddress.toLowerCase(), 'Unexpected origin event');
        const incidentId = incidentIdFor(vaultAddress, origin, signal);
        const callback = await poll(`Callback for run ${i}`, async () => {
          const logs = await shield.queryFilter(shield.filters.ShieldExecuted(incidentId, vaultAddress), origin.blockNumber, 'latest');
          return logs[0];
        });
        const observedCallback = performance.now();
        const [originBlock, callbackBlock, callbackReceipt, reaction] = await Promise.all([
          provider.getBlock(origin.blockHash), provider.getBlock(callback.blockHash),
          provider.getTransactionReceipt(callback.transactionHash),
          poll(`Lasna reaction for run ${i}`, async () => {
            const logs = await filterLasna(lasnaBefore, [threatTopic, incidentId, vaultTopic]);
            return logs[0];
          }),
        ]);
        const reactionReceipt = await lasnaRpc('eth_getTransactionReceipt', [reaction.transactionHash]);
        assert.equal(BigInt(reactionReceipt.status), 1n, 'Lasna reaction transaction failed');
        assert.equal(reactiveABI.parseLog(reaction).args.callbackRequested, true, 'Missing callback request');
        assert.equal(callbackReceipt.status, 1, 'Callback transaction failed');
        assert.equal(callback.args.evacuatedWei, VAULT_FUNDS, 'Unexpected evacuation amount');
        assert.equal(await vault.frozen(), true, 'Callback did not leave the test vault frozen');
        const blockSeconds = callbackBlock.timestamp - originBlock.timestamp;
        assert.ok(blockSeconds >= 0, 'Callback timestamp precedes origin timestamp');
        previousCallbackTimestamp = callbackBlock.timestamp;
        Object.assign(row, {
          outcome: 'confirmed', incidentId, lasnaTx: reaction.transactionHash, callbackTx: callback.transactionHash,
          originBlock: origin.blockNumber, callbackBlock: callback.blockNumber,
          originTimestamp: originBlock.timestamp, callbackTimestamp: callbackBlock.timestamp,
          blockSeconds, blockDelta: callback.blockNumber - origin.blockNumber,
          observedMs: Math.round(observedCallback - observedOrigin), evacuatedWei: callback.args.evacuatedWei.toString(),
        });
        save();
        console.log(`PASS ${i}/${count} chain=${row.blockSeconds}s blocks=${row.blockDelta} rpcObserved=${row.observedMs}ms ${row.callbackTx}`);
      } catch (error) {
        row.outcome = 'not-confirmed-by-runner';
        save();
        throw error;
      }
    }
    proof.finishedAt = new Date().toISOString();
    save();
  } finally {
    provider.destroy();
    lasnaAgent.destroy();
  }
}

run().catch((error) => {
  const details = [error.code, error.shortMessage ?? error.message, error.cause?.code].filter(Boolean).join(' ');
  console.error(`Benchmark stopped: ${details.replace(/https?:\/\/[^\s,)]+/g, '[RPC URL]')}`);
  process.exitCode = 1;
});

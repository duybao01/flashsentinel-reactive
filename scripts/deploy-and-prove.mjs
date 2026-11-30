import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';
import { compileAll } from './compile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim();
      }
    }
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForShieldIncident(shieldContract, expectedCount, originSentMs, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const count = Number(await shieldContract.getIncidentCount());
      if (count >= expectedCount) {
        const detectedMs = Date.now();
        const rec = await shieldContract.getIncident(expectedCount - 1);
        const latestBlock = await shieldContract.runner.provider.getBlockNumber();
        const logs = await shieldContract.queryFilter(
          shieldContract.filters.ShieldExecuted(rec.incidentId),
          Math.max(0, latestBlock - 2500),
          latestBlock
        );
        const cbTxHash = logs[0]?.transactionHash || null;
        return {
          detectedMs,
          wallClockLatencyMs: detectedMs - originSentMs,
          callbackTxHash: cbTxHash,
          onChainRecord: {
            incidentId: rec.incidentId,
            threatType: Number(rec.threatType),
            threatScore: Number(rec.threatScore),
            originTimestamp: Number(rec.originTimestamp),
            reactiveTimestamp: Number(rec.reactiveTimestamp),
            callbackTimestamp: Number(rec.callbackTimestamp),
            endToEndSeconds: Number(rec.endToEndSeconds),
            evacuatedWei: rec.evacuatedWei.toString(),
          },
        };
      }
    } catch {
      // retry transient RPC error
    }
    await sleep(1200);
  }
  throw new Error(`Timed out waiting for Reactive callback incident #${expectedCount}`);
}

async function queryReactiveTxHash(lasnaRpcUrl, rvmAddress, fromTxNum = 0) {
  try {
    const res = await fetch(lasnaRpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'rnk_getTransactions',
        params: [rvmAddress, `0x${fromTxNum.toString(16)}`, '0x14'],
      }),
    });
    const json = await res.json();
    if (Array.isArray(json.result) && json.result.length > 0) {
      return json.result;
    }
  } catch {
    // non-fatal; Lasna Reactscan also indexes by RVM address
  }
  return [];
}

async function main() {
  loadEnv();
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk || pk.includes('YOUR_')) {
    throw new Error('Set DEPLOYER_PRIVATE_KEY in .env (or run `npm run wallet:new` first).');
  }

  const baseRpc = process.env.BASE_SEPOLIA_RPC || 'https://sepolia.base.org';
  const lasnaRpc = process.env.REACTIVE_LASNA_RPC || 'https://lasna-rpc.rnk.dev/';
  const callbackProxy = process.env.BASE_SEPOLIA_CALLBACK_PROXY || '0x476F44b11F5C942c58f4c8E3d0300E5710743585';
  const lreactFaucet = process.env.BASE_SEPOLIA_LREACT_FAUCET || '0x2afaFD298b23b62760711756088F75B7409f5967';

  const compiled = compileAll();
  const baseProvider = new ethers.JsonRpcProvider(baseRpc);
  const lasnaProvider = new ethers.JsonRpcProvider(lasnaRpc);
  const baseWallet = new ethers.Wallet(pk, baseProvider);
  const lasnaWallet = new ethers.Wallet(pk, lasnaProvider);
  const safeHarbor = process.env.SAFE_HARBOR_ADDRESS || ethers.Wallet.createRandom().address;

  const baseBal = await baseProvider.getBalance(baseWallet.address);
  let lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
  console.log(`Deployer: ${baseWallet.address}`);
  console.log(`SafeHarbor: ${safeHarbor}`);
  console.log(`Base Sepolia Balance: ${ethers.formatEther(baseBal)} ETH`);
  console.log(`Reactive Lasna Balance: ${ethers.formatEther(lasnaBal)} lREACT`);

  if (baseBal < ethers.parseEther('0.015')) {
    throw new Error(
      `Need >= 0.015 Base Sepolia ETH on ${baseWallet.address} (got ${ethers.formatEther(baseBal)}). Drip from Base Sepolia faucet first.`
    );
  }

  // Auto-bridge 0.02 Base Sepolia ETH -> 2 lREACT via official Reactive Faucet if Lasna balance < 1 lREACT
  if (lasnaBal < ethers.parseEther('0.8')) {
    const swapEth = baseBal >= ethers.parseEther('0.04') ? ethers.parseEther('0.02') : ethers.parseEther('0.01');
    console.log(`Bridging ${ethers.formatEther(swapEth)} Base Sepolia ETH -> lREACT via official faucet ${lreactFaucet}...`);
    const ftx = await baseWallet.sendTransaction({ to: lreactFaucet, value: swapEth });
    await ftx.wait();
    console.log(`Faucet tx confirmed: ${ftx.hash}. Waiting for lREACT arrival on Lasna...`);
    for (let i = 0; i < 40; i++) {
      await sleep(3000);
      lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
      if (lasnaBal >= ethers.parseEther('0.5')) break;
    }
    console.log(`New Lasna Balance: ${ethers.formatEther(lasnaBal)} lREACT`);
    if (lasnaBal < ethers.parseEther('0.5')) {
      throw new Error('lREACT not yet arrived on Lasna; wait ~1 min and re-run `npm run deploy:live`.');
    }
  }

  const implV1 = '0x0000000000000000000000000000000000001001';
  const allowlistedV2 = '0x0000000000000000000000000000000000002002';
  const rogueImpl = '0x000000000000000000000000000000000000dead';
  const rogueAdmin = '0x000000000000000000000000000000000000bad0';

  // 1. Deploy Base Sepolia Origin & Destination contracts
  console.log('\n[1/5] Deploying MonitoredDeFiVault on Base Sepolia...');
  const vaultFactory = new ethers.ContractFactory(
    compiled.MonitoredDeFiVault.abi,
    compiled.MonitoredDeFiVault.bytecode,
    baseWallet
  );
  const vault = await vaultFactory.deploy(implV1, baseWallet.address, {
    value: ethers.parseEther('0.002'),
  });
  await vault.waitForDeployment();
  const vaultAddr = await vault.getAddress();
  console.log('MonitoredDeFiVault:', vaultAddr);

  console.log('[2/5] Deploying FlashSentinelRegistry on Base Sepolia...');
  const regFactory = new ethers.ContractFactory(
    compiled.FlashSentinelRegistry.abi,
    compiled.FlashSentinelRegistry.bytecode,
    baseWallet
  );
  const registry = await regFactory.deploy();
  await registry.waitForDeployment();
  const regAddr = await registry.getAddress();
  console.log('FlashSentinelRegistry:', regAddr);

  console.log('[3/5] Deploying FlashSentinelShield (AbstractCallback) on Base Sepolia...');
  const shieldFactory = new ethers.ContractFactory(
    compiled.FlashSentinelShield.abi,
    compiled.FlashSentinelShield.bytecode,
    baseWallet
  );
  const shield = await shieldFactory.deploy(callbackProxy, regAddr, 0, {
    value: ethers.parseEther('0.006'),
  });
  await shield.waitForDeployment();
  const shieldAddr = await shield.getAddress();
  console.log('FlashSentinelShield:', shieldAddr);

  await (await vault.setSentinelShield(shieldAddr)).wait();
  const enrollTx = await registry.enrollVault(vaultAddr, safeHarbor, allowlistedV2, 2500);
  await enrollTx.wait();
  console.log('Vault authorized & enrolled in registry. Enroll tx:', enrollTx.hash);

  // 2. Deploy Reactive Brain on Lasna Testnet (chainId 5318007)
  console.log('\n[4/5] Deploying FlashSentinelReactive (AbstractReactive) on Reactive Lasna...');
  const reactiveFactory = new ethers.ContractFactory(
    compiled.FlashSentinelReactive.abi,
    compiled.FlashSentinelReactive.bytecode,
    lasnaWallet
  );
  const reactive = await reactiveFactory.deploy(
    84532,
    84532,
    regAddr,
    vaultAddr,
    allowlistedV2,
    2500,
    shieldAddr,
    { value: ethers.parseEther('0.5') }
  );
  await reactive.waitForDeployment();
  const reactiveAddr = await reactive.getAddress();
  const reactiveDeployTx = reactive.deploymentTransaction()?.hash;
  console.log('FlashSentinelReactive (Lasna):', reactiveAddr, 'tx:', reactiveDeployTx);
  console.log('Waiting 8s for Reactive subscriptions to activate across Lasna...');
  await sleep(8000);

  // 3. Execute ALL 4 Live End-to-End Scenarios and record verifiable hashes & latency!
  const scenarios = [];

  console.log('\n[5/5] Executing Live End-to-End Scenarios on Base Sepolia <-> Reactive Lasna...');

  // Scenario 0: Benign allowlisted upgrade (must NOT freeze!)
  const benignTx = await vault.upgradeTo(allowlistedV2);
  await benignTx.wait();
  await sleep(6000);
  const stillUnfrozen = !(await vault.frozen());
  scenarios.push({
    id: 'benign-allowlisted-upgrade',
    label: 'Allowlisted Upgrade (Zero False-Positive Filter)',
    originTxHash: benignTx.hash,
    callbackExpected: false,
    vaultRemainedActive: stillUnfrozen,
  });
  console.log(`Scenario 0 (Allowlisted Upgrade): tx=${benignTx.hash} | vaultRemainedActive=${stillUnfrozen}`);

  // Scenario 1: Malicious EIP-1967 Proxy Upgrade -> Autonomous Freeze + SafeHarbor Evacuation
  const t1Start = Date.now();
  const attack1Tx = await vault.upgradeTo(rogueImpl);
  const attack1Receipt = await attack1Tx.wait();
  const t1Included = Date.now();
  console.log(`Scenario 1 Origin tx confirmed (${t1Included - t1Start}ms): ${attack1Tx.hash}. Waiting for Reactive Callback...`);
  const res1 = await waitForShieldIncident(shield, 1, t1Included);
  scenarios.push({
    id: 'malicious-proxy-upgrade',
    label: 'Malicious EIP-1967 Proxy Upgrade -> Auto-Freeze & Evacuate',
    originTxHash: attack1Tx.hash,
    originBlockNumber: attack1Receipt.blockNumber,
    callbackTxHash: res1.callbackTxHash,
    wallClockLatencyMs: res1.wallClockLatencyMs,
    ...res1.onChainRecord,
  });
  console.log(`Scenario 1 CALLBACK CONFIRMED in ${res1.wallClockLatencyMs}ms! cbTx=${res1.callbackTxHash} | evacuated=${ethers.formatEther(res1.onChainRecord.evacuatedWei)} ETH`);

  // Re-arm + top-up vault for Scenario 2
  await (await vault.resetAfterGovernanceReview()).wait();
  await (await vault.deposit({ value: ethers.parseEther('0.0015') })).wait();

  // Scenario 2: Rogue EIP-1967 AdminChanged Takeover -> Auto-Freeze & Evacuate
  const attack2Tx = await vault.changeAdmin(rogueAdmin);
  const attack2Receipt = await attack2Tx.wait();
  const t2Included = Date.now();
  console.log(`Scenario 2 Origin tx confirmed: ${attack2Tx.hash}. Waiting for Reactive Callback...`);
  const res2 = await waitForShieldIncident(shield, 2, t2Included);
  scenarios.push({
    id: 'rogue-admin-takeover',
    label: 'Unauthorized EIP-1967 ProxyAdmin Change -> Auto-Freeze & Evacuate',
    originTxHash: attack2Tx.hash,
    originBlockNumber: attack2Receipt.blockNumber,
    callbackTxHash: res2.callbackTxHash,
    wallClockLatencyMs: res2.wallClockLatencyMs,
    ...res2.onChainRecord,
  });
  console.log(`Scenario 2 CALLBACK CONFIRMED in ${res2.wallClockLatencyMs}ms! cbTx=${res2.callbackTxHash}`);

  // Re-arm + top-up vault for Scenario 3
  await (await vault.resetAfterGovernanceReview()).wait();
  await (await vault.deposit({ value: ethers.parseEther('0.0015') })).wait();

  // Scenario 3: Rapid 45% TVL Drain -> Auto-Freeze & Evacuate
  const attack3Tx = await vault.triggerRapidDrain(4500);
  const attack3Receipt = await attack3Tx.wait();
  const t3Included = Date.now();
  console.log(`Scenario 3 Origin tx confirmed: ${attack3Tx.hash}. Waiting for Reactive Callback...`);
  const res3 = await waitForShieldIncident(shield, 3, t3Included);
  scenarios.push({
    id: 'rapid-liquidity-drain',
    label: 'Rapid 45% TVL Liquidity Drain -> Auto-Freeze & Evacuate',
    originTxHash: attack3Tx.hash,
    originBlockNumber: attack3Receipt.blockNumber,
    callbackTxHash: res3.callbackTxHash,
    wallClockLatencyMs: res3.wallClockLatencyMs,
    ...res3.onChainRecord,
  });
  console.log(`Scenario 3 CALLBACK CONFIRMED in ${res3.wallClockLatencyMs}ms! cbTx=${res3.callbackTxHash}`);

  const reactiveTxs = await queryReactiveTxHash(lasnaRpc, baseWallet.address);
  const proof = {
    deployedAt: new Date().toISOString(),
    network: {
      originChain: 'Base Sepolia',
      originChainId: 84532,
      originRpc: baseRpc,
      reactiveChain: 'Reactive Lasna Testnet',
      reactiveChainId: 5318007,
      reactiveRpc: lasnaRpc,
      callbackProxy,
    },
    deployer: baseWallet.address,
    safeHarbor,
    contracts: {
      MonitoredDeFiVault: vaultAddr,
      FlashSentinelRegistry: regAddr,
      FlashSentinelShield: shieldAddr,
      FlashSentinelReactive: reactiveAddr,
    },
    reactiveDeployTxHash: reactiveDeployTx,
    reactiveTransactions: reactiveTxs.slice(0, 12),
    scenarios,
  };

  const outPath = path.join(ROOT, 'deployments', 'live-proof.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(proof, null, 2), 'utf8');
  console.log(`\nALL LIVE PROOFS SAVED TO ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

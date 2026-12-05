import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';
import { compileAll } from './compile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OMNI_SYSTEM = '0x8888888888888888888888888888888888888888';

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

async function waitForReactiveLog(reactiveContract, eventName, minCountFn, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const count = Number(await minCountFn());
      if (count > 0) {
        const latest = await reactiveContract.runner.provider.getBlockNumber();
        const logs = await reactiveContract.queryFilter(
          reactiveContract.filters[eventName](),
          Math.max(0, latest - 1200),
          latest
        );
        if (logs.length > 0) {
          const last = logs[logs.length - 1];
          return {
            reactiveTxHash: last.transactionHash,
            reactiveBlockNumber: last.blockNumber,
            incidentId: last.args.incidentId,
            detectedAtMs: Date.now(),
          };
        }
      }
    } catch (error) {
      lastError = error;
    }
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for Lasna ${eventName} log`, { cause: lastError });
}

async function waitForShieldIncident(shieldContract, expectedCount, originIncludedMs, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const count = Number(await shieldContract.getIncidentCount());
      if (count >= expectedCount) {
        const detectedMs = Date.now();
        const rec = await shieldContract.getIncident(expectedCount - 1);
        const latestBlock = await shieldContract.runner.provider.getBlockNumber();
        const logs = await shieldContract.queryFilter(
          shieldContract.filters.ShieldExecuted(rec.incidentId),
          Math.max(0, latestBlock - 180),
          latestBlock
        );
        const callbackLog = logs[0];
        if (!callbackLog) {
          await sleep(1000);
          continue;
        }
        return {
          detectedMs,
          wallClockLatencyMs: detectedMs - originIncludedMs,
          callbackTxHash: callbackLog.transactionHash,
          callbackBlockNumber: callbackLog.blockNumber,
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
    } catch (error) {
      lastError = error;
    }
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for Reactive callback incident #${expectedCount}`, { cause: lastError });
}

async function main() {
  loadEnv();
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!/^(?:0x)?[0-9a-f]{64}$/i.test(pk ?? '')) {
    throw new Error('Set a valid DEPLOYER_PRIVATE_KEY (run `npm run wallet:new` first).');
  }
  const safeHarbor = process.env.SAFE_HARBOR_ADDRESS;
  if (!safeHarbor || !ethers.isAddress(safeHarbor) || ethers.getAddress(safeHarbor) === ethers.ZeroAddress) {
    throw new Error('Set SAFE_HARBOR_ADDRESS to a nonzero address under your control.');
  }

  const baseRpc = process.env.BASE_SEPOLIA_RPC || 'https://sepolia.base.org';
  const ethSepoliaRpc = process.env.ETH_SEPOLIA_RPC || 'https://ethereum-sepolia-rpc.publicnode.com';
  const lasnaRpc = process.env.REACTIVE_LASNA_RPC || 'https://lasna-rpc.rnk.dev/';
  const callbackProxy = process.env.BASE_SEPOLIA_CALLBACK_PROXY || '0x476F44b11F5C942c58f4c8E3d0300E5710743585';
  const baseLreactFaucet = process.env.BASE_SEPOLIA_LREACT_FAUCET || '0x2afaFD298b23b62760711756088F75B7409f5967';
  const ethLreactFaucet = '0x9b9BB25f1A81078C544C829c5EB7822d747Cf434';

  const compiled = compileAll();
  const baseProvider = new ethers.JsonRpcProvider(baseRpc);
  const ethProvider = new ethers.JsonRpcProvider(ethSepoliaRpc);
  const lasnaProvider = new ethers.JsonRpcProvider(lasnaRpc);
  const baseWallet = new ethers.Wallet(pk, baseProvider);
  const ethWallet = new ethers.Wallet(pk, ethProvider);
  const lasnaWallet = new ethers.Wallet(pk, lasnaProvider);

  let baseBal = await baseProvider.getBalance(baseWallet.address);
  const ethBal = await ethProvider.getBalance(ethWallet.address).catch(() => {
    throw new Error('Ethereum Sepolia deployer balance RPC failed');
  });
  let lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
  console.log(`Deployer: ${baseWallet.address}`);
  console.log(`SafeHarbor: ${safeHarbor}`);
  console.log(`Base Sepolia Balance: ${ethers.formatEther(baseBal)} ETH`);
  console.log(`Ethereum Sepolia Balance: ${ethers.formatEther(ethBal)} ETH`);
  console.log(`Reactive Lasna Balance: ${ethers.formatEther(lasnaBal)} lREACT`);

  // Auto-bridge ETH -> lREACT (1:100) if Lasna balance < 1.0 lREACT
  const faucetIface = new ethers.Interface(['function request(address receiver) external payable']);
  if (lasnaBal < ethers.parseEther('1.0')) {
    let ftx = null;
    if (baseBal >= ethers.parseEther('0.015')) {
      const swapEth = ethers.parseEther('0.015');
      ftx = await baseWallet.sendTransaction({
        to: baseLreactFaucet,
        value: swapEth,
        data: faucetIface.encodeFunctionData('request', [baseWallet.address]),
      });
      await ftx.wait();
    } else if (ethBal >= ethers.parseEther('0.015')) {
      const swapEth = ethers.parseEther('0.015');
      ftx = await ethWallet.sendTransaction({
        to: ethLreactFaucet,
        value: swapEth,
        data: faucetIface.encodeFunctionData('request', [baseWallet.address]),
      });
      await ftx.wait();
    } else {
      throw new Error('Need >= 1.0 lREACT on Lasna or >= 0.015 ETH on Base/Ethereum Sepolia.');
    }
    console.log(`Faucet tx confirmed: ${ftx.hash}. Waiting for lREACT arrival...`);
    for (let i = 0; i < 45; i++) {
      await sleep(3000);
      lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
      if (lasnaBal >= ethers.parseEther('1.0')) break;
    }
    baseBal = await baseProvider.getBalance(baseWallet.address);
  }

  const implV1 = '0x0000000000000000000000000000000000001001';
  const allowlistedV2 = '0x0000000000000000000000000000000000002002';
  const rogueImpl = '0x000000000000000000000000000000000000dead';
  const rogueAdmin = '0x000000000000000000000000000000000000bad0';

  const isMicroBase = baseBal < ethers.parseEther('0.002');
  const vaultInitEth = isMicroBase ? ethers.parseEther('0.000005') : ethers.parseEther('0.0005');
  const vaultTopUpEth = isMicroBase ? ethers.parseEther('0.000003') : ethers.parseEther('0.0003');
  const shieldGasEth = isMicroBase ? ethers.parseEther('0.000012') : ethers.parseEther('0.0015');

  // Step 1: Deploy or reuse Base Sepolia Origin Vault + Registry
  let vault, vaultAddr, registry, regAddr;
  if (process.env.EXISTING_VAULT && process.env.EXISTING_REGISTRY) {
    vaultAddr = process.env.EXISTING_VAULT;
    regAddr = process.env.EXISTING_REGISTRY;
    vault = new ethers.Contract(vaultAddr, compiled.MonitoredDeFiVault.abi, baseWallet);
    registry = new ethers.Contract(regAddr, compiled.FlashSentinelRegistry.abi, baseWallet);
    console.log('\n[1/5] Reusing Base Sepolia Origin Vault & Registry:', vaultAddr, regAddr);
    if (await vault.frozen()) {
      await (await vault.resetAfterGovernanceReview()).wait();
    }
    if ((await baseProvider.getBalance(vaultAddr)) === 0n) {
      await (await vault.deposit({ value: vaultTopUpEth })).wait();
    }
  } else {
    console.log('\n[1/5] Deploying MonitoredDeFiVault & FlashSentinelRegistry on Base Sepolia...');
    const vaultFactory = new ethers.ContractFactory(compiled.MonitoredDeFiVault.abi, compiled.MonitoredDeFiVault.bytecode, baseWallet);
    vault = await vaultFactory.deploy(implV1, baseWallet.address, { value: vaultInitEth });
    await vault.waitForDeployment();
    vaultAddr = await vault.getAddress();

    const regFactory = new ethers.ContractFactory(compiled.FlashSentinelRegistry.abi, compiled.FlashSentinelRegistry.bytecode, baseWallet);
    registry = await regFactory.deploy();
    await registry.waitForDeployment();
    regAddr = await registry.getAddress();

    await (await registry.enrollVault(vaultAddr, safeHarbor, allowlistedV2, 2500)).wait();
    console.log('MonitoredDeFiVault:', vaultAddr, '| FlashSentinelRegistry:', regAddr);
  }

  // Step 2 (Reactive Omni official deployment order): Deploy FlashSentinelReactive FIRST on Lasna Omni!
  console.log('\n[2/5] Deploying 2026 Reactive Omni FlashSentinelReactive (0x8888...8888) on Lasna...');
  const lasnaFeeData = await lasnaProvider.getFeeData();
  const lasnaGasPrice = lasnaFeeData.gasPrice && lasnaFeeData.gasPrice > 0n
    ? (lasnaFeeData.gasPrice * 12n) / 10n
    : ethers.parseUnits('120', 'gwei');
  const lasnaTxOpts = { type: 0, gasPrice: lasnaGasPrice };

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
    ethers.ZeroAddress,
    { ...lasnaTxOpts, value: ethers.parseEther('0.5'), gasLimit: 4_000_000n }
  );
  await reactive.waitForDeployment();
  const reactiveAddr = await reactive.getAddress();
  const reactiveDeployTx = reactive.deploymentTransaction()?.hash;
  console.log('FlashSentinelReactive (Lasna Omni):', reactiveAddr, 'tx:', reactiveDeployTx);

  // Also pre-fund reserves on SYSTEM (0x8888...8888) via depositTo(reactiveAddr) so debt is never hit
  const sysContract = new ethers.Contract(
    OMNI_SYSTEM,
    ['function depositTo(address) external payable', 'function reserves(address) external view returns (uint256)'],
    lasnaWallet
  );
  try {
    const depTx = await sysContract.depositTo(reactiveAddr, { ...lasnaTxOpts, value: ethers.parseEther('0.4'), gasLimit: 200_000n });
    await depTx.wait();
    console.log('Pre-funded 0.4 lREACT reserves on SYSTEM (0x8888...8888).');
  } catch (e) {
    console.log('Note: SYSTEM.depositTo skipped/not needed:', e.shortMessage || e.message);
  }

  // Step 3: Deploy 2026 Reactive Omni FlashSentinelShield on Base Sepolia with immutable `_CALLBACK_SENDER = reactiveAddr`!
  console.log('\n[3/5] Deploying 2026 Omni FlashSentinelShield on Base Sepolia...');
  const shieldFactory = new ethers.ContractFactory(
    compiled.FlashSentinelShield.abi,
    compiled.FlashSentinelShield.bytecode,
    baseWallet
  );
  const shield = await shieldFactory.deploy(callbackProxy, reactiveAddr, regAddr, 0, {
    value: shieldGasEth,
  });
  await shield.waitForDeployment();
  const shieldAddr = await shield.getAddress();
  console.log('FlashSentinelShield (Base Sepolia):', shieldAddr);

  // Wire shield on BOTH chains
  await (await vault.setSentinelShield(shieldAddr)).wait();
  await (await reactive.setShieldAddress(shieldAddr, { ...lasnaTxOpts, gasLimit: 200_000n })).wait();
  console.log('[4/5] Wired shield on Base Sepolia Vault + Lasna Reactive! Waiting 6s for Omni indexers...');
  await sleep(6000);

  // Step 5: Execute Live End-to-End Scenarios and measure REAL 3-hop TX hashes + ms latency!
  const scenarios = [];
  console.log('\n[5/5] Executing Live 3-Hop Scenarios on Base Sepolia <-> Reactive Lasna Omni...');

  // Scenario 0: Verify Lasna processed and ignored the allowlisted upgrade.
  const benignTx = await vault.upgradeTo(allowlistedV2);
  await benignTx.wait();
  const benignReactive = await waitForReactiveLog(
    reactive,
    'BenignUpgradeIgnored',
    () => reactive.benignIgnored(),
    30_000
  );
  await sleep(3000);
  const stillUnfrozen = !(await vault.frozen());
  if (!stillUnfrozen) throw new Error('Allowlisted upgrade unexpectedly froze the vault');
  scenarios.push({
    id: 'benign-allowlisted-upgrade',
    label: 'Allowlisted Upgrade',
    originTxHash: benignTx.hash,
    reactiveTxHash: benignReactive.reactiveTxHash,
    callbackExpected: false,
    vaultRemainedActive: stillUnfrozen,
  });
  console.log(`Scenario 0 (Allowlisted): origin=${benignTx.hash} | reactive=${benignReactive.reactiveTxHash} | vaultActive=${stillUnfrozen}`);

  // Scenario 1: Malicious EIP-1967 Proxy Upgrade -> Lasna Threat Score 100 -> Base Sepolia Callback Freeze & Evacuate!
  const attack1Tx = await vault.upgradeTo(rogueImpl);
  const attack1Rec = await attack1Tx.wait();
  const t1Included = Date.now();
  console.log(`Scenario 1 Origin tx confirmed: ${attack1Tx.hash}. Waiting for Lasna react() & Base Callback...`);
  const [r1Log, cb1] = await Promise.all([
    waitForReactiveLog(reactive, 'ThreatClassified', () => reactive.callbacksRequested(), 60_000),
    waitForShieldIncident(shield, 1, t1Included, 90_000),
  ]);
  if (r1Log.incidentId !== cb1.onChainRecord.incidentId) throw new Error('Scenario 1 incident ID mismatch');
  scenarios.push({
    id: 'malicious-proxy-upgrade',
    label: 'Malicious EIP-1967 Proxy Upgrade -> Auto-Freeze & Evacuate',
    originTxHash: attack1Tx.hash,
    originBlockNumber: attack1Rec.blockNumber,
    reactiveTxHash: r1Log.reactiveTxHash,
    callbackTxHash: cb1.callbackTxHash,
    callbackBlockNumber: cb1.callbackBlockNumber,
    baseSepoliaBlockDelta: cb1.callbackBlockNumber - attack1Rec.blockNumber,
    wallClockLatencyMs: cb1.wallClockLatencyMs,
    ...cb1.onChainRecord,
  });
  console.log(`Scenario 1 COMPLETE in ${cb1.wallClockLatencyMs}ms! reactive=${r1Log.reactiveTxHash} | cb=${cb1.callbackTxHash}`);

  // Re-arm + top up for Scenario 2
  await (await vault.resetAfterGovernanceReview()).wait();
  await (await vault.deposit({ value: vaultTopUpEth })).wait();

  // Scenario 2: Unauthorized EIP-1967 AdminChanged Takeover -> Lasna Threat Score 95 -> Base Callback Freeze & Evacuate!
  const attack2Tx = await vault.changeAdmin(rogueAdmin);
  const attack2Rec = await attack2Tx.wait();
  const t2Included = Date.now();
  console.log(`Scenario 2 Origin tx confirmed: ${attack2Tx.hash}. Waiting for Lasna react() & Base Callback...`);
  const [r2Log, cb2] = await Promise.all([
    waitForReactiveLog(reactive, 'ThreatClassified', async () => Number(await reactive.callbacksRequested()) >= 2 ? 1 : 0, 60_000),
    waitForShieldIncident(shield, 2, t2Included, 90_000),
  ]);
  if (r2Log.incidentId !== cb2.onChainRecord.incidentId) throw new Error('Scenario 2 incident ID mismatch');
  scenarios.push({
    id: 'rogue-admin-takeover',
    label: 'Unauthorized EIP-1967 ProxyAdmin Change -> Auto-Freeze & Evacuate',
    originTxHash: attack2Tx.hash,
    originBlockNumber: attack2Rec.blockNumber,
    reactiveTxHash: r2Log.reactiveTxHash,
    callbackTxHash: cb2.callbackTxHash,
    callbackBlockNumber: cb2.callbackBlockNumber,
    baseSepoliaBlockDelta: cb2.callbackBlockNumber - attack2Rec.blockNumber,
    wallClockLatencyMs: cb2.wallClockLatencyMs,
    ...cb2.onChainRecord,
  });
  console.log(`Scenario 2 COMPLETE in ${cb2.wallClockLatencyMs}ms! reactive=${r2Log.reactiveTxHash} | cb=${cb2.callbackTxHash}`);

  // Re-arm + top up for Scenario 3
  await (await vault.resetAfterGovernanceReview()).wait();
  await (await vault.deposit({ value: vaultTopUpEth })).wait();

  // Scenario 3: Rapid 45% TVL Liquidity Drain -> Lasna Threat Score 88 -> Base Callback Freeze & Evacuate!
  const attack3Tx = await vault.triggerRapidDrain(4500);
  const attack3Rec = await attack3Tx.wait();
  const t3Included = Date.now();
  console.log(`Scenario 3 Origin tx confirmed: ${attack3Tx.hash}. Waiting for Lasna react() & Base Callback...`);
  const [r3Log, cb3] = await Promise.all([
    waitForReactiveLog(reactive, 'ThreatClassified', async () => Number(await reactive.callbacksRequested()) >= 3 ? 1 : 0, 60_000),
    waitForShieldIncident(shield, 3, t3Included, 90_000),
  ]);
  if (r3Log.incidentId !== cb3.onChainRecord.incidentId) throw new Error('Scenario 3 incident ID mismatch');
  scenarios.push({
    id: 'rapid-liquidity-drain',
    label: 'Rapid 45% TVL Liquidity Drain -> Auto-Freeze & Evacuate',
    originTxHash: attack3Tx.hash,
    originBlockNumber: attack3Rec.blockNumber,
    reactiveTxHash: r3Log.reactiveTxHash,
    callbackTxHash: cb3.callbackTxHash,
    callbackBlockNumber: cb3.callbackBlockNumber,
    baseSepoliaBlockDelta: cb3.callbackBlockNumber - attack3Rec.blockNumber,
    wallClockLatencyMs: cb3.wallClockLatencyMs,
    ...cb3.onChainRecord,
  });
  console.log(`Scenario 3 COMPLETE in ${cb3.wallClockLatencyMs}ms! reactive=${r3Log.reactiveTxHash} | cb=${cb3.callbackTxHash}`);

  const proof = {
    deployedAt: new Date().toISOString(),
    network: {
      originChain: 'Base Sepolia',
      originChainId: 84532,
      originRpc: baseRpc,
      reactiveChain: 'Reactive Lasna Omni',
      reactiveChainId: 5318007,
      reactiveRpc: lasnaRpc,
      systemContract: OMNI_SYSTEM,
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
    scenarios,
  };

  const outPath = path.join(ROOT, 'deployments', 'live-proof.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(proof, null, 2), 'utf8');
  console.log(`\nALL 3-HOP LIVE PROOFS SAVED TO ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

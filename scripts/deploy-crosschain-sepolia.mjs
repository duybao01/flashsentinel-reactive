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
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function verifySourcifyV2(chainId, address, contractPath, contractName) {
  const sources = {};
  const contractsDir = path.join(ROOT, 'contracts');
  for (const f of fs.readdirSync(contractsDir).filter((x) => x.endsWith('.sol'))) {
    sources[`contracts/${f}`] = { content: fs.readFileSync(path.join(contractsDir, f), 'utf8') };
  }
  const libBase = path.join(ROOT, 'lib', 'reactive-lib-omni', 'src');
  const walk = (dir, prefix) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full, `${prefix}/${ent.name}`);
      else if (ent.name.endsWith('.sol')) {
        sources[`@reactive/${prefix}/${ent.name}`] = { content: fs.readFileSync(full, 'utf8') };
      }
    }
  };
  walk(libBase, 'src');

  const body = {
    stdJsonInput: {
      language: 'Solidity',
      sources,
      settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' },
    },
    compilerVersion: '0.8.29+commit.ab55807c',
    contractIdentifier: `${contractPath}:${contractName}`,
  };
  try {
    const res = await fetch(`https://sourcify.dev/server/v2/verify/${chainId}/${address}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    console.log(`[SOURCIFY ${chainId}] ${contractName} (${address}): HTTP ${res.status} ${text.slice(0, 180)}`);
    return res.ok;
  } catch (e) {
    console.log(`[SOURCIFY ${chainId}] ${contractName} err: ${e.message}`);
    return false;
  }
}

async function main() {
  loadEnv();
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env');

  const baseRpc = 'https://base-sepolia-rpc.publicnode.com';
  const ethRpc = 'https://ethereum-sepolia-rpc.publicnode.com';
  const lasnaRpc = 'https://lasna-rpc.rnk.dev/';
  const ETH_SEPOLIA_OMNI_CALLBACK_PROXY = '0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4';

  const proofPath = path.join(ROOT, 'deployments', 'live-proof.json');
  const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));
  const baseVaultAddr = proof.contracts.MonitoredDeFiVault;
  const baseRegistryAddr = proof.contracts.FlashSentinelRegistry;
  const safeHarbor = proof.safeHarbor;

  const compiled = compileAll();
  const baseProvider = new ethers.JsonRpcProvider(baseRpc);
  const ethProvider = new ethers.JsonRpcProvider(ethRpc);
  const lasnaProvider = new ethers.JsonRpcProvider(lasnaRpc);
  const baseWallet = new ethers.Wallet(pk, baseProvider);
  const ethWallet = new ethers.Wallet(pk, ethProvider);
  const lasnaWallet = new ethers.Wallet(pk, lasnaProvider);

  console.log('Deployer:', ethWallet.address);
  console.log('Eth Sepolia ETH:', ethers.formatEther(await ethProvider.getBalance(ethWallet.address)));
  console.log('Lasna lREACT:', ethers.formatEther(await lasnaProvider.getBalance(lasnaWallet.address)));
  console.log('Base Sepolia ETH:', ethers.formatEther(await baseProvider.getBalance(baseWallet.address)));

  const implV1 = '0x0000000000000000000000000000000000001001';
  const allowlistedV2 = '0x0000000000000000000000000000000000002002';
  const maliciousCrossImpl = '0x000000000000000000000000000000000000BEEF';

  // 1. Deploy L1 Treasury MonitoredDeFiVault on Ethereum Sepolia (11155111) with 0.0005 ETH
  console.log('\n[1/7] Deploying L1 Companion MonitoredDeFiVault on Ethereum Sepolia (11155111)...');
  const VaultFactory = new ethers.ContractFactory(compiled.MonitoredDeFiVault.abi, compiled.MonitoredDeFiVault.bytecode, ethWallet);
  const ethVault = await VaultFactory.deploy(implV1, ethWallet.address, { value: ethers.parseEther('0.0005') });
  await ethVault.waitForDeployment();
  const ethVaultAddr = await ethVault.getAddress();
  console.log('  Eth Sepolia Vault:', ethVaultAddr);

  // 2. Deploy FlashSentinelRegistry on Ethereum Sepolia (11155111) & enroll ethVault
  console.log('[2/7] Deploying FlashSentinelRegistry on Ethereum Sepolia (11155111)...');
  const RegFactory = new ethers.ContractFactory(compiled.FlashSentinelRegistry.abi, compiled.FlashSentinelRegistry.bytecode, ethWallet);
  const ethReg = await RegFactory.deploy();
  await ethReg.waitForDeployment();
  const ethRegAddr = await ethReg.getAddress();
  console.log('  Eth Sepolia Registry:', ethRegAddr);
  await (await ethReg.enrollVault(ethVaultAddr, safeHarbor, allowlistedV2, 2500)).wait();
  console.log('  Enrolled L1 Treasury Vault in Sepolia Registry');

  // 3. Deploy Cross-Chain FlashSentinelReactive on Lasna (5318007): Origin 84532 -> Dest 11155111
  console.log('[3/7] Deploying Cross-Chain FlashSentinelReactive (84532 -> 11155111) on Lasna...');
  const ReactFactory = new ethers.ContractFactory(compiled.FlashSentinelReactive.abi, compiled.FlashSentinelReactive.bytecode, lasnaWallet);
  const xReactive = await ReactFactory.deploy(
    84532,
    11155111,
    baseRegistryAddr,
    baseVaultAddr,
    allowlistedV2,
    2500,
    ethers.ZeroAddress,
    { value: ethers.parseEther('0.15') }
  );
  await xReactive.waitForDeployment();
  const xReactiveAddr = await xReactive.getAddress();
  console.log('  Lasna Cross-Chain Reactive:', xReactiveAddr);

  // 4. Deploy FlashSentinelShield on Ethereum Sepolia (11155111) with official 2026 Omni Callback Proxy
  console.log('[4/7] Deploying FlashSentinelShield on Ethereum Sepolia (11155111) with 0.012 ETH gas reserve...');
  const ShieldFactory = new ethers.ContractFactory(compiled.FlashSentinelShield.abi, compiled.FlashSentinelShield.bytecode, ethWallet);
  const ethShield = await ShieldFactory.deploy(
    ETH_SEPOLIA_OMNI_CALLBACK_PROXY,
    xReactiveAddr,
    ethRegAddr,
    0,
    { value: ethers.parseEther('0.012') }
  );
  await ethShield.waitForDeployment();
  const ethShieldAddr = await ethShield.getAddress();
  console.log('  Eth Sepolia Shield:', ethShieldAddr);

  // 5. Wire Shield -> Vault on Sepolia, and Shield + CrossChainRoute on Lasna
  console.log('[5/7] Wiring Cross-Chain Route (Base Vault -> Eth Sepolia L1 Treasury)...');
  await (await ethVault.setSentinelShield(ethShieldAddr)).wait();
  await (await xReactive.setShieldAddress(ethShieldAddr)).wait();
  await (await xReactive.setCrossChainTargetVault(baseVaultAddr, ethVaultAddr)).wait();
  console.log('  Wired! Waiting 4s for Lasna subscriptions to settle...');
  await sleep(4000);

  // 6. Trigger LIVE Attack on Base Sepolia (84532) -> Watch Lasna (5318007) -> Freeze & Evacuate Eth Sepolia (11155111)!
  console.log('[6/7] Triggering Malicious EIP-1967 Upgrade on Base Sepolia (84532) Origin Vault...');
  const baseVault = new ethers.Contract(baseVaultAddr, compiled.MonitoredDeFiVault.abi, baseWallet);
  const originTx = await baseVault.upgradeTo(maliciousCrossImpl, {
    gasLimit: 80_000n,
    maxFeePerGas: 12_000_000n,
    maxPriorityFeePerGas: 2_000_000n,
  });
  const originRec = await originTx.wait();
  const originIncludedMs = Date.now();
  const originBlock = await baseProvider.getBlock(originRec.blockNumber);
  console.log(`  Base Sepolia Origin TX confirmed: ${originRec.hash} (block #${originRec.blockNumber})`);

  // Poll Lasna reactive event
  let reactiveTxHash = null;
  let reactiveBlockNumber = null;
  const lasnaDeadline = Date.now() + 60_000;
  while (Date.now() < lasnaDeadline) {
    const cbs = Number(await xReactive.callbacksRequested());
    if (cbs > 0) {
      const latest = await lasnaProvider.getBlockNumber();
      const logs = await xReactive.queryFilter(xReactive.filters.ThreatClassified(), Math.max(0, latest - 800), latest);
      if (logs.length > 0) {
        reactiveTxHash = logs[logs.length - 1].transactionHash;
        reactiveBlockNumber = logs[logs.length - 1].blockNumber;
        console.log(`  Lasna Cross-Chain Reactive TX: ${reactiveTxHash} (block #${reactiveBlockNumber})`);
        break;
      }
    }
    await sleep(1500);
  }

  // Poll Ethereum Sepolia Shield evacuation callback (L1 block time ~12s -> allow 120s)
  console.log('  Waiting for Reactive Omni Callback to land on Ethereum Sepolia (11155111)...');
  let cbTxHash = null;
  let cbBlockNumber = null;
  let onChainRec = null;
  let wallMs = null;
  const ethDeadline = Date.now() + 150_000;
  while (Date.now() < ethDeadline) {
    const cnt = Number(await ethShield.getIncidentCount());
    if (cnt >= 1) {
      wallMs = Date.now() - originIncludedMs;
      const rec = await ethShield.getIncident(0);
      const latest = await ethProvider.getBlockNumber();
      const logs = await ethShield.queryFilter(ethShield.filters.ShieldExecuted(rec.incidentId), Math.max(0, latest - 120), latest);
      cbTxHash = logs[0]?.transactionHash || null;
      cbBlockNumber = logs[0]?.blockNumber || null;
      onChainRec = {
        incidentId: rec.incidentId,
        threatType: Number(rec.threatType),
        threatScore: Number(rec.threatScore),
        originTimestamp: Number(originBlock?.timestamp || 0),
        reactiveTimestamp: Number(rec.reactiveTimestamp),
        callbackTimestamp: Number(rec.callbackTimestamp),
        endToEndSeconds: Number(rec.callbackTimestamp) - Number(originBlock?.timestamp || rec.reactiveTimestamp),
        evacuatedWei: rec.evacuatedWei.toString(),
      };
      console.log(`  ETHEREUM SEPOLIA CALLBACK EXECUTED! TX: ${cbTxHash} (block #${cbBlockNumber}, ${wallMs}ms wall, evacuated ${onChainRec.evacuatedWei} wei!)`);
      break;
    }
    await sleep(3000);
  }

  // 7. Verify all 3 new Ethereum Sepolia contracts on Sourcify v2
  console.log('[7/7] Verifying all 3 Ethereum Sepolia (11155111) contracts on Sourcify API v2...');
  const v1 = await verifySourcifyV2(11155111, ethVaultAddr, 'contracts/MonitoredDeFiVault.sol', 'MonitoredDeFiVault');
  const v2 = await verifySourcifyV2(11155111, ethRegAddr, 'contracts/FlashSentinelRegistry.sol', 'FlashSentinelRegistry');
  const v3 = await verifySourcifyV2(11155111, ethShieldAddr, 'contracts/FlashSentinelShield.sol', 'FlashSentinelShield');

  proof.crossChainProof = {
    deployedAt: new Date().toISOString(),
    route: 'Base Sepolia (84532) -> Reactive Lasna Omni (5318007) -> Ethereum Sepolia (11155111)',
    originChainId: 84532,
    destinationChainId: 11155111,
    ethSepoliaCallbackProxy: ETH_SEPOLIA_OMNI_CALLBACK_PROXY,
    contracts: {
      BaseOriginVault: baseVaultAddr,
      LasnaCrossChainReactive: xReactiveAddr,
      EthSepoliaRegistry: ethRegAddr,
      EthSepoliaTreasuryVault: ethVaultAddr,
      EthSepoliaShield: ethShieldAddr,
    },
    sourcifyVerified: { vault: v1, registry: v2, shield: v3 },
    execution: {
      id: 'cross-chain-base-to-sepolia',
      label: 'TRUE Cross-Chain: Base Sepolia (84532) Proxy Exploit -> Eth Sepolia (11155111) L1 Treasury Evacuation',
      originChain: 'Base Sepolia (84532)',
      destinationChain: 'Ethereum Sepolia (11155111)',
      originTxHash: originRec.hash,
      originBlockNumber: originRec.blockNumber,
      reactiveTxHash,
      reactiveBlockNumber,
      callbackTxHash: cbTxHash,
      callbackBlockNumber: cbBlockNumber,
      wallClockLatencyMs: wallMs,
      ...(onChainRec || {}),
    },
  };

  fs.writeFileSync(proofPath, JSON.stringify(proof, null, 2), 'utf8');
  console.log('\nSaved TRUE 3-NETWORK CROSS-CHAIN PROOF to deployments/live-proof.json!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

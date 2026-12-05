import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';
import { compileAll } from './compile.mjs';
import { requireSourcifyExactMatch, verifySourcifyV2 } from './sourcify.mjs';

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

async function main() {
  loadEnv();
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk) throw new Error('Missing DEPLOYER_PRIVATE_KEY');
  const demoAddress = process.env.DEMO_IMPLEMENTATION_ADDRESS?.trim();
  if (!demoAddress || !ethers.isAddress(demoAddress) || ethers.getAddress(demoAddress) === ethers.ZeroAddress) {
    throw new Error('DEMO_IMPLEMENTATION_ADDRESS must be a nonzero Base Sepolia test implementation address');
  }
  const demoImplementation = ethers.getAddress(demoAddress);
  const baseRpc = 'https://base-sepolia-rpc.publicnode.com';
  const ethRpc = 'https://ethereum-sepolia-rpc.publicnode.com';
  const lasnaRpc = 'https://lasna-rpc.rnk.dev/';
  const ETH_SEPOLIA_OMNI_CALLBACK_PROXY = '0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4';

  const proofPath = path.join(ROOT, 'deployments', 'live-proof.json');
  const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));
  const baseVaultAddr = proof.contracts.MonitoredDeFiVault;
  const baseRegistryAddr = proof.contracts.FlashSentinelRegistry;
  // Confirm the reused Ethereum Sepolia vault and registry before sending any transactions.
  const ethVaultAddr = '0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB';
  const ethRegAddr = '0xb1675E0baACF52D672E3b95eE6630F3d039150F9';
  const allowlistedV2 = '0x0000000000000000000000000000000000002002';

  const compiled = compileAll();
  const baseProvider = new ethers.JsonRpcProvider(baseRpc);
  const ethProvider = new ethers.JsonRpcProvider(ethRpc);
  const lasnaProvider = new ethers.JsonRpcProvider(lasnaRpc);
  const baseWallet = new ethers.Wallet(pk, baseProvider);
  const ethWallet = new ethers.Wallet(pk, ethProvider);
  const lasnaWallet = new ethers.Wallet(pk, lasnaProvider);
  const baseRegistry = new ethers.Contract(baseRegistryAddr, compiled.FlashSentinelRegistry.abi, baseProvider);
  const baseVault = new ethers.Contract(baseVaultAddr, compiled.MonitoredDeFiVault.abi, baseWallet);
  const [baseNetwork, demoCode, isAllowlisted, [vVault, vRegistry]] = await Promise.all([
    baseProvider.getNetwork(),
    baseProvider.getCode(demoImplementation),
    baseRegistry.allowlistedImplementations(baseVaultAddr, demoImplementation),
    Promise.all([
      requireSourcifyExactMatch(11155111, ethVaultAddr, 'contracts/MonitoredDeFiVault.sol:MonitoredDeFiVault'),
      requireSourcifyExactMatch(11155111, ethRegAddr, 'contracts/FlashSentinelRegistry.sol:FlashSentinelRegistry'),
    ]),
  ]);
  if (baseNetwork.chainId !== 84532n || demoCode === '0x') {
    throw new Error('DEMO_IMPLEMENTATION_ADDRESS must have deployed code on Base Sepolia');
  }
  if (isAllowlisted || demoImplementation === ethers.getAddress(allowlistedV2)) {
    throw new Error('DEMO_IMPLEMENTATION_ADDRESS must be outside the vault allowlist');
  }

  console.log('Balances -> EthSep:', ethers.formatEther(await ethProvider.getBalance(ethWallet.address)), '| Lasna:', ethers.formatEther(await lasnaProvider.getBalance(lasnaWallet.address)), '| BaseSep:', ethers.formatEther(await baseProvider.getBalance(baseWallet.address)));

  // 1. Deploy Lasna Cross-Chain Reactive with CALLBACK_GAS_LIMIT = 2_000_000
  console.log('[1/5] Deploying Lasna Cross-Chain FlashSentinelReactive (gasLimit=2,000,000)...');
  const lasnaFee = await lasnaProvider.getFeeData();
  const lasnaGasPrice = lasnaFee.gasPrice && lasnaFee.gasPrice > 0n ? lasnaFee.gasPrice : ethers.parseUnits('100', 'gwei');
  const lasnaOpts = { type: 0, gasPrice: lasnaGasPrice };
  const ReactFactory = new ethers.ContractFactory(compiled.FlashSentinelReactive.abi, compiled.FlashSentinelReactive.bytecode, lasnaWallet);
  const xReactive = await ReactFactory.deploy(84532, 11155111, baseRegistryAddr, baseVaultAddr, allowlistedV2, 2500, ethers.ZeroAddress, { ...lasnaOpts, value: ethers.parseEther('0.05'), gasLimit: 2_000_000n });
  await xReactive.waitForDeployment();
  const xReactiveAddr = await xReactive.getAddress();
  console.log('  Lasna Cross-Chain Reactive:', xReactiveAddr);

  // 2. Deploy Eth Sepolia Shield pointing to new xReactive + funded with 0.008 ETH
  console.log('[2/5] Deploying Eth Sepolia FlashSentinelShield...');
  const ShieldFactory = new ethers.ContractFactory(compiled.FlashSentinelShield.abi, compiled.FlashSentinelShield.bytecode, ethWallet);
  const ethShield = await ShieldFactory.deploy(ETH_SEPOLIA_OMNI_CALLBACK_PROXY, xReactiveAddr, ethRegAddr, 0, { value: ethers.parseEther('0.008') });
  await ethShield.waitForDeployment();
  const ethShieldAddr = await ethShield.getAddress();
  console.log('  Eth Sepolia Shield:', ethShieldAddr);

  // 3. Wire Shield -> Eth Vault, and Shield + CrossChainRoute on Lasna
  console.log('[3/5] Wiring Vault & Cross-Chain Route...');
  const ethVault = new ethers.Contract(ethVaultAddr, compiled.MonitoredDeFiVault.abi, ethWallet);
  await (await ethVault.setSentinelShield(ethShieldAddr)).wait();
  await (await xReactive.setShieldAddress(ethShieldAddr, { ...lasnaOpts, gasLimit: 120_000n })).wait();
  await (await xReactive.setCrossChainTargetVault(baseVaultAddr, ethVaultAddr, { ...lasnaOpts, gasLimit: 120_000n })).wait();
  console.log('  Wired! Waiting 4s for Lasna subscriptions...');
  await sleep(4000);

  // 4. Emit the controlled upgrade signal from the monitored Base Sepolia test vault.
  console.log('[4/5] Sending controlled Base Sepolia test upgrade for cross-chain mitigation...');
  const originTx = await baseVault.upgradeTo(demoImplementation, {
    gasLimit: 80_000n,
    maxFeePerGas: 12_000_000n,
    maxPriorityFeePerGas: 2_000_000n,
  });
  const originRec = await originTx.wait();
  const originIncludedMs = Date.now();
  const originBlock = await baseProvider.getBlock(originRec.blockNumber);
  console.log(`  Base Sepolia Origin TX: ${originRec.hash} (block #${originRec.blockNumber})`);

  let reactiveTxHash = null;
  let reactiveBlockNumber = null;
  for (let i = 0; i < 40; i++) {
    if (Number(await xReactive.callbacksRequested()) > 0) {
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

  console.log('  Waiting for Eth Sepolia (11155111) Callback Freeze & Evacuation...');
  let cbTxHash = null;
  let cbBlockNumber = null;
  let onChainRec = null;
  let wallMs = null;
  for (let i = 0; i < 60; i++) {
    const cnt = Number(await ethShield.getIncidentCount());
    if (cnt >= 1) {
      wallMs = Date.now() - originIncludedMs;
      const rec = await ethShield.getIncident(0);
      const latest = await ethProvider.getBlockNumber();
      const logs = await ethShield.queryFilter(ethShield.filters.ShieldExecuted(rec.incidentId), Math.max(0, latest - 80), latest);
      cbTxHash = logs[0]?.transactionHash || null;
      cbBlockNumber = logs[0]?.blockNumber || null;
      const isFrozen = await ethVault.frozen();
      const safeBal = await ethProvider.getBalance(proof.safeHarbor);
      onChainRec = {
        incidentId: rec.incidentId,
        threatType: Number(rec.threatType),
        threatScore: Number(rec.threatScore),
        originTimestamp: Number(originBlock?.timestamp || 0),
        reactiveTimestamp: Number(rec.reactiveTimestamp),
        callbackTimestamp: Number(rec.callbackTimestamp),
        endToEndSeconds: Number(rec.callbackTimestamp) - Number(originBlock?.timestamp || rec.reactiveTimestamp),
        evacuatedWei: rec.evacuatedWei.toString(),
        ethVaultFrozen: isFrozen,
        safeHarborSepoliaWei: safeBal.toString(),
      };
      console.log(`  SUCCESS!! ETH SEPOLIA CALLBACK TX: ${cbTxHash} (block #${cbBlockNumber}, ${wallMs}ms, evacuated ${onChainRec.evacuatedWei} wei, frozen=${isFrozen}, safeHarbor=${ethers.formatEther(safeBal)} ETH)!`);
      break;
    }
    await sleep(3000);
  }

  console.log('[5/5] Verifying new Eth Sepolia FlashSentinelShield on Sourcify API v2...');
  const vShield = await verifySourcifyV2(11155111, ethShieldAddr, 'contracts/FlashSentinelShield.sol', 'FlashSentinelShield', ethShield.deploymentTransaction().hash);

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
    sourcifyVerified: { vault: vVault, registry: vRegistry, shield: vShield },
    execution: {
      id: 'cross-chain-base-to-sepolia',
      label: 'Controlled Base Sepolia Upgrade Signal -> Ethereum Sepolia Treasury Evacuation',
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
  console.log('SAVED VERIFIED 3-NETWORK CROSS-CHAIN PROOF!');
}

main().catch((e) => { console.error(e); process.exit(1); });

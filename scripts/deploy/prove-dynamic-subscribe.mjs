import { ethers } from 'ethers';
import { compileAll } from '../compile.mjs';
import { verifySourcifyV2 } from '../sourcify.mjs';
import {
  DEFAULT_COOLDOWN_SECONDS,
  OMNI_SYSTEM,
  hardenShieldCooldown,
  loadEnv,
  mergeAndWriteProof,
  readProof,
  requirePrivateKey,
  sleep,
} from './env.mjs';

async function main() {
  loadEnv();
  const pk = requirePrivateKey();

  const ethRpc = process.env.ETH_SEPOLIA_RPC || 'https://ethereum-sepolia-rpc.publicnode.com';
  const lasnaRpc = process.env.REACTIVE_LASNA_RPC || 'https://lasna-rpc.rnk.dev/';
  const ETH_OMNI_CALLBACK_PROXY = '0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4';
  const ETH_LREACT_FAUCET = '0x9b9BB25f1A81078C544C829c5EB7822d747Cf434';

  const proof = readProof();
  const ethRegAddr = proof.crossChainProof?.contracts?.EthSepoliaRegistry;
  const ethVault1Addr = proof.crossChainProof?.contracts?.EthSepoliaTreasuryVault;
  const safeHarbor = proof.safeHarbor;
  if (!ethRegAddr || !ethVault1Addr || !safeHarbor) {
    throw new Error('Run `npm run deploy:crosschain` first to populate Ethereum Sepolia contracts.');
  }

  const implV1 = '0x0000000000000000000000000000000000001001';
  const allowlistedV2 = '0x0000000000000000000000000000000000002002';

  const compiled = compileAll();
  const ethProvider = new ethers.JsonRpcProvider(ethRpc);
  const lasnaProvider = new ethers.JsonRpcProvider(lasnaRpc);
  const ethWallet = new ethers.Wallet(pk, ethProvider);
  const lasnaWallet = new ethers.Wallet(pk, lasnaProvider);

  let lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
  const ethBal = await ethProvider.getBalance(ethWallet.address);
  console.log('Start balances -> EthSep:', ethers.formatEther(ethBal), '| Lasna:', ethers.formatEther(lasnaBal));

  if (lasnaBal < ethers.parseEther('0.28') && ethBal >= ethers.parseEther('0.004')) {
    console.log('[0/7] Converting 0.002 Eth Sepolia -> 0.20 lREACT on Lasna...');
    const fIface = new ethers.Interface(['function request(address receiver) external payable']);
    const ftx = await ethWallet.sendTransaction({
      to: ETH_LREACT_FAUCET,
      value: ethers.parseEther('0.002'),
      data: fIface.encodeFunctionData('request', [ethWallet.address]),
    });
    await ftx.wait();
    for (let i = 0; i < 30; i++) {
      await sleep(3000);
      lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
      if (lasnaBal >= ethers.parseEther('0.30')) break;
    }
  }

  const lasnaFee = await lasnaProvider.getFeeData();
  const lasnaGasPrice = lasnaFee.gasPrice && lasnaFee.gasPrice > 0n ? lasnaFee.gasPrice : ethers.parseUnits('100', 'gwei');
  const nextLasnaNonce = async () => await lasnaProvider.getTransactionCount(lasnaWallet.address, 'pending');

  console.log('[1/7] Deploying DynamicReactive on Lasna (11155111 -> 11155111)...');
  const ReactFactory = new ethers.ContractFactory(compiled.FlashSentinelReactive.abi, compiled.FlashSentinelReactive.bytecode, lasnaWallet);
  const dynReactive = await ReactFactory.deploy(
    11155111, 11155111, ethRegAddr, ethVault1Addr, allowlistedV2, 2500, ethers.ZeroAddress,
    { type: 0, gasPrice: lasnaGasPrice, nonce: await nextLasnaNonce(), value: ethers.parseEther('0.05'), gasLimit: 2_000_000n }
  );
  await dynReactive.waitForDeployment();
  const dynReactiveAddr = await dynReactive.getAddress();

  console.log('[2/7] Deploying DynamicShield on Eth Sepolia...');
  const ShieldFactory = new ethers.ContractFactory(compiled.FlashSentinelShield.abi, compiled.FlashSentinelShield.bytecode, ethWallet);
  const dynShield = await ShieldFactory.deploy(ETH_OMNI_CALLBACK_PROXY, dynReactiveAddr, ethRegAddr, 0, { value: ethers.parseEther('0.0018') });
  await dynShield.waitForDeployment();
  const dynShieldAddr = await dynShield.getAddress();
  await (await dynReactive.setShieldAddress(dynShieldAddr, { type: 0, gasPrice: lasnaGasPrice, nonce: await nextLasnaNonce(), gasLimit: 120_000n })).wait();

  console.log('[3/7] Deploying Vault #2 on Eth Sepolia (post-deployment onboarding)...');
  const VaultFactory = new ethers.ContractFactory(compiled.MonitoredDeFiVault.abi, compiled.MonitoredDeFiVault.bytecode, ethWallet);
  const vault2 = await VaultFactory.deploy(implV1, ethWallet.address, { value: ethers.parseEther('0.0003') });
  await vault2.waitForDeployment();
  const vault2Addr = await vault2.getAddress();
  await (await vault2.setSentinelShield(dynShieldAddr)).wait();

  console.log('[4/7] Enrolling Vault #2 -> waiting for Lasna PolicySyncedAndSubscribed...');
  const ethReg = new ethers.Contract(ethRegAddr, compiled.FlashSentinelRegistry.abi, ethWallet);
  const enrollRec = await (await ethReg.enrollVault(vault2Addr, safeHarbor, allowlistedV2, 2500)).wait();

  let dynamicSubReactiveTxHash = null;
  let dynamicSubBlock = null;
  for (let i = 0; i < 45; i++) {
    const pol = await dynReactive.policies(vault2Addr);
    if (pol.subscribed) {
      const latest = await lasnaProvider.getBlockNumber();
      const logs = await dynReactive.queryFilter(dynReactive.filters.PolicySyncedAndSubscribed(vault2Addr), Math.max(0, latest - 800), latest);
      dynamicSubReactiveTxHash = logs[logs.length - 1]?.transactionHash || null;
      dynamicSubBlock = logs[logs.length - 1]?.blockNumber || null;
      break;
    }
    await sleep(2000);
  }
  if (!dynamicSubReactiveTxHash) throw new Error('Timed out waiting for dynamic SYSTEM.subscribe() in react()');

  const dynSubReceipt = await lasnaProvider.getTransactionReceipt(dynamicSubReactiveTxHash);
  const lasnaSystemSubscribeCount = (dynSubReceipt?.logs || []).filter(
    (log) => log.address.toLowerCase() === OMNI_SYSTEM.toLowerCase()
  ).length;

  console.log('[5/7] Triggering unallowlisted upgrade on Vault #2...');
  const atkRec = await (await vault2.upgradeTo('0x000000000000000000000000000000000000D00D')).wait();
  const atkMs = Date.now();
  const atkBlock = await ethProvider.getBlock(atkRec.blockNumber);

  let atkReactiveTxHash = null;
  let atkCallbackTxHash = null;
  let atkCallbackBlock = null;
  let callbackTimestamp = null;
  let atkWallMs = null;
  let evacuatedWei = '0';
  for (let i = 0; i < 60; i++) {
    if (!atkReactiveTxHash && Number(await dynReactive.callbacksRequested()) > 0) {
      const latest = await lasnaProvider.getBlockNumber();
      const logs = await dynReactive.queryFilter(dynReactive.filters.ThreatClassified(null, vault2Addr), Math.max(0, latest - 800), latest);
      if (logs.length > 0) {
        atkReactiveTxHash = logs[logs.length - 1].transactionHash;
      }
    }
    if (Number(await dynShield.getIncidentCount()) >= 1) {
      atkWallMs = Date.now() - atkMs;
      const rec = await dynShield.getIncident(0);
      evacuatedWei = rec.evacuatedWei.toString();
      const latest = await ethProvider.getBlockNumber();
      const logs = await dynShield.queryFilter(dynShield.filters.ShieldExecuted(rec.incidentId), Math.max(0, latest - 80), latest);
      atkCallbackTxHash = logs[0]?.transactionHash || null;
      atkCallbackBlock = logs[0]?.blockNumber || null;
      if (atkCallbackBlock != null) {
        const cbBlock = await ethProvider.getBlock(atkCallbackBlock);
        callbackTimestamp = Number(cbBlock?.timestamp || 0);
      }
      break;
    }
    await sleep(3000);
  }

  if (!atkReactiveTxHash) throw new Error('Timed out waiting for the Lasna Vault #2 threat receipt');
  if (!atkCallbackTxHash) throw new Error('Timed out waiting for the Ethereum Vault #2 callback receipt');

  console.log(`[6/7] Hardening DynamicShield cooldown to ${DEFAULT_COOLDOWN_SECONDS}s...`);
  const ethereumDynamicShieldCooldown = await hardenShieldCooldown(dynShield, dynShieldAddr, 11155111, DEFAULT_COOLDOWN_SECONDS);

  console.log('[7/7] Verifying Vault #2 & DynamicShield on Sourcify API v2 (11155111)...');
  await verifySourcifyV2(11155111, vault2Addr, 'contracts/MonitoredDeFiVault.sol', 'MonitoredDeFiVault', vault2.deploymentTransaction().hash);
  await verifySourcifyV2(11155111, dynShieldAddr, 'contracts/FlashSentinelShield.sol', 'FlashSentinelShield', dynShield.deploymentTransaction().hash);

  mergeAndWriteProof({
    dynamicSubscribeProof: {
      provedAt: new Date().toISOString(),
      description: 'Post-deployment enrollment: Vault #2 deployed after Reactive contract -> enrolled via Registry -> Lasna dynamically called SYSTEM.subscribe() inside react() -> Vault #2 triggered and evacuated.',
      chainId: 11155111,
      contracts: {
        LasnaDynamicReactive: dynReactiveAddr,
        EthSepoliaDynamicShield: dynShieldAddr,
        EthSepoliaVault2: vault2Addr,
      },
      transactions: {
        enrollVault2TxHash: enrollRec.hash,
        enrollVault2Block: enrollRec.blockNumber,
        lasnaDynamicSubscribeTxHash: dynamicSubReactiveTxHash,
        lasnaDynamicSubscribeBlock: dynamicSubBlock,
        vault2AttackTxHash: atkRec.hash,
        vault2AttackBlock: atkRec.blockNumber,
        lasnaThreatDetectedTxHash: atkReactiveTxHash,
        ethSepoliaEvacuationCallbackTxHash: atkCallbackTxHash,
        ethSepoliaEvacuationCallbackBlock: atkCallbackBlock,
        originTimestamp: Number(atkBlock?.timestamp || 0),
        callbackTimestamp,
        wallClockLatencyMs: atkWallMs,
        evacuatedWei,
        vault2Frozen: await vault2.frozen(),
        lasnaSystemSubscribeCount,
        lasnaEnrollmentAdminTxCount: 0,
      },
    },
    cooldownHardening: {
      cooldownSeconds: DEFAULT_COOLDOWN_SECONDS,
      transactions: { ethereumDynamicShield: ethereumDynamicShieldCooldown },
    },
  });
  console.log('Merged dynamic runtime subscribe proof into deployments/live-proof.json.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

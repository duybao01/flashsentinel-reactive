import { ethers } from 'ethers';
import { compileAll } from '../compile.mjs';
import { verifySourcifyV2 } from '../sourcify.mjs';
import {
  DEFAULT_COOLDOWN_SECONDS,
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

  const baseRpc = process.env.BASE_SEPOLIA_RPC || 'https://base-sepolia-rpc.publicnode.com';
  const ethRpc = process.env.ETH_SEPOLIA_RPC || 'https://ethereum-sepolia-rpc.publicnode.com';
  const lasnaRpc = process.env.REACTIVE_LASNA_RPC || 'https://lasna-rpc.rnk.dev/';
  const ETH_SEPOLIA_OMNI_CALLBACK_PROXY = '0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4';

  const proof = readProof();
  const baseVaultAddr = proof.contracts?.MonitoredDeFiVault;
  const baseRegistryAddr = proof.contracts?.FlashSentinelRegistry;
  const safeHarbor = proof.safeHarbor;
  if (!baseVaultAddr || !baseRegistryAddr || !safeHarbor) {
    throw new Error('Run `npm run deploy:live` first to populate Base Sepolia contracts in deployments/live-proof.json.');
  }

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

  console.log('\n[1/8] Deploying L1 Companion MonitoredDeFiVault on Ethereum Sepolia (11155111)...');
  const VaultFactory = new ethers.ContractFactory(compiled.MonitoredDeFiVault.abi, compiled.MonitoredDeFiVault.bytecode, ethWallet);
  const ethVault = await VaultFactory.deploy(implV1, ethWallet.address, { value: ethers.parseEther('0.0005') });
  await ethVault.waitForDeployment();
  const ethVaultAddr = await ethVault.getAddress();

  console.log('[2/8] Deploying FlashSentinelRegistry on Ethereum Sepolia (11155111)...');
  const RegFactory = new ethers.ContractFactory(compiled.FlashSentinelRegistry.abi, compiled.FlashSentinelRegistry.bytecode, ethWallet);
  const ethReg = await RegFactory.deploy();
  await ethReg.waitForDeployment();
  const ethRegAddr = await ethReg.getAddress();
  await (await ethReg.enrollVault(ethVaultAddr, safeHarbor, allowlistedV2, 2500)).wait();

  console.log('[3/8] Deploying Cross-Chain FlashSentinelReactive (84532 -> 11155111) on Lasna...');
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

  console.log('[4/8] Deploying FlashSentinelShield on Ethereum Sepolia (11155111)...');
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

  console.log('[5/8] Wiring Cross-Chain Route (Base Vault -> Eth Sepolia L1 Treasury)...');
  await (await ethVault.setSentinelShield(ethShieldAddr)).wait();
  await (await xReactive.setShieldAddress(ethShieldAddr)).wait();
  await (await xReactive.setCrossChainTargetVault(baseVaultAddr, ethVaultAddr)).wait();
  await sleep(4000);

  console.log('[6/8] Triggering Malicious EIP-1967 Upgrade on Base Sepolia (84532) Origin Vault...');
  const baseVault = new ethers.Contract(baseVaultAddr, compiled.MonitoredDeFiVault.abi, baseWallet);
  const originTx = await baseVault.upgradeTo(maliciousCrossImpl);
  const originRec = await originTx.wait();
  const originIncludedMs = Date.now();
  const originBlock = await baseProvider.getBlock(originRec.blockNumber);

  let reactiveTxHash = null;
  let reactiveBlockNumber = null;
  const lasnaDeadline = Date.now() + 60_000;
  while (Date.now() < lasnaDeadline) {
    if (Number(await xReactive.callbacksRequested()) > 0) {
      const latest = await lasnaProvider.getBlockNumber();
      const logs = await xReactive.queryFilter(xReactive.filters.ThreatClassified(), Math.max(0, latest - 800), latest);
      if (logs.length > 0) {
        reactiveTxHash = logs[logs.length - 1].transactionHash;
        reactiveBlockNumber = logs[logs.length - 1].blockNumber;
        break;
      }
    }
    await sleep(1500);
  }

  if (!reactiveTxHash) throw new Error('Timed out waiting for the Lasna cross-chain threat receipt');

  let cbTxHash = null;
  let cbBlockNumber = null;
  let onChainRec = null;
  let wallMs = null;
  const ethDeadline = Date.now() + 150_000;
  while (Date.now() < ethDeadline) {
    if (Number(await ethShield.getIncidentCount()) >= 1) {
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
      break;
    }
    await sleep(3000);
  }

  if (!cbTxHash) throw new Error('Timed out waiting for the Ethereum cross-chain callback receipt');

  console.log(`[7/8] Hardening Ethereum Sepolia Shield cooldown to ${DEFAULT_COOLDOWN_SECONDS}s...`);
  const ethereumShieldCooldown = await hardenShieldCooldown(ethShield, ethShieldAddr, 11155111, DEFAULT_COOLDOWN_SECONDS);

  console.log('[8/8] Verifying Ethereum Sepolia (11155111) contracts on Sourcify API v2...');
  const v1 = await verifySourcifyV2(11155111, ethVaultAddr, 'contracts/MonitoredDeFiVault.sol', 'MonitoredDeFiVault', ethVault.deploymentTransaction().hash);
  const v2 = await verifySourcifyV2(11155111, ethRegAddr, 'contracts/FlashSentinelRegistry.sol', 'FlashSentinelRegistry', ethReg.deploymentTransaction().hash);
  const v3 = await verifySourcifyV2(11155111, ethShieldAddr, 'contracts/FlashSentinelShield.sol', 'FlashSentinelShield', ethShield.deploymentTransaction().hash);

  mergeAndWriteProof({
    crossChainProof: {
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
        label: 'Cross-Chain: Base Sepolia (84532) Upgrade Signal -> Eth Sepolia (11155111) L1 Treasury Evacuation',
        originChain: 'Base Sepolia (84532)',
        destinationChain: 'Ethereum Sepolia (11155111)',
        originTxHash: originRec.hash,
        originBlockNumber: originRec.blockNumber,
        reactiveTxHash,
        reactiveBlockNumber,
        callbackTxHash: cbTxHash,
        callbackBlockNumber: cbBlockNumber,
        wallClockLatencyMs: wallMs,
        ...onChainRec,
        ethVaultFrozen: await ethVault.frozen(),
        safeHarborSepoliaWei: (await ethProvider.getBalance(safeHarbor)).toString(),
      },
    },
    cooldownHardening: {
      cooldownSeconds: DEFAULT_COOLDOWN_SECONDS,
      transactions: { ethereumShield: ethereumShieldCooldown },
    },
  });

  console.log('\nMerged 3-network cross-chain proof into deployments/live-proof.json.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

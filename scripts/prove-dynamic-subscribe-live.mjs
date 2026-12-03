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
  const res = await fetch(`https://sourcify.dev/server/v2/verify/${chainId}/${address}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      stdJsonInput: { language: 'Solidity', sources, settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' } },
      compilerVersion: '0.8.29+commit.ab55807c',
      contractIdentifier: `${contractPath}:${contractName}`,
    }),
  });
  console.log(`[SOURCIFY ${chainId}] ${contractName} (${address}): HTTP ${res.status}`);
  return res.ok || res.status === 409;
}

async function main() {
  loadEnv();
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  const ethRpc = 'https://ethereum-sepolia-rpc.publicnode.com';
  const lasnaRpc = 'https://lasna-rpc.rnk.dev/';
  const ETH_OMNI_CALLBACK_PROXY = '0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4';
  const ETH_LREACT_FAUCET = '0x9b9BB25f1A81078C544C829c5EB7822d747Cf434';

  const proofPath = path.join(ROOT, 'deployments', 'live-proof.json');
  const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));
  const ethRegAddr = proof.crossChainProof.contracts.EthSepoliaRegistry;
  const ethVault1Addr = proof.crossChainProof.contracts.EthSepoliaTreasuryVault;
  const safeHarbor = proof.safeHarbor;
  const implV1 = '0x0000000000000000000000000000000000001001';
  const allowlistedV2 = '0x0000000000000000000000000000000000002002';

  const compiled = compileAll();
  const ethProvider = new ethers.JsonRpcProvider(ethRpc);
  const lasnaProvider = new ethers.JsonRpcProvider(lasnaRpc);
  const ethWallet = new ethers.Wallet(pk, ethProvider);
  const lasnaWallet = new ethers.Wallet(pk, lasnaProvider);

  let lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
  let ethBal = await ethProvider.getBalance(ethWallet.address);
  console.log('Start balances -> EthSep:', ethers.formatEther(ethBal), '| Lasna:', ethers.formatEther(lasnaBal));

  // Top up Lasna lREACT from Eth Sepolia faucet (0.002 ETH -> 0.20 lREACT) if Lasna < 0.28 lREACT
  if (lasnaBal < ethers.parseEther('0.28') && ethBal >= ethers.parseEther('0.004')) {
    console.log('[0/6] Converting 0.002 Eth Sepolia -> 0.20 lREACT on Lasna...');
    const fIface = new ethers.Interface(['function request(address receiver) external payable']);
    const ftx = await ethWallet.sendTransaction({
      to: ETH_LREACT_FAUCET,
      value: ethers.parseEther('0.002'),
      data: fIface.encodeFunctionData('request', [ethWallet.address]),
    });
    await ftx.wait();
    console.log('  Faucet TX:', ftx.hash, '— waiting for lREACT arrival...');
    for (let i = 0; i < 30; i++) {
      await sleep(3000);
      lasnaBal = await lasnaProvider.getBalance(lasnaWallet.address);
      if (lasnaBal >= ethers.parseEther('0.30')) break;
    }
    console.log('  Lasna lREACT after top-up:', ethers.formatEther(lasnaBal));
  }

  const lasnaFee = await lasnaProvider.getFeeData();
  const lasnaGasPrice = lasnaFee.gasPrice && lasnaFee.gasPrice > 0n ? lasnaFee.gasPrice : ethers.parseUnits('100', 'gwei');
  const nextLasnaNonce = async () => await lasnaProvider.getTransactionCount(lasnaWallet.address, 'pending');

  // 1. Deploy DynamicReactive on Lasna watching Eth Sepolia Registry (Vault #2 DOES NOT EXIST YET!)
  console.log('[1/6] Deploying DynamicReactive on Lasna (11155111 -> 11155111, watching Registry)...');
  const ReactFactory = new ethers.ContractFactory(compiled.FlashSentinelReactive.abi, compiled.FlashSentinelReactive.bytecode, lasnaWallet);
  const dynReactive = await ReactFactory.deploy(
    11155111, 11155111, ethRegAddr, ethVault1Addr, allowlistedV2, 2500, ethers.ZeroAddress,
    { type: 0, gasPrice: lasnaGasPrice, nonce: await nextLasnaNonce(), value: ethers.parseEther('0.05'), gasLimit: 2_000_000n }
  );
  await dynReactive.waitForDeployment();
  const dynReactiveAddr = await dynReactive.getAddress();
  console.log('  Lasna DynamicReactive:', dynReactiveAddr);

  // 2. Deploy DynamicShield on Eth Sepolia & wire to DynamicReactive
  console.log('[2/6] Deploying DynamicShield on Eth Sepolia...');
  const ShieldFactory = new ethers.ContractFactory(compiled.FlashSentinelShield.abi, compiled.FlashSentinelShield.bytecode, ethWallet);
  const dynShield = await ShieldFactory.deploy(ETH_OMNI_CALLBACK_PROXY, dynReactiveAddr, ethRegAddr, 0, { value: ethers.parseEther('0.0018') });
  await dynShield.waitForDeployment();
  const dynShieldAddr = await dynShield.getAddress();
  await (await dynReactive.setShieldAddress(dynShieldAddr, { type: 0, gasPrice: lasnaGasPrice, nonce: await nextLasnaNonce(), gasLimit: 120_000n })).wait();
  console.log('  Eth Sepolia DynamicShield:', dynShieldAddr);

  // 3. NOW deploy brand-new Vault #2 (0.0003 ETH) AFTER DynamicReactive is already live!
  console.log('[3/6] Deploying NEW Vault #2 on Eth Sepolia (post-deployment zero-admin onboarding)...');
  const VaultFactory = new ethers.ContractFactory(compiled.MonitoredDeFiVault.abi, compiled.MonitoredDeFiVault.bytecode, ethWallet);
  const vault2 = await VaultFactory.deploy(implV1, ethWallet.address, { value: ethers.parseEther('0.0003') });
  await vault2.waitForDeployment();
  const vault2Addr = await vault2.getAddress();
  await (await vault2.setSentinelShield(dynShieldAddr)).wait();
  console.log('  Vault #2 deployed:', vault2Addr);

  // 4. Enroll Vault #2 in Eth Sepolia Registry -> Watch Lasna auto-call SYSTEM.subscribe() inside react()!
  console.log('[4/6] Calling ethReg.enrollVault(vault2) -> waiting for Lasna PolicySyncedAndSubscribed in react()...');
  const ethReg = new ethers.Contract(ethRegAddr, compiled.FlashSentinelRegistry.abi, ethWallet);
  const enrollTx = await ethReg.enrollVault(vault2Addr, safeHarbor, allowlistedV2, 2500);
  const enrollRec = await enrollTx.wait();
  console.log(`  VaultEnrolled TX: ${enrollRec.hash} (block #${enrollRec.blockNumber})`);

  let dynamicSubReactiveTxHash = null;
  let dynamicSubBlock = null;
  for (let i = 0; i < 45; i++) {
    const pol = await dynReactive.policies(vault2Addr);
    if (pol.subscribed) {
      const latest = await lasnaProvider.getBlockNumber();
      const logs = await dynReactive.queryFilter(dynReactive.filters.PolicySyncedAndSubscribed(vault2Addr), Math.max(0, latest - 800), latest);
      dynamicSubReactiveTxHash = logs[logs.length - 1]?.transactionHash || null;
      dynamicSubBlock = logs[logs.length - 1]?.blockNumber || null;
      console.log(`  DYNAMIC RUNTIME SUBSCRIBE CONFIRMED ON LASNA! TX: ${dynamicSubReactiveTxHash} (block #${dynamicSubBlock})`);
      break;
    }
    await sleep(2000);
  }
  if (!dynamicSubReactiveTxHash) throw new Error('Timed out waiting for dynamic SYSTEM.subscribe() in react()');

  // 5. Attack dynamically-subscribed Vault #2 -> Watch Lasna auto-evacuate Vault #2!
  console.log('[5/6] Attacking dynamically-subscribed Vault #2 (upgradeTo 0x...D00D)...');
  const atkTx = await vault2.upgradeTo('0x000000000000000000000000000000000000D00D');
  const atkRec = await atkTx.wait();
  const atkMs = Date.now();
  console.log(`  Vault #2 Attack TX: ${atkRec.hash} (block #${atkRec.blockNumber})`);

  let atkReactiveTxHash = null;
  let atkCallbackTxHash = null;
  let atkWallMs = null;
  let evacuatedWei = '0';
  for (let i = 0; i < 60; i++) {
    if (!atkReactiveTxHash && Number(await dynReactive.callbacksRequested()) > 0) {
      const latest = await lasnaProvider.getBlockNumber();
      const logs = await dynReactive.queryFilter(dynReactive.filters.ThreatClassified(null, vault2Addr), Math.max(0, latest - 800), latest);
      if (logs.length > 0) {
        atkReactiveTxHash = logs[logs.length - 1].transactionHash;
        console.log(`  Lasna Dynamic ThreatClassified TX: ${atkReactiveTxHash}`);
      }
    }
    if (Number(await dynShield.getIncidentCount()) >= 1) {
      atkWallMs = Date.now() - atkMs;
      const rec = await dynShield.getIncident(0);
      evacuatedWei = rec.evacuatedWei.toString();
      const latest = await ethProvider.getBlockNumber();
      const logs = await dynShield.queryFilter(dynShield.filters.ShieldExecuted(rec.incidentId), Math.max(0, latest - 80), latest);
      atkCallbackTxHash = logs[0]?.transactionHash || null;
      console.log(`  VAULT #2 AUTONOMOUSLY FROZEN & EVACUATED! Callback TX: ${atkCallbackTxHash} (${atkWallMs}ms, evacuated=${evacuatedWei} wei, frozen=${await vault2.frozen()})`);
      break;
    }
    await sleep(3000);
  }

  console.log('[6/6] Verifying Vault #2 & DynamicShield on Sourcify API v2 (11155111)...');
  await verifySourcifyV2(11155111, vault2Addr, 'contracts/MonitoredDeFiVault.sol', 'MonitoredDeFiVault');
  await verifySourcifyV2(11155111, dynShieldAddr, 'contracts/FlashSentinelShield.sol', 'FlashSentinelShield');

  proof.dynamicSubscribeProof = {
    provedAt: new Date().toISOString(),
    description: 'Zero-Admin Self-Expanding Protocol: Vault #2 deployed AFTER Reactive contract -> enrolled via Registry -> Lasna dynamically called SYSTEM.subscribe() inside react() -> Vault #2 attacked & autonomously evacuated!',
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
      wallClockLatencyMs: atkWallMs,
      evacuatedWei,
      vault2Frozen: await vault2.frozen(),
    },
  };
  fs.writeFileSync(proofPath, JSON.stringify(proof, null, 2), 'utf8');
  console.log('SAVED LIVE DYNAMIC RUNTIME SUBSCRIBE PROOF!');
}

main().catch((e) => { console.error(e); process.exit(1); });

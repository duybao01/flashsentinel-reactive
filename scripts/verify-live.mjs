import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const proofPath = path.resolve(__dirname, '..', 'deployments', 'live-proof.json');
const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));

const BASE_RPCS = ['https://base-sepolia-rpc.publicnode.com', 'https://base-sepolia.drpc.org', 'https://sepolia.base.org'];
const ETH_RPCS = [
  'https://sepolia.gateway.tenderly.co',
  'https://ethereum-sepolia.publicnode.com',
  'https://ethereum-sepolia-rpc.publicnode.com',
];
const LASNA_RPCS = ['https://lasna-rpc.rnk.dev/'];

async function rpc(urls, method, params = []) {
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error.message || 'RPC error');
      if (method === 'eth_getTransactionReceipt' && !data.result) {
        throw new Error(`Null receipt on ${url}`);
      }
      return data.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

console.log('=== FlashSentinel v6.0 APEX Live 3-Network On-Chain Verifier (Base Sepolia <-> Lasna Omni <-> Eth Sepolia) ===\n');

const contractChecks = [
  ['MonitoredDeFiVault (Base Sepolia 84532)', BASE_RPCS, proof.contracts.MonitoredDeFiVault],
  ['FlashSentinelRegistry (Base Sepolia 84532)', BASE_RPCS, proof.contracts.FlashSentinelRegistry],
  ['FlashSentinelShield (Base Sepolia 84532)', BASE_RPCS, proof.contracts.FlashSentinelShield],
  ['FlashSentinelReactive (Lasna Omni 5318007)', LASNA_RPCS, proof.contracts.FlashSentinelReactive],
];

if (proof.crossChainProof?.contracts) {
  const xc = proof.crossChainProof.contracts;
  contractChecks.push(
    ['CrossChainReactive (Lasna Omni 5318007)', LASNA_RPCS, xc.LasnaCrossChainReactive],
    ['L1 TreasuryVault (Eth Sepolia 11155111)', ETH_RPCS, xc.EthSepoliaTreasuryVault],
    ['L1 Registry (Eth Sepolia 11155111)', ETH_RPCS, xc.EthSepoliaRegistry],
    ['L1 Shield (Eth Sepolia 11155111)', ETH_RPCS, xc.EthSepoliaShield]
  );
}

if (proof.dynamicSubscribeProof?.contracts) {
  const dc = proof.dynamicSubscribeProof.contracts;
  contractChecks.push(
    ['DynamicReactive (Lasna Omni 5318007)', LASNA_RPCS, dc.LasnaDynamicReactive],
    ['Vault #2 Post-Deploy (Eth 11155111)', ETH_RPCS, dc.EthSepoliaVault2],
    ['DynamicShield (Eth Sepolia 11155111)', ETH_RPCS, dc.EthSepoliaDynamicShield]
  );
}

const codes = await Promise.all(contractChecks.map(([, rpcs, addr]) => rpc(rpcs, 'eth_getCode', [addr, 'latest'])));
contractChecks.forEach(([name], idx) => {
  const code = codes[idx];
  const bytes = code && code !== '0x' ? (code.length - 2) / 2 : 0;
  if (bytes === 0) throw new Error(`Contract missing bytecode: ${name}`);
  console.log(`  [PASS] ${name.padEnd(44)} ${bytes} bytes deployed`);
});

let checked = 0;
for (const s of proof.scenarios) {
  const hops = [
    ['Origin (Base)', BASE_RPCS, s.originTxHash],
    ['Reactive (Lasna)', LASNA_RPCS, s.reactiveTxHash],
    ...(s.callbackTxHash ? [['Callback (Base)', BASE_RPCS, s.callbackTxHash]] : []),
  ];
  console.log(`\nScenario: ${s.label}`);
  for (const [label, rpcs, hash] of hops) {
    const rec = await rpc(rpcs, 'eth_getTransactionReceipt', [hash]);
    if (!rec || rec.status !== '0x1') throw new Error(`TX failed or missing: ${label} ${hash}`);
    checked += 1;
    console.log(`  [PASS] ${label.padEnd(22)} ${hash.slice(0, 14)}... block #${parseInt(rec.blockNumber, 16)} gas=${parseInt(rec.gasUsed, 16)} status=0x1`);
  }
}

if (proof.crossChainProof?.execution?.originTxHash) {
  const ex = proof.crossChainProof.execution;
  console.log(`\nScenario: ${ex.label}`);
  const xHops = [
    ['Origin (Base 84532)', BASE_RPCS, ex.originTxHash],
    ...(ex.reactiveTxHash ? [['Reactive (Lasna 5318007)', LASNA_RPCS, ex.reactiveTxHash]] : []),
    ...(ex.callbackTxHash ? [['Callback (Eth 11155111)', ETH_RPCS, ex.callbackTxHash]] : []),
  ];
  for (const [label, rpcs, hash] of xHops) {
    const rec = await rpc(rpcs, 'eth_getTransactionReceipt', [hash]);
    if (!rec || rec.status !== '0x1') throw new Error(`Cross-chain TX failed: ${label} ${hash}`);
    checked += 1;
    console.log(`  [PASS] ${label.padEnd(22)} ${hash.slice(0, 14)}... block #${parseInt(rec.blockNumber, 16)} gas=${parseInt(rec.gasUsed, 16)} status=0x1`);
  }
}

if (proof.dynamicSubscribeProof?.transactions?.enrollVault2TxHash) {
  const dt = proof.dynamicSubscribeProof.transactions;
  console.log(`\nScenario: Zero-Admin Dynamic Runtime SYSTEM.subscribe() in react() on Vault #2`);
  const dHops = [
    ['Enroll Vault #2 (Eth)', ETH_RPCS, dt.enrollVault2TxHash],
    ...(dt.lasnaDynamicSubscribeTxHash ? [['Auto-Subscribe (Lasna)', LASNA_RPCS, dt.lasnaDynamicSubscribeTxHash]] : []),
    ...(dt.vault2AttackTxHash ? [['Attack Vault #2 (Eth)', ETH_RPCS, dt.vault2AttackTxHash]] : []),
    ...(dt.lasnaThreatDetectedTxHash ? [['Detect Threat (Lasna)', LASNA_RPCS, dt.lasnaThreatDetectedTxHash]] : []),
    ...(dt.ethSepoliaEvacuationCallbackTxHash ? [['Evacuate Vault #2 (Eth)', ETH_RPCS, dt.ethSepoliaEvacuationCallbackTxHash]] : []),
  ];
  for (const [label, rpcs, hash] of dHops) {
    const rec = await rpc(rpcs, 'eth_getTransactionReceipt', [hash]);
    if (!rec || rec.status !== '0x1') throw new Error(`Dynamic-sub TX failed: ${label} ${hash}`);
    checked += 1;
    console.log(`  [PASS] ${label.padEnd(22)} ${hash.slice(0, 14)}... block #${parseInt(rec.blockNumber, 16)} gas=${parseInt(rec.gasUsed, 16)} status=0x1`);
  }
}

console.log(`\nALL CHECKS PASSED: ${contractChecks.length}/${contractChecks.length} deployed contracts + ${checked}/${checked} live 3-hop TX receipts confirmed across 3 networks!`);

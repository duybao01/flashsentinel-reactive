import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const proofPath = path.resolve(__dirname, '..', 'deployments', 'live-proof.json');
const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));

async function rpc(url, method, params = []) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'RPC error');
  return data.result;
}

const BASE = proof.network.originRpc;
const LASNA = proof.network.reactiveRpc;

console.log('=== FlashSentinel Live On-Chain Verifier (Base Sepolia <-> Reactive Lasna Omni) ===\n');

const [codeVault, codeRegistry, codeShield, codeReactive] = await Promise.all([
  rpc(BASE, 'eth_getCode', [proof.contracts.MonitoredDeFiVault, 'latest']),
  rpc(BASE, 'eth_getCode', [proof.contracts.FlashSentinelRegistry, 'latest']),
  rpc(BASE, 'eth_getCode', [proof.contracts.FlashSentinelShield, 'latest']),
  rpc(LASNA, 'eth_getCode', [proof.contracts.FlashSentinelReactive, 'latest']),
]);

for (const [name, code] of [
  ['MonitoredDeFiVault (Base Sepolia)', codeVault],
  ['FlashSentinelRegistry (Base Sepolia)', codeRegistry],
  ['FlashSentinelShield (Base Sepolia)', codeShield],
  ['FlashSentinelReactive (Lasna Omni)', codeReactive],
]) {
  const bytes = code && code !== '0x' ? (code.length - 2) / 2 : 0;
  if (bytes === 0) throw new Error(`Contract missing bytecode: ${name}`);
  console.log(`  [PASS] ${name.padEnd(40)} ${bytes} bytes deployed`);
}

let checked = 0;
for (const s of proof.scenarios) {
  const hops = [
    ['Origin (Base)', BASE, s.originTxHash],
    ['Reactive (Lasna)', LASNA, s.reactiveTxHash],
    ...(s.callbackTxHash ? [['Callback (Base)', BASE, s.callbackTxHash]] : []),
  ];
  console.log(`\nScenario: ${s.label}`);
  for (const [label, url, hash] of hops) {
    const rec = await rpc(url, 'eth_getTransactionReceipt', [hash]);
    if (!rec || rec.status !== '0x1') {
      throw new Error(`TX failed or missing: ${label} ${hash}`);
    }
    checked += 1;
    console.log(
      `  [PASS] ${label.padEnd(18)} ${hash.slice(0, 14)}... block #${parseInt(rec.blockNumber, 16)} gas=${parseInt(rec.gasUsed, 16)} status=0x1`
    );
  }
}

console.log(`\nALL CHECKS PASSED: 4/4 deployed contracts + ${checked}/${checked} live 3-hop TX receipts confirmed on-chain!`);

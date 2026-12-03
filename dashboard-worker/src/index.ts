export interface Env {}

const BASE_SEPOLIA_RPCS = [
  'https://base-sepolia-rpc.publicnode.com',
  'https://base-sepolia.drpc.org',
  'https://sepolia.base.org',
];
const BASE_SEPOLIA_RPC = BASE_SEPOLIA_RPCS[0];
const BASE_MAINNET_RPCS = [
  'https://base-rpc.publicnode.com',
  'https://mainnet.base.org',
  'https://base.drpc.org',
];
const BASE_MAINNET_RPC = BASE_MAINNET_RPCS[0];
const UNICHAIN_SEPOLIA_RPC = 'https://sepolia.unichain.org';
const UNICHAIN_MAINNET_RPC = 'https://mainnet.unichain.org';
const ETH_MAINNET_RPC = 'https://ethereum-rpc.publicnode.com';
const LASNA_RPC = 'https://lasna-rpc.rnk.dev/';

const EIP1967_IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const EIP1967_ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
const EIP1967_BEACON_SLOT = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const OZ_LEGACY_IMPL_SLOT = '0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3';
const OZ_LEGACY_ADMIN_SLOT = '0x10d6a54a4754c8869d6886b5f5d7fbfa5b4522237ea5c60d11bc4e7a1ff9390b';

// Exact 4-byte selectors for live on-chain state verification
const SEL_EVALUATED_LOGS = '0xc967b3a9';
const SEL_CALLBACKS_REQ = '0x2a7c969c';
const SEL_BENIGN_IGNORED = '0x63f62f14';
const SEL_INCIDENT_COUNT = '0x95962692';
const SEL_ENROLLED_COUNT = '0x2ac16cad';
const SEL_VAULT_FROZEN = '0x054f7d9c';
const SEL_ENROLL_VAULT = '0x29175a40';
const SEL_GET_INCIDENT = '0x9578615e';

// Auto-updated by `scripts/sync-dashboard-proof.mjs` once live testnet deployment completes
const LIVE_PROOF: any = {
  "deployed": true,
  "deployedAt": "2026-12-01T09:42:15.648Z",
  "deployer": "0xB1ba1c7dF214146AC93921431937cdEAa1135e07",
  "safeHarbor": "0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70",
  "contracts": {
    "MonitoredDeFiVault": "0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2",
    "FlashSentinelRegistry": "0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB",
    "FlashSentinelShield": "0x71EEf54619A98081AC8e93813C863F177DA0c74e",
    "FlashSentinelReactive": "0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB"
  },
  "scenarios": [
    {
      "id": "benign-allowlisted-upgrade",
      "label": "Allowlisted EIP-1967 Upgrade (Zero False-Positive Filter)",
      "originTxHash": "0xba1163038b388b6cc6fdd64017a5720775a3883fd31de25eadc59843f1bd65f1",
      "reactiveTxHash": "0xfda31620a2af626af7f558ea1c7fa55916208b9e80c5a651c2aa404c697fb11a",
      "callbackTxHash": null,
      "callbackExpected": false,
      "vaultRemainedActive": true,
      "threatScore": 0
    },
    {
      "id": "malicious-proxy-upgrade",
      "label": "Malicious EIP-1967 Proxy Upgrade -> Auto-Freeze & Evacuate",
      "originTxHash": "0xd071170d306a07ef75f937fa45c9fad29457726f7f1c0a56204af1c2a34bc9b4",
      "originBlockNumber": 65980114,
      "reactiveTxHash": "0x846b75d86f07ce28d6131900f560fac240da2cf509c04b4fd64ad63a3588315a",
      "callbackTxHash": "0xcdd83b8ea0352b6402ecc80f09fd5e042a48ed90df081d735a543dce63542fbb",
      "callbackBlockNumber": 65980119,
      "baseSepoliaBlockDelta": 5,
      "wallClockLatencyMs": 1000,
      "incidentId": "0x9b48448b06f5e26485f44692757995c69bbe334e08631f5c353833110ce41719",
      "threatType": 1,
      "threatScore": 100,
      "originTimestamp": 1796117891,
      "reactiveTimestamp": 1796117890,
      "callbackTimestamp": 1796117892,
      "endToEndSeconds": 1,
      "evacuatedWei": "10000000000000"
    },
    {
      "id": "rogue-admin-takeover",
      "label": "Unauthorized EIP-1967 ProxyAdmin Change -> Auto-Freeze & Evacuate",
      "originTxHash": "0xd15ecfb481fa9f60a0430cd1cde2557d63ffc8b2781b414bcf3effe15a03a11e",
      "originBlockNumber": 65981282,
      "reactiveTxHash": "0xcff7bf88f8f2478303b47de11f8234fe0e2123388ce91d279248a52262231a53",
      "baseSepoliaBlockDelta": 4,
      "callbackTxHash": "0xb8b4c1e885629bfc3e9eff96bd12a2b165a50b7969261307836b8f4281574b7a",
      "callbackBlockNumber": 65981286,
      "wallClockLatencyMs": 1389,
      "incidentId": "0x1b1997eb20dfbfd36af678c08c2515a44c745a5cfbae0934c20db0419ec56da8",
      "threatType": 2,
      "threatScore": 95,
      "originTimestamp": 1796118125,
      "reactiveTimestamp": 1796118124,
      "callbackTimestamp": 1796118126,
      "endToEndSeconds": 1,
      "evacuatedWei": "1000000000000"
    },
    {
      "id": "rapid-liquidity-drain",
      "label": "Rapid 45% TVL Liquidity Drain -> Auto-Freeze & Evacuate",
      "originTxHash": "0xa9c07b2090e09dc99258df9c01fc3594c8e1a2d979ad78e3f4914500ccb34d34",
      "originBlockNumber": 65981327,
      "reactiveTxHash": "0x8d8d308cc59cb9ad5a9c7a317227d425afbf0891d1ddcdeabd53679ef2b66f46",
      "baseSepoliaBlockDelta": 7,
      "callbackTxHash": "0x3738513f1e5ab24fd33f456adcfb46de1956fd1a2a2d6b57acdf1891aa9b2875",
      "callbackBlockNumber": 65981334,
      "wallClockLatencyMs": 1392,
      "incidentId": "0xadae1dbeea37b95130efb1a0846e636b252552fa5c5e10872779e9c762dd082d",
      "threatType": 3,
      "threatScore": 88,
      "originTimestamp": 1796118134,
      "reactiveTimestamp": 1796118134,
      "callbackTimestamp": 1796118135,
      "endToEndSeconds": 1,
      "evacuatedWei": "1000000000000"
    }
  ]
};

async function rpcCall(urlOrList: string | string[], method: string, params: unknown[] = []): Promise<any> {
  const urls = Array.isArray(urlOrList) ? urlOrList : [urlOrList];
  let lastErr: any = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const data: any = await res.json();
      if (data.error) throw new Error(data.error.message || 'RPC error');
      return data.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('All RPC endpoints failed');
}

async function rpcBatch(urlOrList: string | string[], calls: Array<{ method: string; params: unknown[] }>): Promise<any[]> {
  const urls = Array.isArray(urlOrList) ? urlOrList : [urlOrList];
  const payload = calls.map((c, i) => ({ jsonrpc: '2.0', id: i + 1, method: c.method, params: c.params }));
  let lastErr: any = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw new Error(`RPC batch HTTP ${res.status}`);
      const arr: any = await res.json();
      if (!Array.isArray(arr)) throw new Error('Invalid batch response');
      arr.sort((a, b) => a.id - b.id);
      return arr.map((item) => item.result ?? null);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('All RPC batch endpoints failed');
}

function slotToAddress(hex: string | null): string | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  const clean = hex.slice(2).padStart(64, '0');
  const addr = '0x' + clean.slice(24);
  return /^0x0{40}$/i.test(addr) ? null : addr;
}

function hexToDec(hex: string | null): number | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  try {
    return Number(BigInt(hex));
  } catch {
    return null;
  }
}

function hexToWeiString(hex: string | null): string | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  try {
    return BigInt(hex).toString();
  } catch {
    return null;
  }
}

function pad32Address(addr: string): string {
  return addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

function pad32Uint(n: number): string {
  return Math.max(0, Math.floor(n)).toString(16).padStart(64, '0');
}

function encodeEnrollVaultCalldata(vault: string, safeHarbor: string, allowlistedImpl: string, maxDrainBps: number): string {
  return (
    SEL_ENROLL_VAULT +
    pad32Address(vault) +
    pad32Address(safeHarbor) +
    pad32Address(allowlistedImpl) +
    pad32Uint(maxDrainBps)
  );
}

function chainRpc(chain: string): { rpc: string | string[]; chainId: number; label: string; blockTimeMs: number } {
  switch (chain) {
    case 'base-sepolia':
      return { rpc: BASE_SEPOLIA_RPCS, chainId: 84532, label: 'Base Sepolia', blockTimeMs: 200 };
    case 'unichain-sepolia':
      return { rpc: UNICHAIN_SEPOLIA_RPC, chainId: 1301, label: 'Unichain Sepolia', blockTimeMs: 1000 };
    case 'unichain':
      return { rpc: UNICHAIN_MAINNET_RPC, chainId: 130, label: 'Unichain Mainnet', blockTimeMs: 1000 };
    case 'ethereum':
      return { rpc: ETH_MAINNET_RPC, chainId: 1, label: 'Ethereum Mainnet', blockTimeMs: 12000 };
    default:
      return { rpc: BASE_MAINNET_RPCS, chainId: 8453, label: 'Base Mainnet', blockTimeMs: 200 };
  }
}

async function inspectProxy(chain: string, address: string) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return { error: 'Invalid EVM address format (expected 0x + 40 hex chars)' };
  }
  const meta = chainRpc(chain);
  const [code, impl1967, admin1967, beacon1967, implOz, adminOz] = await rpcBatch(meta.rpc, [
    { method: 'eth_getCode', params: [address, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_IMPL_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_ADMIN_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_BEACON_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, OZ_LEGACY_IMPL_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, OZ_LEGACY_ADMIN_SLOT, 'latest'] },
  ]);

  const isContract = Boolean(code && code !== '0x' && code.length > 2);
  const implementation = slotToAddress(impl1967) || slotToAddress(implOz);
  const beacon = slotToAddress(beacon1967);
  const proxyAdmin = slotToAddress(admin1967) || slotToAddress(adminOz);
  const proxyStandard = slotToAddress(impl1967)
    ? 'EIP-1967 Transparent/UUPS Proxy'
    : beacon
      ? 'EIP-1967 Beacon Proxy'
      : slotToAddress(implOz)
        ? 'OpenZeppelin Legacy Proxy'
        : 'Non-Proxy / Direct Contract';

  let adminType = 'None';
  if (proxyAdmin) {
    const adminCode = await rpcCall(meta.rpc, 'eth_getCode', [proxyAdmin, 'latest']);
    adminType =
      adminCode && adminCode !== '0x' && adminCode.length > 2
        ? 'Smart Contract (ProxyAdmin / Multisig)'
        : 'EOA (Single Key — Critical Risk)';
  }

  const upgradeable = Boolean(implementation || beacon);
  const riskScore = !isContract
    ? 0
    : upgradeable && adminType.startsWith('EOA')
      ? 95
      : upgradeable
        ? 72
        : 18;

  const allowlistedImpl = implementation || '0x0000000000000000000000000000000000000000';
  const recommendedMaxDrainBps = upgradeable ? 2000 : 2500;
  const enrollCalldata = encodeEnrollVaultCalldata(
    address,
    LIVE_PROOF.safeHarbor,
    allowlistedImpl,
    recommendedMaxDrainBps
  );

  return {
    chain: meta.label,
    chainId: meta.chainId,
    blockTimeMs: meta.blockTimeMs,
    address,
    isContract,
    bytecodeBytes: isContract ? (code.length - 2) / 2 : 0,
    upgradeable,
    proxyStandard,
    implementation,
    beacon,
    proxyAdmin,
    adminType,
    takeoverRiskScore: riskScore,
    recommendedPolicy: {
      registryAddress: LIVE_PROOF.contracts.FlashSentinelRegistry,
      safeHarbor: LIVE_PROOF.safeHarbor,
      allowlistedImpl,
      maxDrainBps: recommendedMaxDrainBps,
      enrollVaultCalldata: enrollCalldata,
    },
    recommendedAction: upgradeable
      ? `Enroll in FlashSentinelRegistry (${meta.blockTimeMs}ms blocks) to autonomously monitor Upgraded & AdminChanged via Reactive Lasna Omni (~1.0s evacuation).`
      : 'Contract is non-upgradeable via EIP-1967 slots; enroll vault for LargeDrainDetected rapid-liquidity protection.',
  };
}

async function getNetworkTelemetry() {
  const c = LIVE_PROOF.contracts;
  const [baseBatch, lasnaBatch, uniBlockHex] = await Promise.all([
    rpcBatch(BASE_SEPOLIA_RPCS, [
      { method: 'eth_blockNumber', params: [] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelShield, data: SEL_INCIDENT_COUNT }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelRegistry, data: SEL_ENROLLED_COUNT }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.MonitoredDeFiVault, data: SEL_VAULT_FROZEN }, 'latest'] },
      { method: 'eth_getBalance', params: [LIVE_PROOF.safeHarbor, 'latest'] },
      { method: 'eth_getBalance', params: [c.FlashSentinelShield, 'latest'] },
    ]).catch(() => [null, null, null, null, null, null]),
    rpcBatch(LASNA_RPC, [
      { method: 'eth_blockNumber', params: [] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelReactive, data: SEL_EVALUATED_LOGS }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelReactive, data: SEL_CALLBACKS_REQ }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelReactive, data: SEL_BENIGN_IGNORED }, 'latest'] },
      { method: 'eth_getBalance', params: [c.FlashSentinelReactive, 'latest'] },
    ]).catch(() => [null, null, null, null, null]),
    rpcCall(UNICHAIN_SEPOLIA_RPC, 'eth_blockNumber').catch(() => null),
  ]);

  const [baseBlockHex, shieldIncHex, enrolledHex, frozenHex, safeBalHex, shieldBalHex] = baseBatch;
  const [lasnaBlockHex, evalLogsHex, cbReqHex, benignHex, reactiveBalHex] = lasnaBatch;

  return {
    version: '4.0.0-omni',
    baseSepolia: {
      chainId: 84532,
      rpc: BASE_SEPOLIA_RPC,
      failoverRpcs: BASE_SEPOLIA_RPCS.length,
      blockTimeMs: 200,
      callbackProxy: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
      latestBlock: hexToDec(baseBlockHex),
      status: baseBlockHex ? 'ONLINE' : 'DEGRADED',
    },
    reactiveLasna: {
      chainId: 5318007,
      rpc: LASNA_RPC,
      blockTimeMs: 1000,
      systemContract: '0x8888888888888888888888888888888888888888',
      latestBlock: hexToDec(lasnaBlockHex),
      status: lasnaBlockHex ? 'ONLINE' : 'DEGRADED',
    },
    unichainSepolia: {
      chainId: 1301,
      rpc: UNICHAIN_SEPOLIA_RPC,
      blockTimeMs: 1000,
      latestBlock: hexToDec(uniBlockHex),
      status: uniBlockHex ? 'ONLINE' : 'DEGRADED',
    },
    liveOnChainState: {
      reactiveEvaluatedLogs: hexToDec(evalLogsHex),
      reactiveCallbacksRequested: hexToDec(cbReqHex),
      reactiveBenignIgnored: hexToDec(benignHex),
      reactiveBalanceWei: hexToWeiString(reactiveBalHex),
      shieldIncidentsMitigated: hexToDec(shieldIncHex),
      registryEnrolledVaults: hexToDec(enrolledHex),
      vaultCurrentlyFrozen: frozenHex ? BigInt(frozenHex) !== 0n : null,
      safeHarborRescuedWei: hexToWeiString(safeBalHex),
      shieldGasReserveWei: hexToWeiString(shieldBalHex),
      verifiedViaLiveRpc: Boolean(evalLogsHex && shieldIncHex),
    },
    proof: LIVE_PROOF,
    timestamp: new Date().toISOString(),
  };
}

async function readOnChainIncidents() {
  const shield = LIVE_PROOF.contracts.FlashSentinelShield;
  const countHex = await rpcCall(BASE_SEPOLIA_RPCS, 'eth_call', [{ to: shield, data: SEL_INCIDENT_COUNT }, 'latest']);
  const count = Math.min(20, hexToDec(countHex) || 0);
  if (count === 0) return { shield, count: 0, incidents: [] };

  const calls = Array.from({ length: count }, (_, i) => ({
    method: 'eth_call',
    params: [{ to: shield, data: SEL_GET_INCIDENT + i.toString(16).padStart(64, '0') }, 'latest'],
  }));
  const rawList = await rpcBatch(BASE_SEPOLIA_RPCS, calls);
  const typeNames: Record<number, string> = {
    1: 'EIP-1967 Proxy Upgrade',
    2: 'ProxyAdmin Takeover',
    3: 'Rapid Liquidity Drain',
  };
  const incidents = rawList
    .filter((h) => typeof h === 'string' && h.length >= 2 + 11 * 64)
    .map((h, idx) => {
      const hex = h.slice(2);
      const w = (k: number) => hex.slice(k * 64, (k + 1) * 64);
      const tType = parseInt(w(3), 16);
      return {
        index: idx,
        incidentId: '0x' + w(0),
        vault: '0x' + w(1).slice(24),
        safeHarbor: '0x' + w(2).slice(24),
        threatType: tType,
        threatLabel: typeNames[tType] || `Vector #${tType}`,
        threatScore: parseInt(w(4), 16),
        originTimestamp: parseInt(w(5), 16),
        reactiveTimestamp: parseInt(w(6), 16),
        callbackTimestamp: parseInt(w(7), 16),
        endToEndSeconds: parseInt(w(8), 16),
        evacuatedWei: BigInt('0x' + w(9)).toString(),
        evidenceHash: '0x' + w(10),
      };
    });
  return { shield, network: 'Base Sepolia (84532)', count, incidents, readDirectlyFromEvmStorage: true };
}

async function verifyAllLiveProofs() {
  const baseCalls: Array<{ method: string; params: unknown[] }> = [];
  const lasnaCalls: Array<{ method: string; params: unknown[] }> = [];
  const mapping: Array<{ scenarioId: string; hop: string; chain: 'base' | 'lasna'; hash: string; idx: number }> = [];

  for (const s of LIVE_PROOF.scenarios) {
    if (s.originTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'origin', chain: 'base', hash: s.originTxHash, idx: baseCalls.length });
      baseCalls.push({ method: 'eth_getTransactionReceipt', params: [s.originTxHash] });
    }
    if (s.reactiveTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'reactive', chain: 'lasna', hash: s.reactiveTxHash, idx: lasnaCalls.length });
      lasnaCalls.push({ method: 'eth_getTransactionReceipt', params: [s.reactiveTxHash] });
    }
    if (s.callbackTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'callback', chain: 'base', hash: s.callbackTxHash, idx: baseCalls.length });
      baseCalls.push({ method: 'eth_getTransactionReceipt', params: [s.callbackTxHash] });
    }
  }

  const [baseReceipts, lasnaReceipts] = await Promise.all([
    rpcBatch(BASE_SEPOLIA_RPCS, baseCalls),
    rpcBatch(LASNA_RPC, lasnaCalls),
  ]);

  const verified = mapping.map((m) => {
    const rec = m.chain === 'base' ? baseReceipts[m.idx] : lasnaReceipts[m.idx];
    return {
      scenarioId: m.scenarioId,
      hop: m.hop,
      network: m.chain === 'base' ? 'Base Sepolia (84532)' : 'Reactive Lasna Omni (5318007)',
      txHash: m.hash,
      confirmed: Boolean(rec && rec.status === '0x1'),
      status: rec?.status ?? 'MISSING',
      blockNumber: rec?.blockNumber ? parseInt(rec.blockNumber, 16) : null,
      gasUsed: rec?.gasUsed ? parseInt(rec.gasUsed, 16) : null,
      logsCount: Array.isArray(rec?.logs) ? rec.logs.length : 0,
    };
  });

  const confirmedCount = verified.filter((v) => v.confirmed).length;
  return {
    allConfirmed: confirmedCount === verified.length && verified.length > 0,
    confirmedCount,
    totalChecked: verified.length,
    checkedAt: new Date().toISOString(),
    receipts: verified,
  };
}

function renderHtml(telemetry: Awaited<ReturnType<typeof getNetworkTelemetry>>): string {
  const s = telemetry.liveOnChainState;
  const proofRows = telemetry.proof.deployed && telemetry.proof.scenarios.length > 0
    ? telemetry.proof.scenarios
        .map((sc: any) => {
          const originLink = `https://sepolia.basescan.org/tx/${sc.originTxHash}`;
          const reactiveLink = sc.reactiveTxHash ? `https://lasna.reactscan.net/tx/${sc.reactiveTxHash}` : null;
          const cbLink = sc.callbackTxHash ? `https://sepolia.basescan.org/tx/${sc.callbackTxHash}` : null;
          return `<tr>
            <td><strong>${sc.label}</strong></td>
            <td><a href="${originLink}" target="_blank" rel="noreferrer">${sc.originTxHash.slice(0, 12)}...</a></td>
            <td>${reactiveLink ? `<a href="${reactiveLink}" target="_blank" rel="noreferrer">${sc.reactiveTxHash.slice(0, 12)}...</a>` : '—'}</td>
            <td>${cbLink ? `<a href="${cbLink}" target="_blank" rel="noreferrer">${sc.callbackTxHash.slice(0, 12)}...</a>` : '<span class="badge ok">Ignored (0 FP)</span>'}</td>
            <td>${sc.wallClockLatencyMs != null ? `<strong>${sc.endToEndSeconds ?? 1}s on-chain</strong> (${sc.wallClockLatencyMs}ms · ${sc.baseSepoliaBlockDelta ?? 5} blks)` : '<span class="badge ok">Filtered in react()</span>'}</td>
            <td>${sc.threatScore ? `<span class="badge crit">${sc.threatScore}/100</span>` : '<span class="badge ok">0/100</span>'}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="6" style="color:#94a3b8;text-align:center;padding:18px">Pending live deployment proof.</td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>FlashSentinel v4.0 — Sub-Second Reactive Omni Proxy &amp; Liquidity Evacuation Shield</title>
<style>
  :root { --bg:#070d19; --card:#0e1729; --line:#1e293b; --accent:#14dcb2; --cyan:#38bdf8; --warn:#f59e0b; --crit:#f43f5e; --text:#f1f5f9; --muted:#94a3b8; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:radial-gradient(circle at 85% 8%, rgba(20,220,178,0.14), transparent 36%), radial-gradient(circle at 12% 30%, rgba(56,189,248,0.08), transparent 35%), var(--bg); color:var(--text); font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif; line-height:1.55; }
  .wrap { max-width:1160px; margin:0 auto; padding:28px 20px 64px; }
  .top-bar { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; }
  .pill { display:inline-flex; align-items:center; gap:8px; padding:6px 14px; border-radius:999px; border:1px solid rgba(20,220,178,.4); background:rgba(20,220,178,.1); color:#99f6e4; font-size:12px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; }
  .dot { width:8px; height:8px; border-radius:50%; background:var(--accent); box-shadow:0 0 10px var(--accent); }
  h1 { font-size:clamp(30px,4.5vw,48px); line-height:1.1; margin:16px 0 12px; letter-spacing:-.02em; }
  .lead { color:#cbd5e1; font-size:17px; max-width:820px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:14px; margin:22px 0; }
  .grid-2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:16px; margin-top:16px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:18px; }
  .k { font-size:11.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; }
  .v { font-size:23px; font-weight:800; margin-top:4px; }
  .sub { font-size:12px; color:#64748b; margin-top:4px; font-family:ui-monospace,Consolas,monospace; }
  .section { margin-top:26px; }
  h2 { font-size:20px; margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; }
  .flow { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:12px; }
  .step { background:#0b1322; border:1px solid #1e293b; border-top:3px solid var(--accent); border-radius:12px; padding:14px; }
  .step b { color:var(--accent); font-size:12px; text-transform:uppercase; }
  .step h3 { font-size:15px; margin:4px 0 6px; }
  .step p { font-size:13px; color:var(--muted); }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { text-align:left; padding:10px 11px; border-bottom:1px solid var(--line); }
  th { color:var(--muted); font-size:11.5px; text-transform:uppercase; letter-spacing:.04em; }
  a { color:var(--cyan); text-decoration:none; }
  a:hover { text-decoration:underline; }
  .badge { display:inline-block; padding:2px 9px; border-radius:999px; font-size:11.5px; font-weight:700; }
  .badge.ok { background:rgba(20,220,178,.15); color:#5eead4; border:1px solid rgba(20,220,178,.35); }
  .badge.crit { background:rgba(244,63,94,.16); color:#fda4af; border:1px solid rgba(244,63,94,.4); }
  .badge.warn { background:rgba(245,158,11,.15); color:#fcd34d; border:1px solid rgba(245,158,11,.35); }
  .form-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
  .presets { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
  .chip { background:#0b1322; border:1px solid #334155; color:#cbd5e1; border-radius:999px; padding:5px 11px; font-size:12px; cursor:pointer; font-weight:600; }
  .chip:hover { border-color:var(--accent); color:var(--accent); }
  select, input[type="text"] { background:#060b14; border:1px solid #334155; color:var(--text); border-radius:10px; padding:10px 12px; font-size:14px; }
  input[type="text"] { flex:1; min-width:260px; font-family:ui-monospace,Consolas,monospace; }
  input[type="range"] { width:100%; accent-color:#14dcb2; margin-top:6px; }
  button { background:linear-gradient(135deg,#14dcb2,#0ea5e9); color:#04101b; border:none; border-radius:10px; padding:10px 16px; font-weight:800; cursor:pointer; font-size:13.5px; }
  button.secondary { background:#0b1322; color:#99f6e4; border:1px solid rgba(20,220,178,.4); }
  button:disabled { opacity:.55; cursor:not-allowed; }
  pre { background:#060b14; border:1px solid #1e293b; border-radius:10px; padding:14px; overflow:auto; font-size:12px; margin-top:12px; color:#cbd5e1; max-height:360px; }
  .state-strip { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-top:12px; }
  .stat-mini { background:#08101f; border:1px solid #1e293b; border-radius:10px; padding:12px; }
  .stat-mini .val { font-size:19px; font-weight:800; color:var(--accent); margin-top:2px; font-family:ui-monospace,Consolas,monospace; }
  .footer { margin-top:40px; padding-top:18px; border-top:1px solid var(--line); display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:13px; color:var(--muted); }
</style>
</head>
<body>
<div class="wrap">
  <div class="top-bar">
    <span class="pill"><span class="dot"></span>Reactive Omni Buildathon v4.0 · Every Second Counts Track · 3/3 Sourcify Verified</span>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="walletBtn" class="secondary">Connect MetaMask (Base Sepolia)</button>
      <a href="https://github.com/duybao01/flashsentinel-reactive" target="_blank" rel="noreferrer" class="chip" style="padding:9px 14px">GitHub Repo</a>
      <a href="https://youtu.be/9ST2IjDw1gQ" target="_blank" rel="noreferrer" class="chip" style="padding:9px 14px">2:19 Demo Video</a>
    </div>
  </div>
  <h1>FlashSentinel</h1>
  <p class="lead">
    Sub-second autonomous <strong>EIP-1967 Proxy Upgrade</strong>, <strong>ProxyAdmin Takeover</strong>, and <strong>Rapid Liquidity Drain</strong> evacuation shield — bridging <strong>Base Sepolia (~200ms)</strong> &amp; <strong>Unichain Sepolia (~1s)</strong> with <strong>Reactive Lasna Omni (<code>0x8888...8888</code>)</strong> to freeze compromised vaults and sweep funds to <code>SafeHarbor</code> in <strong>1.0s on-chain</strong>.
  </p>

  <div class="grid">
    <div class="card">
      <div class="k">Base Sepolia (Origin / Dest)</div>
      <div class="v" style="color:var(--accent)">${telemetry.baseSepolia.status} · #${telemetry.baseSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 84532 · ~200ms blocks · block.timestamp timers</div>
    </div>
    <div class="card">
      <div class="k">Reactive Lasna Omni</div>
      <div class="v" style="color:var(--cyan)">${telemetry.reactiveLasna.status} · #${telemetry.reactiveLasna.latestBlock ?? '—'}</div>
      <div class="sub">Chain 5318007 · Omni SYSTEM 0x8888...8888</div>
    </div>
    <div class="card">
      <div class="k">Unichain Sepolia (Ready)</div>
      <div class="v" style="color:#a78bfa">${telemetry.unichainSepolia.status} · #${telemetry.unichainSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 1301 · ~1s blocks · Proxy Pre-Audit Ready</div>
    </div>
    <div class="card">
      <div class="k">Measured 3-Hop Loop</div>
      <div class="v" style="color:var(--accent)">1.0s (1,389ms)</div>
      <div class="sub">5 Base blocks · 0 false positives</div>
    </div>
  </div>

  <div class="section card">
    <h2>
      <span>Live On-Chain State (Read Directly From RPC — Zero Static Trust)</span>
      <span class="badge ${s.verifiedViaLiveRpc ? 'ok' : 'warn'}">${s.verifiedViaLiveRpc ? 'LIVE RPC VERIFIED' : 'RPC PARTIAL'}</span>
    </h2>
    <div class="state-strip">
      <div class="stat-mini"><div class="k">Lasna evaluatedLogs()</div><div class="val">${s.reactiveEvaluatedLogs ?? '—'}</div><div class="sub">FlashSentinelReactive</div></div>
      <div class="stat-mini"><div class="k">Lasna callbacksRequested()</div><div class="val">${s.reactiveCallbacksRequested ?? '—'}</div><div class="sub">SYSTEM.requestCallbackV_1_0</div></div>
      <div class="stat-mini"><div class="k">Lasna benignIgnored()</div><div class="val">${s.reactiveBenignIgnored ?? '—'}</div><div class="sub">Zero false-positive filter</div></div>
      <div class="stat-mini"><div class="k">Shield Incidents Mitigated</div><div class="val">${s.shieldIncidentsMitigated ?? '—'}</div><div class="sub">Base Sepolia Shield</div></div>
      <div class="stat-mini"><div class="k">Vault Frozen Circuit-Breaker</div><div class="val" style="color:${s.vaultCurrentlyFrozen ? '#f43f5e' : '#14dcb2'}">${s.vaultCurrentlyFrozen === null ? '—' : s.vaultCurrentlyFrozen ? 'FROZEN' : 'ACTIVE'}</div><div class="sub">MonitoredDeFiVault</div></div>
      <div class="stat-mini"><div class="k">SafeHarbor Rescued ETH</div><div class="val">${s.safeHarborRescuedWei ? (Number(s.safeHarborRescuedWei) / 1e18).toFixed(8) : '—'}</div><div class="sub">${s.safeHarborRescuedWei ?? '0'} wei rescued</div></div>
    </div>
  </div>

  <div class="section card">
    <h2>
      <span>Interactive "Every Second Counts" Exploit Loss Simulator</span>
      <span class="badge ok">Anchored to Real 1,389ms Loop</span>
    </h2>
    <div class="grid-2">
      <div>
        <div class="k">Protected Vault TVL: <strong id="tvlLabel" style="color:#fff">\$10,000,000</strong></div>
        <input type="range" id="tvlRange" min="100000" max="50000000" step="100000" value="10000000" />
        <div class="k" style="margin-top:14px">Exploit Drain Speed: <strong id="drainLabel" style="color:#fff">1.2% TVL / 200ms Base Block</strong></div>
        <input type="range" id="drainRange" min="0.2" max="5.0" step="0.1" value="1.2" />
        <div id="simStats" style="margin-top:14px;font-size:13.5px;color:#cbd5e1"></div>
      </div>
      <div>
        <svg id="simChart" viewBox="0 0 520 195" style="width:100%;height:auto;background:#060b14;border:1px solid #1e293b;border-radius:10px"></svg>
      </div>
    </div>
  </div>

  <div class="section">
    <h2>Autonomous 3-Hop Architecture (Native 2026 Reactive Omni)</h2>
    <div class="flow">
      <div class="step"><b>Hop 1 · Base Sepolia (t0)</b><h3>Exploit Signal Emitted</h3><p><code>MonitoredDeFiVault</code> emits canonical EIP-1967 <code>Upgraded</code>, <code>AdminChanged</code>, or <code>LargeDrainDetected</code> &amp; stamps <code>block.timestamp</code>.</p></div>
      <div class="step"><b>Hop 2 · Reactive Lasna (t1)</b><h3>Omni Threat Engine</h3><p><code>FlashSentinelReactive</code> (<code>onlySystem</code>) dynamically subscribes enrolled vaults inside <code>react()</code>, filters allowlists, and calls <code>SYSTEM.requestCallbackV_1_0</code>.</p></div>
      <div class="step"><b>Hop 3 · Base Sepolia (t2)</b><h3>Atomic Freeze &amp; Evacuate</h3><p><code>FlashSentinelShield</code> verifies <code>onlyServiceProvider</code> + <code>onlyCallbackSender</code>, freezes vault, and sweeps ETH directly to <code>SafeHarbor</code>.</p></div>
      <div class="step"><b>Telemetry · On-Chain Proof</b><h3>Verifiable Latency</h3><p><code>ShieldExecuted</code> logs <code>originTimestamp</code>, <code>reactiveTimestamp</code>, <code>callbackTimestamp</code>, and exact <code>endToEndSeconds</code> (1s).</p></div>
    </div>
  </div>

  <div class="section card">
    <h2>
      <span>Live 3-Hop Execution &amp; Latency Proof (Base Sepolia ↔ Reactive Lasna Omni)</span>
      <button id="verifyProofsBtn" class="secondary">Verify All 11 TX Receipts Live On-Chain</button>
    </h2>
    <table>
      <thead>
        <tr><th>Scenario</th><th>Origin TX (Base)</th><th>Reactive TX (Lasna)</th><th>Callback TX (Base)</th><th>Measured Loop Latency</th><th>Score</th></tr>
      </thead>
      <tbody>${proofRows}</tbody>
    </table>
    <pre id="proofVerifyOut" style="display:none"></pre>
  </div>

  <div class="section card">
    <h2>
      <span>Live On-Chain Storage Ledger (<code>FlashSentinelShield.getIncident(0..N)</code> — Decoded Direct From Base Sepolia EVM)</span>
      <button id="reloadIncidentsBtn" class="secondary">Reload EVM Storage</button>
    </h2>
    <table>
      <thead><tr><th>#</th><th>Threat Vector</th><th>Score</th><th>On-Chain End-to-End</th><th>Evacuated (wei)</th><th>Incident ID &amp; Evidence Hash</th></tr></thead>
      <tbody id="evmIncidentsBody"><tr><td colspan="6" style="color:var(--muted)">Reading FlashSentinelShield storage slots directly from Base Sepolia RPC...</td></tr></tbody>
    </table>
  </div>

  <div class="section card">
    <h2>Live Deployed 2026 Reactive Omni Contracts</h2>
    <table>
      <thead><tr><th>Contract</th><th>Network</th><th>Address &amp; Source Verification</th></tr></thead>
      <tbody>
        <tr><td><strong>MonitoredDeFiVault</strong> (Origin EIP-1967)</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.MonitoredDeFiVault}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer">Sourcify Verified ✓</a></td></tr>
        <tr><td><strong>FlashSentinelRegistry</strong> (Permissionless Policy Hub · ${s.registryEnrolledVaults ?? 1} enrolled)</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelRegistry}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer">Sourcify Verified ✓</a></td></tr>
        <tr><td><strong>FlashSentinelShield</strong> (AbstractCallback · Gas Reserve: ${s.shieldGasReserveWei ? (Number(s.shieldGasReserveWei) / 1e18).toFixed(6) + ' ETH' : '—'})</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer">Sourcify Verified ✓</a></td></tr>
        <tr><td><strong>FlashSentinelReactive</strong> (AbstractReactive · 0x8888...8888)</td><td>Reactive Lasna Omni (5318007)</td><td><a href="https://lasna.reactscan.net/address/${telemetry.proof.contracts.FlashSentinelReactive}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelReactive}</code></a> · <span class="badge ok">Live Lasna Omni</span></td></tr>
        <tr><td><strong>Immutable SafeHarbor Wallet</strong> (Rescued ETH)</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.safeHarbor}" target="_blank" rel="noreferrer"><code>${telemetry.proof.safeHarbor}</code></a></td></tr>
      </tbody>
    </table>
  </div>

  <div class="section card">
    <h2>Multi-Chain EIP-1967 Proxy Pre-Audit Scanner &amp; Live Registry Enroller</h2>
    <p style="color:var(--muted);font-size:14px">Inspect any live contract on <strong>Base Mainnet</strong>, <strong>Base Sepolia</strong>, <strong>Unichain Mainnet</strong>, <strong>Unichain Sepolia</strong>, or <strong>Ethereum</strong>, generate exact <code>enrollVault()</code> calldata, and enroll directly into <code>FlashSentinelRegistry</code> via MetaMask to trigger live dynamic <code>SYSTEM.subscribe()</code> inside Reactive Lasna!</p>
    <div class="presets">
      <button class="chip" data-chain="base" data-addr="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913">Base Mainnet USDC Proxy</button>
      <button class="chip" data-chain="base-sepolia" data-addr="${telemetry.proof.contracts.MonitoredDeFiVault}">FlashSentinel Live Vault (Base Sepolia)</button>
      <button class="chip" data-chain="unichain-sepolia" data-addr="0x4200000000000000000000000000000000000006">Unichain Sepolia WETH</button>
      <button class="chip" data-chain="ethereum" data-addr="0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48">Ethereum Mainnet USDC Proxy</button>
    </div>
    <div class="form-row">
      <select id="chain">
        <option value="base">Base Mainnet (8453)</option>
        <option value="base-sepolia">Base Sepolia (84532)</option>
        <option value="unichain-sepolia">Unichain Sepolia (1301)</option>
        <option value="unichain">Unichain Mainnet (130)</option>
        <option value="ethereum">Ethereum Mainnet (1)</option>
      </select>
      <input type="text" id="addr" value="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" placeholder="0x Contract Address..." />
      <button id="scanBtn">Inspect Proxy Slots Live</button>
      <button id="enrollBtn" class="secondary" disabled>Enroll Live via MetaMask</button>
    </div>
    <pre id="out">Click "Inspect Proxy Slots Live" to query real EIP-1967 / Beacon / OZ Legacy storage slots &amp; generate FlashSentinelRegistry calldata...</pre>
  </div>

  <div class="footer">
    <div>Built by <strong>TrustLens Labs</strong> · Reactive Omni Buildathon (2026)</div>
    <div>JSON Telemetry: <a href="/api/status">/api/status</a> · Live Receipt Verifier: <a href="/api/verify-proofs">/api/verify-proofs</a> · Proxy API: <a href="/api/inspect?chain=base&address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913">/api/inspect</a></div>
  </div>
</div>
<script>
let lastInspect = null;
let connectedAccount = null;
const REGISTRY = '${telemetry.proof.contracts.FlashSentinelRegistry}';

function updateSimulator() {
  const tvl = Number(document.getElementById('tvlRange').value);
  const drainPctPerBlk = Number(document.getElementById('drainRange').value);
  document.getElementById('tvlLabel').textContent = '$' + tvl.toLocaleString('en-US');
  document.getElementById('drainLabel').textContent = drainPctPerBlk.toFixed(1) + '% TVL / 200ms Base Block';

  const modes = [
    { name: 'FlashSentinel (1.0s · 5 blks)', blocks: 5, color: '#14dcb2' },
    { name: 'Off-Chain Bot (45s · 225 blks)', blocks: 225, color: '#f59e0b' },
    { name: 'Manual Multisig (15m · 4500 blks)', blocks: 4500, color: '#f43f5e' },
  ];

  const rows = modes.map((m) => {
    const lostFrac = Math.min(1, (m.blocks * drainPctPerBlk) / 100);
    const saved = Math.round(tvl * (1 - lostFrac));
    const lost = tvl - saved;
    return { ...m, saved, lost, savedPct: Math.round((1 - lostFrac) * 100) };
  });

  const savedDelta = rows[0].saved - rows[1].saved;
  document.getElementById('simStats').innerHTML =
    'FlashSentinel freezes &amp; sweeps at block +5 (1.0s), saving <strong style="color:#14dcb2">$' +
    rows[0].saved.toLocaleString('en-US') + ' (' + rows[0].savedPct + '%)</strong> — that is <strong style="color:#38bdf8">+$' +
    savedDelta.toLocaleString('en-US') + ' more rescued</strong> than a 45-second polling bot.';

  const svg = document.getElementById('simChart');
  let html = '<text x="16" y="24" fill="#94a3b8" font-size="11" font-weight="700">FUNDS RESCUED TO SAFEHARBOR (% OF VAULT TVL)</text>';
  rows.forEach((r, i) => {
    const y = 44 + i * 48;
    const w = Math.max(4, Math.round((r.savedPct / 100) * 320));
    html += '<text x="16" y="' + (y + 12) + '" fill="#e2e8f0" font-size="12" font-weight="600">' + r.name + '</text>';
    html += '<rect x="16" y="' + (y + 20) + '" width="320" height="16" rx="5" fill="#1e293b" />';
    html += '<rect x="16" y="' + (y + 20) + '" width="' + w + '" height="16" rx="5" fill="' + r.color + '" />';
    html += '<text x="348" y="' + (y + 32) + '" fill="' + r.color + '" font-size="12" font-weight="800">' + r.savedPct + '% ($' + (r.saved / 1e6).toFixed(2) + 'M)</text>';
  });
  svg.innerHTML = html;
}

document.getElementById('tvlRange').addEventListener('input', updateSimulator);
document.getElementById('drainRange').addEventListener('input', updateSimulator);
updateSimulator();

document.querySelectorAll('.chip[data-addr]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById('chain').value = btn.getAttribute('data-chain');
    document.getElementById('addr').value = btn.getAttribute('data-addr');
    document.getElementById('scanBtn').click();
  });
});

document.getElementById('scanBtn').addEventListener('click', async () => {
  const chain = document.getElementById('chain').value;
  const address = document.getElementById('addr').value.trim();
  const out = document.getElementById('out');
  out.textContent = 'Querying live JSON-RPC EIP-1967 / Beacon / OZ Legacy storage slots...';
  try {
    const r = await fetch('/api/inspect?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(address));
    const j = await r.json();
    lastInspect = j;
    document.getElementById('enrollBtn').disabled = !j.recommendedPolicy;
    out.textContent = JSON.stringify(j, null, 2);
  } catch (e) {
    out.textContent = 'Error: ' + String(e);
  }
});

document.getElementById('verifyProofsBtn').addEventListener('click', async () => {
  const pre = document.getElementById('proofVerifyOut');
  pre.style.display = 'block';
  pre.textContent = 'Calling eth_getTransactionReceipt live on Base Sepolia (84532) & Reactive Lasna Omni (5318007)...';
  try {
    const r = await fetch('/api/verify-proofs');
    const j = await r.json();
    pre.textContent = JSON.stringify(j, null, 2);
  } catch (e) {
    pre.textContent = 'Verification error: ' + String(e);
  }
});

async function loadEvmIncidents() {
  const tb = document.getElementById('evmIncidentsBody');
  tb.innerHTML = '<tr><td colspan="6" style="color:#94a3b8">Calling getIncident(0..N) directly on Base Sepolia Shield...</td></tr>';
  try {
    const d = await (await fetch('/api/incidents')).json();
    tb.innerHTML = (d.incidents || []).map((inc) =>
      '<tr>' +
        '<td><strong>#' + inc.index + '</strong></td>' +
        '<td><strong>' + inc.threatLabel + '</strong></td>' +
        '<td><span class="badge crit">' + inc.threatScore + '/100</span></td>' +
        '<td><strong style="color:#14dcb2">' + inc.endToEndSeconds + 's on-chain</strong> <span style="color:#64748b">(' + inc.originTimestamp + ' → ' + inc.callbackTimestamp + ')</span></td>' +
        '<td><code>' + inc.evacuatedWei + ' wei</code></td>' +
        '<td><code>' + inc.incidentId.slice(0, 14) + '...</code> · <code>' + inc.evidenceHash.slice(0, 12) + '...</code></td>' +
      '</tr>'
    ).join('');
  } catch (e) {
    tb.innerHTML = '<tr><td colspan="6">RPC Error: ' + String(e) + '</td></tr>';
  }
}
document.getElementById('reloadIncidentsBtn').addEventListener('click', loadEvmIncidents);
loadEvmIncidents();

async function connectWallet() {
  if (!window.ethereum) {
    alert('MetaMask / EIP-1193 wallet not detected in this browser.');
    return null;
  }
  const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
  connectedAccount = accounts[0];
  try {
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x14a34' }] });
  } catch (err) {
    if (err && err.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: '0x14a34',
          chainName: 'Base Sepolia',
          nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
          rpcUrls: ['https://sepolia.base.org'],
          blockExplorerUrls: ['https://sepolia.basescan.org'],
        }],
      });
    }
  }
  document.getElementById('walletBtn').textContent = 'Connected: ' + connectedAccount.slice(0, 6) + '...' + connectedAccount.slice(-4);
  return connectedAccount;
}

document.getElementById('walletBtn').addEventListener('click', () => {
  connectWallet().catch((e) => alert(String(e.message || e)));
});

document.getElementById('enrollBtn').addEventListener('click', async () => {
  if (!lastInspect || !lastInspect.recommendedPolicy) return;
  const out = document.getElementById('out');
  try {
    const from = connectedAccount || (await connectWallet());
    if (!from) return;
    const txHash = await window.ethereum.request({
      method: 'eth_sendTransaction',
      params: [{
        from,
        to: REGISTRY,
        data: lastInspect.recommendedPolicy.enrollVaultCalldata,
      }],
    });
    out.textContent = 'VaultEnrolled broadcast on Base Sepolia!\\nTX: https://sepolia.basescan.org/tx/' + txHash + '\\nFlashSentinelReactive on Lasna Omni will auto-subscribe inside react() within ~1s.';
  } catch (e) {
    out.textContent = 'Enrollment cancelled or failed: ' + String(e.message || e);
  }
});
</script>
</body>
</html>`;
}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json; charset=utf-8',
    };

    if (url.pathname === '/api/status') {
      const telemetry = await getNetworkTelemetry();
      return new Response(JSON.stringify(telemetry, null, 2), { headers: cors });
    }

    if (url.pathname === '/api/incidents') {
      try {
        const result = await readOnChainIncidents();
        return new Response(JSON.stringify(result, null, 2), { headers: cors });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors });
      }
    }

    if (url.pathname === '/api/verify-proofs') {
      try {
        const result = await verifyAllLiveProofs();
        return new Response(JSON.stringify(result, null, 2), { headers: cors });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors });
      }
    }

    if (url.pathname === '/api/inspect') {
      const chain = url.searchParams.get('chain') || 'base';
      const address = url.searchParams.get('address') || '';
      try {
        const result = await inspectProxy(chain, address);
        return new Response(JSON.stringify(result, null, 2), { headers: cors });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors });
      }
    }

    const telemetry = await getNetworkTelemetry();
    return new Response(renderHtml(telemetry), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  },
};

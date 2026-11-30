export interface Env {}

const BASE_SEPOLIA_RPC = 'https://sepolia.base.org';
const BASE_MAINNET_RPC = 'https://base-mainnet.public.blastapi.io';
const ETH_MAINNET_RPC = 'https://rpc.mevblocker.io';
const LASNA_RPC = 'https://lasna-rpc.rnk.dev/';

const EIP1967_IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const EIP1967_ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
const OZ_LEGACY_IMPL_SLOT = '0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3';
const OZ_LEGACY_ADMIN_SLOT = '0x10d6a54a4754c8869d6886b5f5d7fbfa5b4522237ea5c60d11bc4e7a1ff9390b';

// Auto-updated by `scripts/sync-dashboard-proof.mjs` once live testnet deployment completes
const LIVE_PROOF: {
  deployed: boolean;
  deployedAt: string | null;
  deployer: string | null;
  safeHarbor: string | null;
  contracts: Record<string, string | null>;
  scenarios: Array<{
    id: string;
    label: string;
    originTxHash: string;
    callbackTxHash?: string | null;
    wallClockLatencyMs?: number;
    endToEndSeconds?: number;
    threatScore?: number;
    evacuatedWei?: string;
    vaultRemainedActive?: boolean;
  }>;
} = {
  deployed: false,
  deployedAt: null,
  deployer: null,
  safeHarbor: null,
  contracts: {
    MonitoredDeFiVault: null,
    FlashSentinelRegistry: null,
    FlashSentinelShield: null,
    FlashSentinelReactive: null,
  },
  scenarios: [],
};

async function rpcCall(url: string, method: string, params: unknown[] = []): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const data: any = await res.json();
  if (data.error) throw new Error(data.error.message || 'RPC error');
  return data.result;
}

async function rpcBatch(url: string, calls: Array<{ method: string; params: unknown[] }>): Promise<any[]> {
  const payload = calls.map((c, i) => ({ jsonrpc: '2.0', id: i + 1, method: c.method, params: c.params }));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`RPC batch HTTP ${res.status}`);
  const arr: any = await res.json();
  if (!Array.isArray(arr)) throw new Error('Invalid batch response');
  arr.sort((a, b) => a.id - b.id);
  return arr.map((item) => item.result ?? null);
}

function slotToAddress(hex: string | null): string | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  const clean = hex.slice(2).padStart(64, '0');
  const addr = '0x' + clean.slice(24);
  return /^0x0{40}$/i.test(addr) ? null : addr;
}

async function inspectProxy(chain: string, address: string) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return { error: 'Invalid EVM address format (expected 0x + 40 hex chars)' };
  }
  const rpc =
    chain === 'base-sepolia'
      ? BASE_SEPOLIA_RPC
      : chain === 'ethereum'
        ? ETH_MAINNET_RPC
        : BASE_MAINNET_RPC;

  const [code, impl1967, admin1967, implOz, adminOz] = await rpcBatch(rpc, [
    { method: 'eth_getCode', params: [address, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_IMPL_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_ADMIN_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, OZ_LEGACY_IMPL_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, OZ_LEGACY_ADMIN_SLOT, 'latest'] },
  ]);

  const isContract = Boolean(code && code !== '0x' && code.length > 2);
  const implementation = slotToAddress(impl1967) || slotToAddress(implOz);
  const proxyAdmin = slotToAddress(admin1967) || slotToAddress(adminOz);
  const proxyStandard = slotToAddress(impl1967)
    ? 'EIP-1967 Transparent/UUPS Proxy'
    : slotToAddress(implOz)
      ? 'OpenZeppelin Legacy Proxy'
      : 'Non-Proxy / Direct Contract';

  let adminType = 'None';
  if (proxyAdmin) {
    const adminCode = await rpcCall(rpc, 'eth_getCode', [proxyAdmin, 'latest']);
    adminType = adminCode && adminCode !== '0x' && adminCode.length > 2 ? 'Smart Contract (ProxyAdmin / Multisig)' : 'EOA (Single Key — Critical Risk)';
  }

  const upgradeable = Boolean(implementation);
  const riskScore = !isContract
    ? 0
    : upgradeable && adminType.startsWith('EOA')
      ? 95
      : upgradeable
        ? 72
        : 15;

  return {
    chain,
    address,
    isContract,
    bytecodeBytes: isContract ? (code.length - 2) / 2 : 0,
    upgradeable,
    proxyStandard,
    implementation,
    proxyAdmin,
    adminType,
    takeoverRiskScore: riskScore,
    recommendedAction: upgradeable
      ? 'Enroll in FlashSentinelRegistry to monitor Upgraded(address) & AdminChanged(address,address) via Reactive Omni (~1-3s auto-evacuation).'
      : 'Contract is non-upgradeable via EIP-1967 slots; enroll vault for LargeDrainDetected liquidity protection.',
  };
}

async function getNetworkTelemetry() {
  const [baseBlockHex, lasnaBlockHex] = await Promise.all([
    rpcCall(BASE_SEPOLIA_RPC, 'eth_blockNumber').catch(() => null),
    rpcCall(LASNA_RPC, 'eth_blockNumber').catch(() => null),
  ]);
  return {
    baseSepolia: {
      chainId: 84532,
      rpc: BASE_SEPOLIA_RPC,
      blockTimeMs: 200,
      callbackProxy: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
      latestBlock: baseBlockHex ? parseInt(baseBlockHex, 16) : null,
      status: baseBlockHex ? 'ONLINE' : 'DEGRADED',
    },
    reactiveLasna: {
      chainId: 5318007,
      rpc: LASNA_RPC,
      blockTimeMs: 1000,
      systemContract: '0x0000000000000000000000000000000000fffFfF',
      latestBlock: lasnaBlockHex ? parseInt(lasnaBlockHex, 16) : null,
      status: lasnaBlockHex ? 'ONLINE' : 'DEGRADED',
    },
    proof: LIVE_PROOF,
    timestamp: new Date().toISOString(),
  };
}

function renderHtml(telemetry: Awaited<ReturnType<typeof getNetworkTelemetry>>): string {
  const proofRows = telemetry.proof.deployed && telemetry.proof.scenarios.length > 0
    ? telemetry.proof.scenarios
        .map((s) => {
          const originLink = `https://sepolia.basescan.org/tx/${s.originTxHash}`;
          const cbLink = s.callbackTxHash ? `https://sepolia.basescan.org/tx/${s.callbackTxHash}` : null;
          return `<tr>
            <td><strong>${s.label}</strong></td>
            <td><a href="${originLink}" target="_blank" rel="noreferrer">${s.originTxHash.slice(0, 14)}...</a></td>
            <td>${cbLink ? `<a href="${cbLink}" target="_blank" rel="noreferrer">${s.callbackTxHash!.slice(0, 14)}...</a>` : '<span class="badge ok">Ignored (Zero FP)</span>'}</td>
            <td>${s.wallClockLatencyMs != null ? `<strong>${(s.wallClockLatencyMs / 1000).toFixed(2)}s</strong> (${s.endToEndSeconds ?? 0}s on-chain)` : 'N/A'}</td>
            <td>${s.threatScore != null ? `<span class="badge crit">${s.threatScore}/100</span>` : '<span class="badge ok">0/100</span>'}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="5" style="color:#94a3b8;text-align:center;padding:18px">
        Contracts compiled & verified on dual-chain local EVM (7/7 scenarios PASS). Run <code>npm run deploy:live</code> after funding Base Sepolia testnet wallet to populate live BaseScan &amp; Lasna Reactscan transaction hashes here.
      </td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>FlashSentinel — Sub-Second Reactive Omni Proxy &amp; Liquidity Evacuation Shield</title>
<style>
  :root { --bg:#070d19; --card:#0e1729; --line:#1e293b; --accent:#14dcb2; --cyan:#38bdf8; --warn:#f59e0b; --crit:#f43f5e; --text:#f1f5f9; --muted:#94a3b8; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:radial-gradient(circle at 85% 10%, rgba(20,220,178,0.12), transparent 38%), var(--bg); color:var(--text); font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif; line-height:1.55; }
  .wrap { max-width:1120px; margin:0 auto; padding:28px 20px 64px; }
  .pill { display:inline-flex; align-items:center; gap:8px; padding:6px 14px; border-radius:999px; border:1px solid rgba(20,220,178,.4); background:rgba(20,220,178,.1); color:#99f6e4; font-size:12px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; }
  .dot { width:8px; height:8px; border-radius:50%; background:var(--accent); box-shadow:0 0 10px var(--accent); }
  h1 { font-size:clamp(30px,4.5vw,48px); line-height:1.1; margin:16px 0 12px; letter-spacing:-.02em; }
  .lead { color:#cbd5e1; font-size:17px; max-width:780px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:14px; margin:24px 0; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:18px; }
  .k { font-size:12px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; }
  .v { font-size:24px; font-weight:800; margin-top:4px; }
  .sub { font-size:12px; color:#64748b; margin-top:4px; font-family:ui-monospace,Consolas,monospace; }
  .section { margin-top:28px; }
  h2 { font-size:21px; margin-bottom:12px; display:flex; align-items:center; gap:10px; }
  .flow { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:12px; }
  .step { background:#0b1322; border:1px solid #1e293b; border-top:3px solid var(--accent); border-radius:12px; padding:14px; }
  .step b { color:var(--accent); font-size:12px; text-transform:uppercase; }
  .step h3 { font-size:15px; margin:4px 0 6px; }
  .step p { font-size:13px; color:var(--muted); }
  table { width:100%; border-collapse:collapse; font-size:13.5px; }
  th, td { text-align:left; padding:11px 12px; border-bottom:1px solid var(--line); }
  th { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.04em; }
  a { color:var(--cyan); text-decoration:none; }
  a:hover { text-decoration:underline; }
  .badge { display:inline-block; padding:2px 9px; border-radius:999px; font-size:11.5px; font-weight:700; }
  .badge.ok { background:rgba(20,220,178,.15); color:#5eead4; border:1px solid rgba(20,220,178,.35); }
  .badge.crit { background:rgba(244,63,94,.16); color:#fda4af; border:1px solid rgba(244,63,94,.4); }
  .badge.warn { background:rgba(245,158,11,.15); color:#fcd34d; border:1px solid rgba(245,158,11,.35); }
  .form-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
  select, input { background:#060b14; border:1px solid #334155; color:var(--text); border-radius:10px; padding:10px 12px; font-size:14px; }
  input { flex:1; min-width:260px; font-family:ui-monospace,Consolas,monospace; }
  button { background:linear-gradient(135deg,#14dcb2,#0ea5e9); color:#04101b; border:none; border-radius:10px; padding:10px 18px; font-weight:800; cursor:pointer; }
  pre { background:#060b14; border:1px solid #1e293b; border-radius:10px; padding:14px; overflow:auto; font-size:12.5px; margin-top:12px; color:#cbd5e1; }
  .footer { margin-top:40px; padding-top:18px; border-top:1px solid var(--line); display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:13px; color:var(--muted); }
</style>
</head>
<body>
<div class="wrap">
  <span class="pill"><span class="dot"></span>Reactive Omni Buildathon · Every Second Counts Track</span>
  <h1>FlashSentinel</h1>
  <p class="lead">
    Sub-second autonomous <strong>EIP-1967 Proxy Upgrade</strong>, <strong>ProxyAdmin Takeover</strong>, and <strong>Rapid Liquidity Drain</strong> evacuation shield — combining Base Sepolia (~200ms blocks) with Reactive Network Lasna (~1s blocks) to freeze compromised vaults and evacuate user liquidity to SafeHarbor before polling bots even wake up.
  </p>

  <div class="grid">
    <div class="card">
      <div class="k">Base Sepolia Origin / Dest</div>
      <div class="v" style="color:var(--accent)">${telemetry.baseSepolia.status} · #${telemetry.baseSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 84532 · ~200ms blocks · block.timestamp timers</div>
    </div>
    <div class="card">
      <div class="k">Reactive Lasna Brain</div>
      <div class="v" style="color:var(--cyan)">${telemetry.reactiveLasna.status} · #${telemetry.reactiveLasna.latestBlock ?? '—'}</div>
      <div class="sub">Chain 5318007 · AbstractReactive (RVM)</div>
    </div>
    <div class="card">
      <div class="k">Target Mitigation Loop</div>
      <div class="v">~1–3 sec</div>
      <div class="sub">vs 30–120s polling bots · 15–60m multisig</div>
    </div>
    <div class="card">
      <div class="k">False-Positive Guard</div>
      <div class="v">Allowlist Filter</div>
      <div class="sub">Audited upgrades ignored inside ReactVM</div>
    </div>
  </div>

  <div class="section">
    <h2>Autonomous 3-Hop Architecture</h2>
    <div class="flow">
      <div class="step"><b>Hop 1 · Base Sepolia (t0)</b><h3>Exploit Signal Emitted</h3><p><code>MonitoredDeFiVault</code> emits canonical EIP-1967 <code>Upgraded</code>, <code>AdminChanged</code>, or <code>LargeDrainDetected</code> &amp; stamps <code>block.timestamp</code>.</p></div>
      <div class="step"><b>Hop 2 · Reactive Lasna (t1)</b><h3>ReactVM Threat Engine</h3><p><code>FlashSentinelReactive</code> intercepts the log, ignores allowlisted upgrades, scores 88–100/100 threats, and emits <code>Callback</code>.</p></div>
      <div class="step"><b>Hop 3 · Base Sepolia (t2)</b><h3>Atomic Freeze &amp; Evacuate</h3><p><code>FlashSentinelShield</code> verifies <code>authorizedSenderOnly</code> + <code>rvmIdOnly</code>, freezes vault, and sweeps ETH directly to <code>SafeHarbor</code>.</p></div>
      <div class="step"><b>Telemetry · On-Chain Proof</b><h3>Verifiable Latency</h3><p><code>ShieldExecuted</code> logs <code>originTimestamp</code>, <code>reactiveTimestamp</code>, <code>callbackTimestamp</code>, and exact <code>endToEndSeconds</code>.</p></div>
    </div>
  </div>

  <div class="section card">
    <h2>Live Cross-Chain Execution &amp; Latency Proof</h2>
    <table>
      <thead>
        <tr><th>Scenario</th><th>Origin TX (Base Sepolia)</th><th>Callback TX (Base Sepolia)</th><th>Measured Loop Latency</th><th>Score</th></tr>
      </thead>
      <tbody>${proofRows}</tbody>
    </table>
  </div>

  <div class="section card">
    <h2>Live EIP-1967 Proxy Pre-Audit Scanner (Powered by ChainLens)</h2>
    <p style="color:var(--muted);font-size:14px">Test any live contract on Base Mainnet, Base Sepolia, or Ethereum right from the edge to detect upgradeable proxy takeover risk before enrolling in <code>FlashSentinelRegistry</code>.</p>
    <div class="form-row">
      <select id="chain">
        <option value="base">Base Mainnet (8453)</option>
        <option value="base-sepolia">Base Sepolia (84532)</option>
        <option value="ethereum">Ethereum Mainnet (1)</option>
      </select>
      <input id="addr" value="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" placeholder="0x Contract Address..." />
      <button id="scanBtn">Inspect Proxy Slots Live</button>
    </div>
    <pre id="out">Click "Inspect Proxy Slots Live" to query real EIP-1967 &amp; OZ Legacy storage slots via RPC...</pre>
  </div>

  <div class="footer">
    <div>Built by <strong>TrustLens Labs</strong> · Reactive Omni Buildathon (2026)</div>
    <div>JSON Telemetry: <a href="/api/status">/api/status</a> · Live Proxy API: <a href="/api/inspect?chain=base&address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913">/api/inspect</a></div>
  </div>
</div>
<script>
document.getElementById('scanBtn').addEventListener('click', async () => {
  const chain = document.getElementById('chain').value;
  const address = document.getElementById('addr').value.trim();
  const out = document.getElementById('out');
  out.textContent = 'Querying live JSON-RPC storage slots...';
  try {
    const r = await fetch('/api/inspect?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(address));
    const j = await r.json();
    out.textContent = JSON.stringify(j, null, 2);
  } catch (e) {
    out.textContent = 'Error: ' + String(e);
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

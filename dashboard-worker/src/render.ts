import {
  BASE_EXPLORER,
  ENROLLMENT_NETWORKS,
  ETH_EXPLORER,
  LASNA_EXPLORER,
  type getNetworkTelemetry,
} from './rpc.ts';

type TelemetryResult = Awaited<ReturnType<typeof getNetworkTelemetry>>;

export function renderHtml({ status: telemetry, dynamicVaultIncidents }: TelemetryResult): string {
  const s = telemetry.liveOnChainState;
  const baseMitigated = s.shieldIncidentsMitigated;
  const ethereumMitigated = telemetry.ethSepolia.crossChainIncidents;
  const totalMitigated = baseMitigated === null || ethereumMitigated === null || dynamicVaultIncidents === null
    ? '—'
    : baseMitigated + ethereumMitigated + dynamicVaultIncidents;
  const xc = telemetry.proof.crossChainProof;
  const xExec = xc?.execution;
  const ds = telemetry.proof.dynamicSubscribeProof;
  const dsTx = ds?.transactions;
  const dynamicSeconds = dsTx ? dsTx.callbackTimestamp - dsTx.originTimestamp : NaN;
  const dynamicBlocks = dsTx ? dsTx.ethSepoliaEvacuationCallbackBlock - dsTx.vault2AttackBlock : NaN;

  const totalTxCount = telemetry.proof.scenarios.reduce((acc, sc) => acc + 2 + ('callbackTxHash' in sc && sc.callbackTxHash ? 1 : 0), 0)
    + (xExec?.originTxHash ? 1 : 0) + (xExec?.reactiveTxHash ? 1 : 0) + (xExec?.callbackTxHash ? 1 : 0)
    + (dsTx?.enrollVault2TxHash ? 1 : 0) + (dsTx?.lasnaDynamicSubscribeTxHash ? 1 : 0)
    + (dsTx?.vault2AttackTxHash ? 1 : 0) + (dsTx?.lasnaThreatDetectedTxHash ? 1 : 0)
    + (dsTx?.ethSepoliaEvacuationCallbackTxHash ? 1 : 0);

  const dynSubRow = dsTx?.enrollVault2TxHash
    ? `<tr style="background:rgba(56,189,248,0.06)">
        <td><span class="badge ok" style="margin-right:6px">DYNAMIC SUB</span><strong>Post-Deployment Vault #2 (<code>SYSTEM.subscribe()</code> in <code>react()</code> → Sweep)</strong></td>
        <td><a href="${ETH_EXPLORER}/tx/${dsTx.vault2AttackTxHash}" target="_blank" rel="noreferrer">${dsTx.vault2AttackTxHash.slice(0, 12)}…</a> <span class="sub">(Enroll: <a href="${ETH_EXPLORER}/tx/${dsTx.enrollVault2TxHash}" target="_blank" rel="noreferrer">${dsTx.enrollVault2TxHash.slice(0, 8)}…</a>)</span></td>
        <td><a href="${LASNA_EXPLORER}/tx/${dsTx.lasnaDynamicSubscribeTxHash}" target="_blank" rel="noreferrer">${dsTx.lasnaDynamicSubscribeTxHash.slice(0, 10)}…</a> / <a href="${LASNA_EXPLORER}/tx/${dsTx.lasnaThreatDetectedTxHash}" target="_blank" rel="noreferrer">${dsTx.lasnaThreatDetectedTxHash.slice(0, 10)}…</a></td>
        <td><a href="${ETH_EXPLORER}/tx/${dsTx.ethSepoliaEvacuationCallbackTxHash}" target="_blank" rel="noreferrer">${dsTx.ethSepoliaEvacuationCallbackTxHash.slice(0, 12)}…</a> <span class="sub">(Eth L1)</span></td>
        <td><strong>${(Number(dsTx.evacuatedWei) / 1e18).toFixed(4)} ETH swept</strong> · ${dynamicSeconds}s Origin → Callback (${dynamicBlocks} L1 blk · ${dsTx.lasnaEnrollmentAdminTxCount} Lasna admin TXs)</td>
        <td><span class="badge crit">100/100</span></td>
      </tr>`
    : '';

  const crossChainRow = dynSubRow + (xExec?.originTxHash
    ? `<tr style="background:rgba(0,245,212,0.06)">
        <td><span class="badge ok" style="margin-right:6px">3-CHAIN</span><strong>Base L2 (84532) Upgrade Signal → Eth L1 (11155111) Treasury Sweep</strong></td>
        <td><a href="${BASE_EXPLORER}/tx/${xExec.originTxHash}" target="_blank" rel="noreferrer">${xExec.originTxHash.slice(0, 12)}…</a> <span class="sub">(Base)</span></td>
        <td><a href="${LASNA_EXPLORER}/tx/${xExec.reactiveTxHash}" target="_blank" rel="noreferrer">${xExec.reactiveTxHash.slice(0, 12)}…</a></td>
        <td><a href="${ETH_EXPLORER}/tx/${xExec.callbackTxHash}" target="_blank" rel="noreferrer">${xExec.callbackTxHash.slice(0, 12)}…</a> <span class="sub">(Eth L1)</span></td>
        <td><strong>${(Number(xExec.evacuatedWei) / 1e18).toFixed(4)} ETH swept</strong> · <strong>${xExec.endToEndSeconds}s Origin → Callback</strong> (${(xExec.wallClockLatencyMs / 1000).toFixed(2)}s wall-clock)</td>
        <td><span class="badge crit">100/100</span></td>
      </tr>`
    : '');

  const proofRows = crossChainRow + telemetry.proof.scenarios
    .map((sc) => {
      const originLink = `${BASE_EXPLORER}/tx/${sc.originTxHash}`;
      const reactiveLink = sc.reactiveTxHash ? `${LASNA_EXPLORER}/tx/${sc.reactiveTxHash}` : null;
      const cbHash = 'callbackTxHash' in sc ? sc.callbackTxHash : null;
      const cbLink = cbHash ? `${BASE_EXPLORER}/tx/${cbHash}` : null;
      const callbackFiltered = 'callbackExpected' in sc && sc.callbackExpected === false;
      const e2e = 'endToEndSeconds' in sc ? sc.endToEndSeconds : null;
      const wallMs = 'wallClockLatencyMs' in sc ? sc.wallClockLatencyMs : null;
      const blkDelta = 'baseSepoliaBlockDelta' in sc ? sc.baseSepoliaBlockDelta : null;
      const score = 'threatScore' in sc ? sc.threatScore : null;
      return `<tr>
        <td><strong>${sc.label}</strong></td>
        <td><a href="${originLink}" target="_blank" rel="noreferrer">${sc.originTxHash.slice(0, 12)}…</a></td>
        <td>${reactiveLink ? `<a href="${reactiveLink}" target="_blank" rel="noreferrer">${sc.reactiveTxHash.slice(0, 12)}…</a>` : '—'}</td>
        <td>${cbLink ? `<a href="${cbLink}" target="_blank" rel="noreferrer">${cbHash!.slice(0, 12)}…</a>` : callbackFiltered ? '<span class="badge ok">Allowlisted</span>' : '<span class="badge warn">Unverified</span>'}</td>
        <td>${cbLink ? `<strong>${e2e == null ? 'Recorded' : `${e2e}s Origin → Callback`}</strong>${wallMs == null ? '' : ` · ${wallMs} ms wall`}${blkDelta == null ? '' : ` · ${blkDelta} blks`}` : callbackFiltered ? '<span class="badge ok">Filtered in react()</span>' : '—'}</td>
        <td>${score != null ? `<span class="badge ${score === 0 ? 'ok' : 'crit'}">${score}/100</span>` : '—'}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>FlashSentinel — Reactive Omni Verification Console</title>
<style>
  :root {
    --bg:#060a12; --surface:#0c1322; --line:#1b283f; --line-hi:#2a3e60;
    --teal:#00f5d4; --teal-soft:rgba(0,245,212,.11);
    --cyan:#38bdf8; --warn:#f59e0b; --crit:#ff4d6d; --text:#f1f5f9; --muted:#94a3b8;
    --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:var(--bg); color:var(--text); font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif; line-height:1.52; }
  .topbar { border-bottom:1px solid var(--line); background:rgba(6,10,18,.94); position:sticky; top:0; z-index:20; }
  .topbar-inner { max-width:1200px; margin:0 auto; padding:12px 20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; }
  .brand-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .logo { width:34px; height:34px; border-radius:9px; background:linear-gradient(135deg,#00f5d4,#0ea5e9); display:grid; place-items:center; font-weight:900; color:#04101b; font-size:14px; font-family:var(--mono); }
  .pill { display:inline-flex; align-items:center; gap:7px; padding:4px 11px; border-radius:999px; border:1px solid rgba(0,245,212,.38); background:var(--teal-soft); color:#7efce8; font-size:11px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; font-family:var(--mono); white-space:nowrap; }
  .dot { width:7px; height:7px; border-radius:50%; background:var(--teal); }
  .wrap { max-width:1200px; margin:0 auto; padding:22px 20px 64px; }
  h1 { font-size:clamp(26px,3.6vw,38px); line-height:1.14; margin:0 0 10px; letter-spacing:-.02em; font-weight:800; }
  .lead { color:#cbd5e1; font-size:15px; max-width:920px; }
  .note { color:var(--muted); font-size:12.5px; margin-top:8px; }
  .grid-4 { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:12px; margin:18px 0; }
  @media (max-width: 960px) { .grid-4 { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 540px) { .grid-4 { grid-template-columns:1fr; } }
  .card { background:var(--surface); border:1px solid var(--line); border-radius:12px; padding:18px; min-width:0; }
  .card.hl { border-color:rgba(0,245,212,.42); }
  .k { font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .v { font-size:20px; font-weight:800; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .sub { font-size:11.5px; color:#94a3b8; margin-top:4px; font-family:var(--mono); }
  .section { margin-top:18px; }
  h2 { font-size:17px; font-weight:800; margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; }
  .state-strip { display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:10px; margin-top:10px; }
  @media (max-width: 1080px) { .state-strip { grid-template-columns:repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 600px) { .state-strip { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
  .stat-mini { background:#080e1a; border:1px solid var(--line); border-radius:10px; padding:11px 12px; min-width:0; }
  .stat-mini .val { font-size:18px; font-weight:800; color:var(--teal); margin-top:3px; font-family:var(--mono); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .table-wrap { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th, td { text-align:left; padding:9px 10px; border-bottom:1px solid var(--line); vertical-align:middle; }
  th { color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap; }
  a { color:var(--cyan); text-decoration:none; }
  a:hover { text-decoration:underline; }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; font-family:var(--mono); white-space:nowrap; }
  .badge.ok { background:var(--teal-soft); color:#5eead4; border:1px solid rgba(0,245,212,.38); }
  .badge.crit { background:rgba(255,77,109,.15); color:#fda4af; border:1px solid rgba(255,77,109,.4); }
  .badge.warn { background:rgba(245,158,11,.15); color:#fcd34d; border:1px solid rgba(245,158,11,.35); }
  .proof-summary { margin-top:12px; padding:10px 12px; border-radius:9px; white-space:normal; }
  .proof-details { margin-top:10px; color:var(--muted); font-size:12px; }
  .proof-details summary { cursor:pointer; }
  .form-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
  .presets { display:flex; flex-wrap:wrap; gap:7px; margin-top:10px; }
  .chip { background:#0a111f; border:1px solid var(--line-hi); color:#cbd5e1; border-radius:999px; padding:5px 11px; font-size:11.5px; cursor:pointer; font-weight:600; white-space:nowrap; }
  .chip:hover { border-color:var(--teal); color:var(--teal); }
  select, input[type="text"] { background:#050911; border:1px solid var(--line-hi); color:var(--text); border-radius:9px; padding:9px 12px; font-size:13px; }
  input[type="text"] { flex:1; min-width:260px; font-family:var(--mono); }
  button, a.btn-link { display:inline-flex; align-items:center; gap:6px; background:linear-gradient(135deg,#00f5d4,#0ea5e9); color:#04101b; border:none; border-radius:9px; padding:8px 14px; font-weight:800; cursor:pointer; font-size:12.5px; text-decoration:none; white-space:nowrap; }
  button.secondary, a.btn-link.secondary { background:#0d1729; color:#99f6e4; border:1px solid rgba(0,245,212,.38); }
  button:disabled { opacity:.5; cursor:not-allowed; }
  pre { background:#050911; border:1px solid var(--line); border-radius:10px; padding:13px; overflow:auto; font-size:11.5px; margin-top:10px; color:#cbd5e1; max-height:340px; font-family:var(--mono); }
  .footer { margin-top:34px; padding-top:16px; border-top:1px solid var(--line); display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:12.5px; color:var(--muted); }
</style>
</head>
<body>
<div class="topbar">
  <div class="topbar-inner">
    <div class="brand-row">
      <div class="logo">FS</div>
      <strong style="font-size:17px;letter-spacing:-.02em">FlashSentinel</strong>
      <span class="pill"><span class="dot"></span>Reactive Omni · Base Sepolia · Lasna · Ethereum Sepolia</span>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="walletBtn" class="secondary">Connect MetaMask</button>
      <a href="https://github.com/duybao01/flashsentinel-reactive" target="_blank" rel="noreferrer" class="btn-link secondary">GitHub Repo</a>
      <a href="https://youtu.be/9ST2IjDw1gQ" target="_blank" rel="noreferrer" class="btn-link secondary">Demo Video</a>
      <a href="https://github.com/duybao01/flashsentinel-reactive/releases/download/v1.0.0/FlashSentinel_Demo_1080p.mp4" target="_blank" rel="noreferrer" class="btn-link secondary">1080p MP4</a>
    </div>
  </div>
</div>

<div class="wrap">
  <h1>Reactive Omni Cross-Chain Freeze &amp; Sweep Console</h1>
  <p class="lead">
    Subscribes to vault events dynamically inside <code>react()</code> via Reactive Omni (<code>0x8888...8888</code>) and dispatches authenticated freeze-and-sweep callbacks to <code>FlashSentinelShield</code> across Base Sepolia and Ethereum Sepolia.
  </p>
  <p class="note">
    Testnet scope: <code>MonitoredDeFiVault</code> is an EIP-1967 storage/event harness (no <code>delegatecall</code> proxy fallback) and <code>triggerRapidDrain</code> emits an owner-triggered signal. Asynchronous callbacks cannot stop atomic same-transaction drains.
  </p>

  <div class="grid-4">
    <div class="card">
      <div class="k">Base Sepolia (Origin / L2)</div>
      <div class="v" style="color:var(--teal)">${telemetry.baseSepolia.status} · #${telemetry.baseSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 84532 · 3/3 Sourcify exact</div>
    </div>
    <div class="card">
      <div class="k">Reactive Lasna Omni</div>
      <div class="v" style="color:var(--cyan)">${telemetry.reactiveLasna.status} · #${telemetry.reactiveLasna.latestBlock ?? '—'}</div>
      <div class="sub">Chain 5318007 · Reactscan (no Sourcify)</div>
    </div>
    <div class="card hl">
      <div class="k">Ethereum Sepolia (L1 Dest)</div>
      <div class="v" style="color:#a78bfa">${telemetry.ethSepolia.status} · #${telemetry.ethSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 11155111 · 5/5 Sourcify · ${telemetry.ethSepolia.l1TreasuryFrozen === null ? 'UNAVAILABLE' : telemetry.ethSepolia.l1TreasuryFrozen ? 'FROZEN' : 'ACTIVE'}</div>
    </div>
    <div class="card">
      <div class="k">Measured Testnet Runs</div>
      <div class="v" style="color:var(--teal)">1s–2s L2 · 10s L2→L1</div>
      <div class="sub">${totalTxCount} receipts · 3/3 cooldowns = 5s</div>
    </div>
  </div>

  <div class="section card">
    <h2>
      <span>Live On-Chain Contract State</span>
      <span class="badge ${s.verifiedViaLiveRpc ? 'ok' : 'warn'}">${s.verifiedViaLiveRpc ? 'LIVE 3-CHAIN RPC' : 'RPC PARTIAL'}</span>
    </h2>
    <div class="state-strip">
      <div class="stat-mini"><div class="k">Lasna evaluatedLogs</div><div class="val">${s.reactiveEvaluatedLogs ?? '—'}</div><div class="sub">FlashSentinelReactive</div></div>
      <div class="stat-mini"><div class="k">Callbacks Requested</div><div class="val">${s.reactiveCallbacksRequested ?? '—'}</div><div class="sub">requestCallbackV_1_0</div></div>
      <div class="stat-mini"><div class="k">Allowlisted Ignored</div><div class="val">${s.reactiveBenignIgnored ?? '—'}</div><div class="sub">Allowlist filter</div></div>
      <div class="stat-mini"><div class="k">Total Shield Incidents</div><div class="val">${totalMitigated}</div><div class="sub">Base ${baseMitigated ?? '—'} · L1 ${ethereumMitigated ?? '—'} · Dyn ${dynamicVaultIncidents ?? '—'}</div></div>
      <div class="stat-mini"><div class="k">Base Vault State</div><div class="val" style="color:${s.vaultCurrentlyFrozen ? '#ff4d6d' : '#00f5d4'}">${s.vaultCurrentlyFrozen === null ? '—' : s.vaultCurrentlyFrozen ? 'FROZEN' : 'ACTIVE'}</div><div class="sub">MonitoredDeFiVault</div></div>
      <div class="stat-mini"><div class="k">L1 SafeHarbor Balance</div><div class="val">${telemetry.ethSepolia.l1SafeHarborBalanceWei ? (Number(telemetry.ethSepolia.l1SafeHarborBalanceWei) / 1e18).toFixed(4) + ' ETH' : '—'}</div><div class="sub">Ethereum Sepolia</div></div>
    </div>
    <p class="note">Base Shield records 4 incidents because the cross-chain Base origin upgrade trigger also matched the Base L2 sentinel (4th record shares the cross-chain incidentId and sweeps 0 wei).</p>
  </div>

  <div class="section card">
    <h2>
      <span>Verified Multi-Chain Receipt Ledger (${totalTxCount} TXs)</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="verifyProofsBtn" class="secondary">Verify All ${totalTxCount} Receipts Live</button>
        <button id="exportBundleBtn" class="secondary">Export Proof JSON</button>
      </div>
    </h2>
    <p id="exportBundleStatus" role="status" class="sub"></p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Scenario</th><th>Origin TX</th><th>Reactive TX (Lasna)</th><th>Callback TX (Dest)</th><th>Measured Impact &amp; Latency</th><th>Score</th></tr>
        </thead>
        <tbody>${proofRows}</tbody>
      </table>
    </div>
    <div id="proofVerifySummary" role="status"></div>
    <details id="proofVerifyDetails" class="proof-details" hidden>
      <summary>Raw verification JSON</summary>
      <pre id="proofVerifyOut"></pre>
    </details>
  </div>

  <div class="section card">
    <h2>
      <span>Live EVM Storage Ledger (<code>getIncident()</code>)</span>
      <button id="reloadIncidentsBtn" class="secondary">Reload EVM Storage</button>
    </h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Network</th><th>Threat Signal</th><th>Score</th><th>On-Chain Latency</th><th>Evacuated (wei)</th><th>Incident ID &amp; Evidence</th></tr></thead>
        <tbody id="evmIncidentsBody"><tr><td colspan="6" style="color:var(--muted)">Reading FlashSentinelShield EVM storage…</td></tr></tbody>
      </table>
    </div>
  </div>

  <div class="section card">
    <h2>Deployed Contracts (11 Live · 8/8 Base &amp; Ethereum Sourcify exact_match)</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Contract</th><th>Network</th><th>Address &amp; Verification</th></tr></thead>
        <tbody>
          <tr><td><strong>MonitoredDeFiVault</strong> (Origin Harness)</td><td>Base Sepolia (84532)</td><td><a href="${BASE_EXPLORER}/address/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.MonitoredDeFiVault}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>FlashSentinelRegistry</strong> (Policy Hub)</td><td>Base Sepolia (84532)</td><td><a href="${BASE_EXPLORER}/address/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelRegistry}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>FlashSentinelShield</strong> (L2 Callback)</td><td>Base Sepolia (84532)</td><td><a href="${BASE_EXPLORER}/address/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>FlashSentinelReactive</strong> (L2→L2)</td><td>Reactive Lasna (5318007)</td><td><a href="${LASNA_EXPLORER}/address/${telemetry.proof.contracts.FlashSentinelReactive}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelReactive}</code></a> · <span class="badge warn">Reactscan (no Sourcify)</span></td></tr>
          <tr><td><strong>CrossChainReactive</strong> (Base → Eth L1)</td><td>Reactive Lasna (5318007)</td><td><a href="${LASNA_EXPLORER}/address/${xc.contracts.LasnaCrossChainReactive}" target="_blank" rel="noreferrer"><code>${xc.contracts.LasnaCrossChainReactive}</code></a> · <span class="badge warn">Reactscan (no Sourcify)</span></td></tr>
          <tr><td><strong>L1 Companion Treasury Vault</strong></td><td>Eth Sepolia (11155111)</td><td><a href="${ETH_EXPLORER}/address/${xc.contracts.EthSepoliaTreasuryVault}" target="_blank" rel="noreferrer"><code>${xc.contracts.EthSepoliaTreasuryVault}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaTreasuryVault}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>L1 FlashSentinelRegistry</strong></td><td>Eth Sepolia (11155111)</td><td><a href="${ETH_EXPLORER}/address/${xc.contracts.EthSepoliaRegistry}" target="_blank" rel="noreferrer"><code>${xc.contracts.EthSepoliaRegistry}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaRegistry}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>L1 FlashSentinelShield</strong></td><td>Eth Sepolia (11155111)</td><td><a href="${ETH_EXPLORER}/address/${xc.contracts.EthSepoliaShield}" target="_blank" rel="noreferrer"><code>${xc.contracts.EthSepoliaShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaShield}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>DynamicReactive</strong> (Runtime Subscribe)</td><td>Reactive Lasna (5318007)</td><td><a href="${LASNA_EXPLORER}/address/${ds.contracts.LasnaDynamicReactive}" target="_blank" rel="noreferrer"><code>${ds.contracts.LasnaDynamicReactive}</code></a> · <span class="badge warn">Reactscan (no Sourcify)</span></td></tr>
          <tr><td><strong>DynamicShield</strong> (Vault #2 Callback)</td><td>Eth Sepolia (11155111)</td><td><a href="${ETH_EXPLORER}/address/${ds.contracts.EthSepoliaDynamicShield}" target="_blank" rel="noreferrer"><code>${ds.contracts.EthSepoliaDynamicShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${ds.contracts.EthSepoliaDynamicShield}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>Post-Deployment Vault #2</strong></td><td>Eth Sepolia (11155111)</td><td><a href="${ETH_EXPLORER}/address/${ds.contracts.EthSepoliaVault2}" target="_blank" rel="noreferrer"><code>${ds.contracts.EthSepoliaVault2}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${ds.contracts.EthSepoliaVault2}" target="_blank" rel="noreferrer">Sourcify exact</a></td></tr>
          <tr><td><strong>Configured Testnet SafeHarbor EOA</strong></td><td>Base + Eth Sepolia</td><td><a href="${ETH_EXPLORER}/address/${telemetry.proof.safeHarbor}" target="_blank" rel="noreferrer"><code>${telemetry.proof.safeHarbor}</code></a></td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <div class="section card">
    <h2>
      <span>Base Mainnet EIP-1967 Slot Inspection (Read-Only)</span>
      <button id="reloadRadarBtn" class="secondary">Rescan Base Mainnet</button>
    </h2>
    <div id="mainnetRadarSummary" role="status"></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Protocol (Base Mainnet 8453)</th><th>Detected Slot</th><th>Implementation Slot</th><th>Slot Status</th><th>Suggested Event Filter</th><th>Action</th></tr></thead>
        <tbody id="mainnetRadarBody"><tr><td colspan="6" style="color:var(--muted)">Querying Base Mainnet EIP-1967 / OZ storage slots…</td></tr></tbody>
      </table>
    </div>
  </div>

  <div class="section card">
    <h2>Multi-Chain EIP-1967 Slot Inspector &amp; Testnet Registry Enroller</h2>
    <p class="note" style="margin-top:0">Inspect live EIP-1967 / Beacon / OZ storage slots. For testnet enrollment, enter your own SafeHarbor address explicitly — no default wallet is prefilled.</p>
    <div class="presets">
      <button class="chip" data-chain="base" data-addr="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913">Base Mainnet USDC</button>
      <button class="chip" data-chain="base-sepolia" data-addr="${telemetry.proof.contracts.MonitoredDeFiVault}">Base Sepolia Vault Harness</button>
      <button class="chip" data-chain="eth-sepolia" data-addr="${xc.contracts.EthSepoliaTreasuryVault}">Eth Sepolia L1 Vault Harness</button>
      <button class="chip" data-chain="ethereum" data-addr="0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48">Ethereum Mainnet USDC</button>
    </div>
    <div class="form-row">
      <select id="chain">
        <option value="base">Base Mainnet (8453)</option>
        <option value="base-sepolia">Base Sepolia (84532)</option>
        <option value="eth-sepolia">Ethereum Sepolia (11155111)</option>
        <option value="ethereum">Ethereum Mainnet (1)</option>
      </select>
      <input type="text" id="addr" value="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" placeholder="0x Vault / Contract Address..." />
    </div>
    <div class="form-row">
      <input type="text" id="safeHarbor" value="" placeholder="0x Your SafeHarbor Address (required for testnet enrollment calldata)" />
      <button id="scanBtn">Inspect Slots</button>
      <button id="enrollBtn" class="secondary" disabled>Enroll via MetaMask</button>
    </div>
    <p id="enrollNotice" class="sub" style="margin-top:8px" role="status">Read-only inspection. Live enrollment is testnet-only (Base Sepolia and Ethereum Sepolia) and requires your own SafeHarbor address.</p>
    <pre id="out">Click "Inspect Slots" to query live EIP-1967 / Beacon / OZ storage slots...</pre>
  </div>

  <div class="footer">
    <div>FlashSentinel · MIT License · <a href="https://github.com/duybao01/flashsentinel-reactive/blob/main/docs/integration.md" target="_blank" rel="noreferrer">Integration Guide</a></div>
    <div>API: <a href="/api/status">/api/status</a> · <a href="/api/verify-proofs">/api/verify-proofs</a> · <a href="/api/incidents">/api/incidents</a> · <a href="/api/mainnet-radar">/api/mainnet-radar</a></div>
  </div>
</div>
<script>
let lastInspect = null;
let scanRequest = 0;
let enrolling = false;
const ENROLLMENT_NETWORKS = ${JSON.stringify(ENROLLMENT_NETWORKS)};
const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;
const ZERO_ADDR_RE = /^0x0{40}$/i;
const chainSelect = document.getElementById('chain');
const addressInput = document.getElementById('addr');
const safeHarborInput = document.getElementById('safeHarbor');
const enrollBtn = document.getElementById('enrollBtn');
const out = document.getElementById('out');

function validSafeHarborInput() {
  const val = safeHarborInput.value.trim();
  return ADDRESS_RE.test(val) && !ZERO_ADDR_RE.test(val) ? val : '';
}

function updateEnrollment() {
  const network = ENROLLMENT_NETWORKS[chainSelect.value];
  const harbor = validSafeHarborInput();
  const policy = lastInspect?.recommendedPolicy;
  const harborMatches = Boolean(harbor && policy?.safeHarbor && policy.safeHarbor.toLowerCase() === harbor.toLowerCase());
  enrollBtn.disabled = enrolling || !network || !harborMatches || !policy?.enrollVaultCalldata;
  document.getElementById('enrollNotice').textContent = !network
    ? 'Read-only inspection. Live enrollment is testnet-only (Base Sepolia and Ethereum Sepolia).'
    : !harbor
      ? 'Testnet (' + network.label + '): enter your own nonzero SafeHarbor address, then click Inspect Slots.'
      : harborMatches && policy?.enrollVaultCalldata
        ? 'Ready on ' + network.label + ' with SafeHarbor ' + policy.safeHarbor + '. Vault or vault owner() consent is enforced on-chain.'
        : 'Click Inspect Slots to generate enrollVault() calldata for your SafeHarbor address on ' + network.label + '.';
}

function resetInspection() {
  scanRequest += 1;
  lastInspect = null;
  updateEnrollment();
  out.textContent = 'Click "Inspect Slots" to query the selected address.';
}

chainSelect.addEventListener('change', resetInspection);
addressInput.addEventListener('input', resetInspection);
safeHarborInput.addEventListener('input', resetInspection);
updateEnrollment();

async function readApiJson(response) {
  const data = await response.json();
  if (!response.ok || data.error) {
    throw new Error(new URL(response.url).pathname + ': ' + (data.error || 'HTTP ' + response.status));
  }
  return data;
}

document.getElementById('exportBundleBtn').addEventListener('click', async ({ currentTarget: button }) => {
  const feedback = document.getElementById('exportBundleStatus');
  button.disabled = true;
  feedback.textContent = 'Collecting live proof bundle…';
  try {
    const [status, proofs, incidents, radarResponse] = await Promise.all([
      fetch('/api/status').then(readApiJson),
      fetch('/api/verify-proofs').then(readApiJson),
      fetch('/api/incidents').then(readApiJson),
      fetch('/api/mainnet-radar'),
    ]);
    const mainnetRadar = { ...await readApiJson(radarResponse), cache: radarResponse.headers.get('X-Radar-Cache') };
    const blob = new Blob([JSON.stringify({ status, proofs, incidents, mainnetRadar }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'flashsentinel-proof-bundle.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    feedback.textContent = 'Proof bundle download started.';
  } catch (error) {
    feedback.textContent = 'Export failed: ' + error.message;
  } finally {
    button.disabled = false;
  }
});

document.querySelectorAll('.chip[data-addr]').forEach((btn) => {
  btn.addEventListener('click', () => {
    chainSelect.value = btn.getAttribute('data-chain');
    addressInput.value = btn.getAttribute('data-addr');
    document.getElementById('scanBtn').click();
  });
});

document.getElementById('scanBtn').addEventListener('click', async () => {
  resetInspection();
  const request = scanRequest;
  const chain = chainSelect.value;
  const address = addressInput.value.trim();
  const safeHarbor = safeHarborInput.value.trim();
  out.textContent = 'Querying live JSON-RPC EIP-1967 / Beacon / OZ storage slots…';
  try {
    const params = new URLSearchParams({ chain, address });
    if (safeHarbor) params.set('safeHarbor', safeHarbor);
    const r = await fetch('/api/inspect?' + params.toString());
    const j = await readApiJson(r);
    if (request !== scanRequest) return;
    lastInspect = j;
    updateEnrollment();
    out.textContent = JSON.stringify(j, null, 2);
  } catch (e) {
    if (request === scanRequest) out.textContent = 'Inspection error: ' + e.message;
  }
});

document.getElementById('verifyProofsBtn').addEventListener('click', async ({ currentTarget: button }) => {
  const status = document.getElementById('proofVerifySummary');
  const details = document.getElementById('proofVerifyDetails');
  const pre = document.getElementById('proofVerifyOut');
  button.disabled = true;
  details.hidden = true;
  details.open = false;
  status.className = 'badge warn proof-summary';
  status.textContent = 'Checking receipts on Base Sepolia, Reactive Lasna and Ethereum Sepolia…';
  try {
    const data = await readApiJson(await fetch('/api/verify-proofs'));
    const networks = new Set(data.receipts.filter((receipt) => receipt.confirmed).map((receipt) => receipt.network)).size;
    status.className = 'badge proof-summary ' + (data.allConfirmed ? 'ok' : 'warn');
    status.textContent = data.confirmedCount + '/' + data.totalChecked + ' CONFIRMED · ' + networks + ' networks';
    pre.textContent = JSON.stringify(data, null, 2);
    details.hidden = false;
  } catch (e) {
    status.textContent = 'Verification error: ' + e.message;
  } finally {
    button.disabled = false;
  }
});

async function loadEvmIncidents() {
  const tb = document.getElementById('evmIncidentsBody');
  tb.innerHTML = '<tr><td colspan="6" style="color:#94a3b8">Reading incident storage from Base, Ethereum Cross-Chain, and Dynamic Vault Shields…</td></tr>';
  try {
    const response = await fetch('/api/incidents');
    const d = await response.json();
    if (!response.ok) throw new Error(d.error || 'Incident request failed');
    tb.innerHTML = d.incidents.map((inc) =>
      '<tr>' +
        '<td><span class="badge ' + (inc.network.includes('11155111') ? 'ok' : 'warn') + '">' + inc.network + '</span></td>' +
        '<td><strong>' + inc.threatLabel + '</strong>' + (inc.note ? '<div class="sub">' + inc.note + '</div>' : '') + '</td>' +
        '<td><span class="badge crit">' + inc.threatScore + '/100</span></td>' +
        '<td>' + (inc.originToCallbackSeconds == null ? '' :
          '<strong style="color:#00f5d4">' + inc.originToCallbackSeconds + 's</strong> <span class="sub">' + inc.originToCallbackBasis + '</span><br>') +
          '<strong style="color:#00f5d4">' + inc.endToEndSeconds + 's</strong> <span class="sub">' + inc.latencyBasis + '</span></td>' +
        '<td><code>' + inc.evacuatedWei + ' wei</code></td>' +
        '<td><code>' + inc.incidentId.slice(0, 14) + '…</code> · <code>' + inc.evidenceHash.slice(0, 12) + '…</code></td>' +
      '</tr>'
    ).join('');
    for (const [shieldLabel, error] of [
      ['Ethereum Sepolia Cross-Chain Shield', d.ethereumSepoliaError],
      ['Ethereum Sepolia Dynamic Vault Shield', d.ethereumSepoliaDynamicError],
    ]) {
      if (!error) continue;
      const status = tb.insertRow().insertCell();
      status.colSpan = 6;
      status.textContent = shieldLabel + ' incident RPC error: ' + error;
    }
  } catch (e) {
    tb.innerHTML = '<tr><td colspan="6"></td></tr>';
    tb.querySelector('td').textContent = 'RPC Error: ' + String(e);
  }
}
document.getElementById('reloadIncidentsBtn').addEventListener('click', loadEvmIncidents);
loadEvmIncidents();

async function loadMainnetRadar() {
  const tb = document.getElementById('mainnetRadarBody');
  const status = document.getElementById('mainnetRadarSummary');
  const button = document.getElementById('reloadRadarBtn');
  button.disabled = true;
  status.className = 'badge warn proof-summary';
  status.textContent = 'Checking Base Mainnet proxy slots…';
  try {
    const response = await fetch('/api/mainnet-radar', { cache: 'no-store' });
    const d = await readApiJson(response);
    const total = d.protocols.length;
    const verified = d.protocols.filter((p) => !p.rpcError && p.upgradeable !== null).length;
    const cache = response.headers.get('X-Radar-Cache');
    status.className = 'badge proof-summary ' + (verified === total && total > 0 ? 'ok' : 'warn');
    status.textContent = verified + '/' + total + ' verified · ' + d.upgradeableCount + '/' + total +
      ' proxy slot populated · X-Radar-Cache ' + (cache ?? 'unavailable');
    tb.innerHTML = d.protocols.map((p) =>
      '<tr>' +
        '<td><strong>' + p.name + '</strong> <span class="sub">(' + p.category + ')</span></td>' +
        '<td><span class="badge ' + (p.upgradeable === false ? 'ok' : 'warn') + '">' + p.proxyStandard + '</span></td>' +
        '<td><code>' + (p.implementation ? p.implementation.slice(0, 10) + '…' + p.implementation.slice(-6) : '—') + '</code></td>' +
        '<td><span class="badge ' + (p.upgradeable === null ? 'warn' : p.upgradeable ? 'warn' : 'ok') + '">' + (p.slotStatus ?? '—') + '</span></td>' +
        '<td style="font-size:12px;color:#cbd5e1">' + (p.recommendedShield ?? 'RPC verification unavailable') + '</td>' +
        '<td>' + (p.upgradeable === null ? '—' : '<button class="chip" data-radar-address="' + p.address + '">Inspect</button>') + '</td>' +
      '</tr>'
    ).join('');
  } catch (e) {
    status.textContent = 'Radar RPC error: ' + e.message;
    tb.replaceChildren();
  } finally {
    button.disabled = false;
  }
}
document.getElementById('mainnetRadarBody').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-radar-address]');
  if (!button) return;
  chainSelect.value = 'base';
  addressInput.value = button.dataset.radarAddress;
  document.getElementById('scanBtn').click();
  out.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.getElementById('reloadRadarBtn').addEventListener('click', loadMainnetRadar);
loadMainnetRadar();

async function connectWallet() {
  if (!window.ethereum) throw new Error('MetaMask / EIP-1193 wallet not detected.');
  const [account] = await window.ethereum.request({ method: 'eth_requestAccounts' });
  if (!account) throw new Error('Wallet did not provide an account.');
  document.getElementById('walletBtn').textContent = 'Connected: ' + account.slice(0, 6) + '…' + account.slice(-4);
  return account;
}
document.getElementById('walletBtn').addEventListener('click', () => connectWallet().catch((e) => alert(String(e.message || e))));
enrollBtn.addEventListener('click', async () => {
  const network = ENROLLMENT_NETWORKS[chainSelect.value];
  const harbor = validSafeHarborInput();
  const policy = lastInspect?.recommendedPolicy;
  if (enrolling || !network || !harbor || !policy?.enrollVaultCalldata ||
      policy.registryAddress !== network.registry ||
      policy.safeHarbor?.toLowerCase() !== harbor.toLowerCase()) return;
  const request = scanRequest;
  enrolling = true;
  updateEnrollment();
  try {
    const from = await connectWallet();
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: network.chainId }] });
    const chainId = await window.ethereum.request({ method: 'eth_chainId' });
    if (chainId !== network.chainId) throw new Error('Switch your wallet to ' + network.label + ' to enroll.');
    if (request !== scanRequest) throw new Error('Inspection changed. Re-run Inspect Slots before enrolling.');
    const txHash = await window.ethereum.request({
      method: 'eth_sendTransaction',
      params: [{ from, to: network.registry, data: policy.enrollVaultCalldata }],
    });
    out.textContent = 'Enrollment transaction broadcast on ' + network.label + '.\\nTX: ' + network.explorer + txHash;
  } catch (e) {
    out.textContent = 'Enrollment failed: ' + e.message;
  } finally {
    enrolling = false;
    updateEnrollment();
  }
});
</script>
</body>
</html>`;
}

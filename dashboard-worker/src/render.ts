import {
  BASE_EXPLORER,
  ENROLLMENT_NETWORKS,
  ETH_EXPLORER,
  LASNA_EXPLORER,
  type getNetworkTelemetry,
} from './rpc.ts';

type TelemetryResult = Awaited<ReturnType<typeof getNetworkTelemetry>>;

const COPY_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M3 11H2.5A1.5 1.5 0 0 1 1 9.5v-7A1.5 1.5 0 0 1 2.5 1h7A1.5 1.5 0 0 1 11 2.5V3" stroke="currentColor" stroke-width="1.4"/></svg>`;
const ADAPTER_URL = 'https://github.com/duybao01/flashsentinel-reactive/blob/main/examples/ERC4626FlashSentinelVault.sol';
const GUARD_URL = 'https://github.com/duybao01/flashsentinel-reactive/blob/main/contracts/interfaces/IFlashSentinelGuard.sol';

function copyBtn(value: string, label = 'Copy'): string {
  return `<button type="button" class="copy-ico" data-copy="${value}" title="${label}" aria-label="${label}">${COPY_SVG}</button>`;
}

function safeShortHash(hash: string | null | undefined, head = 10, tail = 6): string {
  if (typeof hash !== 'string' || !hash) return 'pending';
  return hash.length > head + tail + 2 ? `${hash.slice(0, head)}…${hash.slice(-tail)}` : hash;
}

function proofTxLink(explorer: string, hash: string | null | undefined, head = 10, tail = 6): string {
  if (typeof hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(hash)) {
    return '<span class="muted">pending</span>';
  }
  const short = safeShortHash(hash, head, tail);
  return `<span class="hash-cell"><a class="mono-link" href="${explorer}/tx/${hash}" target="_blank" rel="noreferrer">${short}</a>${copyBtn(hash, `Copy ${short}`)}</span>`;
}

function addrLink(explorer: string, addr: string | null | undefined, full = false): string {
  if (typeof addr !== 'string' || !/^0x[0-9a-f]{40}$/i.test(addr)) {
    return '<span class="muted">pending</span>';
  }
  const display = full ? addr : safeShortHash(addr, 10, 6);
  return `<span class="hash-cell"><a class="mono-link" href="${explorer}/address/${addr}" target="_blank" rel="noreferrer">${display}</a>${copyBtn(addr, `Copy ${addr}`)}</span>`;
}

function fmtEth(wei: string | null | undefined): string {
  if (!wei) return '—';
  const num = Number(wei) / 1e18;
  return Number.isFinite(num) ? `${num.toFixed(4)} ETH` : '—';
}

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
  const cooldownSecs = telemetry.proof.cooldownHardening?.cooldownSeconds ?? 5;

  const baseLatencies = telemetry.proof.scenarios
    .map((sc) => ('endToEndSeconds' in sc && typeof sc.endToEndSeconds === 'number' ? sc.endToEndSeconds : null))
    .filter((v): v is number => v !== null);
  const minBaseSec = baseLatencies.length ? Math.min(...baseLatencies) : 1;
  const maxBaseSec = baseLatencies.length ? Math.max(...baseLatencies) : 2;
  const crossSec = xExec?.endToEndSeconds ?? 10;
  const crossLasnaDelta = xExec ? xExec.callbackTimestamp - xExec.reactiveTimestamp : 11;

  const knownCompatibleVaults = [
    telemetry.proof.contracts.MonitoredDeFiVault,
    xc?.contracts?.EthSepoliaTreasuryVault,
    ds?.contracts?.EthSepoliaVault2,
  ].filter((v): v is string => typeof v === 'string' && /^0x[0-9a-f]{40}$/i.test(v))
    .map((v) => v.toLowerCase());

  const totalTxCount = telemetry.proof.scenarios.reduce((acc, sc) => acc + 2 + ('callbackTxHash' in sc && sc.callbackTxHash ? 1 : 0), 0)
    + (xExec?.originTxHash ? 1 : 0) + (xExec?.reactiveTxHash ? 1 : 0) + (xExec?.callbackTxHash ? 1 : 0)
    + (dsTx?.enrollVault2TxHash ? 1 : 0) + (dsTx?.lasnaDynamicSubscribeTxHash ? 1 : 0)
    + (dsTx?.vault2AttackTxHash ? 1 : 0) + (dsTx?.lasnaThreatDetectedTxHash ? 1 : 0)
    + (dsTx?.ethSepoliaEvacuationCallbackTxHash ? 1 : 0);

  const dynSubRow = dsTx?.enrollVault2TxHash
    ? `<tr class="row-cyan">
        <td>
          <div class="row-title"><span class="badge cyan">DYNAMIC SUB</span><strong>Post-Deployment Vault #2</strong></div>
          <div class="sub"><code>SYSTEM.subscribe()</code> inside <code>react()</code> → Sweep</div>
        </td>
        <td>
          ${proofTxLink(ETH_EXPLORER, dsTx.vault2AttackTxHash)}
          <div class="sub">Enroll: ${proofTxLink(ETH_EXPLORER, dsTx.enrollVault2TxHash)}</div>
        </td>
        <td>
          <div>${proofTxLink(LASNA_EXPLORER, dsTx.lasnaDynamicSubscribeTxHash)} <span class="sub">(Sub)</span></div>
          <div>${proofTxLink(LASNA_EXPLORER, dsTx.lasnaThreatDetectedTxHash)} <span class="sub">(Detect)</span></div>
        </td>
        <td>${proofTxLink(ETH_EXPLORER, dsTx.ethSepoliaEvacuationCallbackTxHash)} <span class="sub">Eth L1</span></td>
        <td class="mono-cell">
          <div><strong class="txt-emerald">${fmtEth(dsTx.evacuatedWei)} swept</strong> · <strong>${dynamicSeconds}s</strong> <span class="sub">Origin → Callback</span></div>
          <div class="sub">${dynamicBlocks} L1 blk · ${dsTx.lasnaSystemSubscribeCount}× subscribe · ${dsTx.lasnaEnrollmentAdminTxCount} admin TXs</div>
        </td>
        <td><span class="badge crit">100/100</span></td>
      </tr>`
    : '';

  const crossChainRow = dynSubRow + (xExec?.originTxHash
    ? `<tr class="row-emerald">
        <td>
          <div class="row-title"><span class="badge ok">3-CHAIN L2→L1</span><strong>Base L2 Upgrade → Eth L1 Treasury Sweep</strong></div>
          <div class="sub">Base Sepolia (84532) → Lasna (5318007) → Eth Sepolia (11155111)</div>
        </td>
        <td>${proofTxLink(BASE_EXPLORER, xExec.originTxHash)} <span class="sub">Base L2</span></td>
        <td>${proofTxLink(LASNA_EXPLORER, xExec.reactiveTxHash)}</td>
        <td>${proofTxLink(ETH_EXPLORER, xExec.callbackTxHash)} <span class="sub">Eth L1</span></td>
        <td class="mono-cell">
          <div><strong class="txt-emerald">${fmtEth(xExec.evacuatedWei)} swept</strong> · <strong>${xExec.endToEndSeconds}s</strong> <span class="sub">Origin → Callback</span></div>
          <div class="sub">${crossLasnaDelta}s Lasna → Callback (1s clock skew) · ${(xExec.wallClockLatencyMs / 1000).toFixed(2)}s wall</div>
        </td>
        <td><span class="badge crit">100/100</span></td>
      </tr>`
    : '');

  const proofRows = crossChainRow + telemetry.proof.scenarios
    .map((sc) => {
      const cbHash = 'callbackTxHash' in sc ? sc.callbackTxHash : null;
      const callbackFiltered = 'callbackExpected' in sc && sc.callbackExpected === false;
      const e2e = 'endToEndSeconds' in sc ? sc.endToEndSeconds : null;
      const wallMs = 'wallClockLatencyMs' in sc ? sc.wallClockLatencyMs : null;
      const blkDelta = 'baseSepoliaBlockDelta' in sc ? sc.baseSepoliaBlockDelta : null;
      const score = 'threatScore' in sc ? sc.threatScore : null;
      const evacuated = 'evacuatedWei' in sc ? sc.evacuatedWei : null;
      return `<tr>
        <td><strong>${sc.label}</strong></td>
        <td>${proofTxLink(BASE_EXPLORER, sc.originTxHash)}</td>
        <td>${proofTxLink(LASNA_EXPLORER, sc.reactiveTxHash)}</td>
        <td>${cbHash ? proofTxLink(BASE_EXPLORER, cbHash) : callbackFiltered ? '<span class="badge ok">0 Callbacks</span>' : '<span class="badge warn">Unverified</span>'}</td>
        <td class="mono-cell">${cbHash
          ? `<div>${evacuated ? `<strong class="txt-emerald">${fmtEth(evacuated)}</strong> · ` : ''}<strong>${e2e == null ? 'Recorded' : `${e2e}s`}</strong> <span class="sub">Origin → Callback</span></div><div class="sub">${blkDelta == null ? '' : `${blkDelta} Base blks`}${wallMs == null ? '' : ` · ${wallMs} ms wall`}</div>`
          : callbackFiltered
            ? '<span class="badge ok">BenignUpgradeIgnored · 0 FP</span>'
            : '<span class="muted">—</span>'}</td>
        <td>${score != null ? `<span class="badge ${score === 0 ? 'ok' : 'crit'}">${score}/100</span>` : callbackFiltered ? '<span class="badge ok">0/100</span>' : '<span class="muted">—</span>'}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>FlashSentinel — Reactive Omni Verification Console</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2311151E' stroke='%2310B981' stroke-width='2'/%3E%3Cpath d='M18 5 8 18h7l-1 9 10-13h-7z' fill='%2310B981'/%3E%3C/svg%3E" />
<style>
  :root {
    --bg: #090B10;
    --surface: #11151E;
    --surface-2: #0D1119;
    --surface-hover: #161C28;
    --border: #1F2633;
    --border-hi: #2E384B;
    --text: #F3F5F9;
    --text-2: #C5CEDE;
    --muted: #8E9AAF;
    --emerald: #10B981;
    --emerald-soft: rgba(16, 185, 129, 0.12);
    --emerald-line: rgba(16, 185, 129, 0.34);
    --cyan: #06B6D4;
    --cyan-soft: rgba(6, 182, 212, 0.12);
    --cyan-line: rgba(6, 182, 212, 0.34);
    --amber: #F59E0B;
    --amber-soft: rgba(245, 158, 11, 0.12);
    --amber-line: rgba(245, 158, 11, 0.34);
    --red: #EF4444;
    --red-soft: rgba(239, 68, 68, 0.12);
    --red-line: rgba(239, 68, 68, 0.36);
    --sans: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    --mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html { scroll-behavior: smooth; color-scheme: dark; }
  body {
    background: var(--bg);
    color: var(--text);
    font-family: var(--sans);
    font-size: 14px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  code, pre, .mono, .mono-link, .mono-cell {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
  }
  code {
    font-size: 0.88em;
    background: rgba(142, 154, 175, 0.1);
    border: 1px solid rgba(31, 38, 51, 0.9);
    border-radius: 5px;
    padding: 1px 5px;
    color: #E2E8F0;
  }
  a { color: var(--cyan); text-decoration: none; }
  a:hover { text-decoration: underline; }
  .muted { color: var(--muted); }

  /* Sticky Top Navigation */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    background: rgba(9, 11, 16, 0.92);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--border);
  }
  .topbar-inner {
    max-width: 1240px;
    margin: 0 auto;
    padding: 12px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  .brand-group { display: flex; align-items: center; gap: 11px; }
  .brand-mark {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    color: var(--text);
    font-weight: 700;
    font-size: 15px;
    letter-spacing: -0.02em;
    text-decoration: none;
  }
  .brand-mark:hover { text-decoration: none; }
  .brand-icon {
    width: 28px;
    height: 28px;
    border-radius: 7px;
    background: var(--surface);
    border: 1px solid var(--emerald-line);
    display: grid;
    place-items: center;
    color: var(--emerald);
  }
  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 3px 10px;
    border-radius: 999px;
    border: 1px solid var(--emerald-line);
    background: var(--emerald-soft);
    color: #6EE7B7;
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }
  .live-pill.warn {
    border-color: var(--amber-line);
    background: var(--amber-soft);
    color: #FCD34D;
  }
  .pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--emerald);
    animation: pulse-opacity 2.4s ease-in-out infinite;
  }
  .live-pill.warn .pulse-dot { background: var(--amber); }
  @keyframes pulse-opacity {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  @media (prefers-reduced-motion: reduce) { .pulse-dot { animation: none; } }

  .topnav { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .topnav a {
    color: var(--muted);
    font-size: 13px;
    font-weight: 500;
    padding: 6px 9px;
    border-radius: 7px;
    transition: color 0.15s, background 0.15s;
  }
  .topnav a:hover { color: var(--text); background: var(--surface); text-decoration: none; }
  .nav-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

  /* Layout Container */
  .wrap { max-width: 1240px; margin: 0 auto; padding: 36px 24px 72px; }
  section[id], div[id] { scroll-margin-top: 76px; }

  /* Buttons & Interactive Controls */
  .btn, button, a.btn-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 8px 14px;
    border-radius: 8px;
    font-family: var(--sans);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    text-decoration: none;
    white-space: nowrap;
    border: 1px solid transparent;
    transition: background 0.15s, border-color 0.15s, color 0.15s;
  }
  .btn:hover, button:hover, a.btn-link:hover { text-decoration: none; }
  .btn-primary, button.primary {
    background: var(--emerald);
    color: #04130D;
    border-color: var(--emerald);
  }
  .btn-primary:hover, button.primary:hover { background: #34D399; border-color: #34D399; }
  .btn-secondary, button.secondary, a.btn-link.secondary {
    background: var(--surface);
    color: var(--text);
    border-color: var(--border-hi);
  }
  .btn-secondary:hover, button.secondary:hover, a.btn-link.secondary:hover {
    background: var(--surface-hover);
    border-color: var(--cyan);
    color: var(--text);
  }
  button:disabled { opacity: 0.45; cursor: not-allowed; }

  .cli-pill {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 7px 12px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--border-hi);
    color: var(--text);
    font-family: var(--mono);
    font-size: 12.5px;
    cursor: pointer;
  }
  .cli-pill:hover { border-color: var(--emerald); background: var(--surface); }
  .cli-pill code { background: none; border: none; padding: 0; color: var(--text); font-size: 12.5px; }
  .cli-prompt { color: var(--emerald); font-weight: 700; }
  .cli-copy-tag {
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    border-left: 1px solid var(--border);
    padding-left: 9px;
  }
  .cli-pill.copied .cli-copy-tag { color: var(--emerald); }

  /* Hero Section */
  .hero { padding-bottom: 12px; }
  .hero-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 14px;
    font-family: var(--mono);
    font-size: 11.5px;
    color: var(--muted);
    letter-spacing: 0.03em;
  }
  .hero-meta-links { display: flex; align-items: center; gap: 14px; }
  h1 {
    font-size: clamp(28px, 3.6vw, 42px);
    line-height: 1.12;
    letter-spacing: -0.03em;
    font-weight: 750;
    color: var(--text);
    max-width: 920px;
  }
  .lead {
    margin-top: 14px;
    color: var(--text-2);
    font-size: 15.5px;
    line-height: 1.6;
    max-width: 880px;
  }
  .action-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 22px;
  }

  /* KPI Grid */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
    margin-top: 26px;
  }
  @media (max-width: 980px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 560px) { .kpi-grid { grid-template-columns: 1fr; } }
  .kpi-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px 18px;
    min-width: 0;
  }
  .kpi-card.accent-emerald { border-top: 2px solid var(--emerald); }
  .kpi-card.accent-cyan { border-top: 2px solid var(--cyan); }
  .k {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .kpi-val {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 19px;
    font-weight: 700;
    margin-top: 6px;
    letter-spacing: -0.02em;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11.5px;
    color: var(--muted);
    margin-top: 5px;
  }

  /* Live 3-Chain Status Strip */
  .telemetry-strip {
    margin-top: 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px 18px;
  }
  .strip-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 12px;
  }
  .strip-title { font-size: 12.5px; font-weight: 600; color: var(--text-2); letter-spacing: 0.01em; }
  .chain-bar {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 12px;
  }
  @media (max-width: 860px) { .chain-bar { grid-template-columns: 1fr; } }
  .chain-node {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }
  .chain-name { font-size: 12.5px; font-weight: 600; color: var(--text); }
  .chain-meta { font-family: var(--mono); font-size: 11px; color: var(--muted); margin-top: 2px; }
  .chain-block { font-family: var(--mono); font-variant-numeric: tabular-nums; font-size: 12px; font-weight: 600; text-align: right; white-space: nowrap; }

  .state-strip {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 10px;
  }
  @media (max-width: 1080px) { .state-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 560px) { .state-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .stat-mini {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    min-width: 0;
  }
  .stat-mini .val {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 16px;
    font-weight: 700;
    color: var(--text);
    margin-top: 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Section Framing */
  .section { margin-top: 40px; }
  .section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 16px;
  }
  .section-kicker {
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--cyan);
    margin-bottom: 4px;
  }
  h2 {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--text);
  }
  .section-desc { color: var(--muted); font-size: 13px; margin-top: 3px; }

  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 20px;
    min-width: 0;
  }
  .panel + .panel { margin-top: 16px; }
  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 14px;
  }
  h3 { font-size: 15px; font-weight: 650; color: var(--text); letter-spacing: -0.01em; }

  /* 3-Hop Visual Strip */
  .hop-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr) 28px minmax(0, 1fr);
    align-items: stretch;
    gap: 8px;
  }
  @media (max-width: 960px) {
    .hop-grid { grid-template-columns: 1fr; gap: 10px; }
    .hop-arrow { transform: rotate(90deg); height: 22px; }
  }
  .hop-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .hop-card.hop-origin { border-top: 2px solid var(--amber); }
  .hop-card.hop-reactive { border-top: 2px solid var(--cyan); }
  .hop-card.hop-shield { border-top: 2px solid var(--emerald); }
  .hop-step {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .hop-title { font-size: 15px; font-weight: 700; color: var(--text); }
  .hop-body { font-size: 13px; color: var(--text-2); line-height: 1.5; }
  .mod-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .mod-tag {
    font-family: var(--mono);
    font-size: 11px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 5px;
    background: var(--surface-2);
    border: 1px solid var(--border-hi);
    color: var(--text);
  }
  .mod-tag.cyan { border-color: var(--cyan-line); color: #67E8F9; background: var(--cyan-soft); }
  .mod-tag.emerald { border-color: var(--emerald-line); color: #6EE7B7; background: var(--emerald-soft); }
  .mod-tag.amber { border-color: var(--amber-line); color: #FCD34D; background: var(--amber-soft); }
  .hop-proofs {
    margin-top: auto;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
  }
  .hop-proof-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .hop-arrow {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }

  /* Badges */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px;
    border-radius: 6px;
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    border: 1px solid transparent;
  }
  .badge.ok { background: var(--emerald-soft); color: #6EE7B7; border-color: var(--emerald-line); }
  .badge.cyan { background: var(--cyan-soft); color: #67E8F9; border-color: var(--cyan-line); }
  .badge.warn { background: var(--amber-soft); color: #FCD34D; border-color: var(--amber-line); }
  .badge.crit { background: var(--red-soft); color: #FCA5A5; border-color: var(--red-line); }
  .badge.neutral { background: var(--surface-2); color: var(--text-2); border-color: var(--border-hi); }

  /* Tables & Hash Cells */
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td {
    text-align: left;
    padding: 10px 11px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  thead th {
    background: var(--surface-2);
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }
  tbody tr:hover { background: rgba(255, 255, 255, 0.018); }
  tbody tr:last-child td { border-bottom: none; }
  tr.row-cyan { background: rgba(6, 182, 212, 0.045); }
  tr.row-emerald { background: rgba(16, 185, 129, 0.045); }
  .row-title { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }

  .hash-cell { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
  .mono-link { color: var(--cyan); font-size: 12px; }
  .copy-ico {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 21px;
    height: 21px;
    padding: 0;
    border-radius: 5px;
    background: transparent;
    border: 1px solid transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .copy-ico:hover {
    background: var(--surface-2);
    border-color: var(--border-hi);
    color: var(--text);
  }
  .copy-ico.copied { color: var(--emerald); border-color: var(--emerald-line); }

  /* Inspector & Forms */
  .presets { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .chip {
    background: var(--surface-2);
    border: 1px solid var(--border-hi);
    color: var(--text-2);
    border-radius: 7px;
    padding: 6px 11px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .chip:hover { border-color: var(--cyan); color: var(--text); background: var(--surface-hover); }
  .chip.copied { border-color: var(--emerald); color: #6EE7B7; }
  .form-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
  select, input[type="text"] {
    background: var(--surface-2);
    border: 1px solid var(--border-hi);
    color: var(--text);
    border-radius: 8px;
    padding: 9px 12px;
    font-size: 13px;
    outline: none;
  }
  select:focus, input[type="text"]:focus { border-color: var(--cyan); }
  input[type="text"] { flex: 1; min-width: 260px; font-family: var(--mono); }
  .notice-line {
    font-family: var(--mono);
    font-size: 11.5px;
    color: var(--muted);
    margin-top: 10px;
  }

  /* Structured Inspector Output */
  .inspect-panel {
    margin-top: 16px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 9px;
    padding: 14px;
  }
  .inspect-empty {
    font-size: 12.5px;
    color: var(--muted);
    font-family: var(--mono);
  }
  .inspect-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
  @media (max-width: 960px) { .inspect-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 540px) { .inspect-grid { grid-template-columns: 1fr; } }
  .inspect-tile {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 11px 12px;
    min-width: 0;
  }
  .inspect-val {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text);
    margin-top: 5px;
    word-break: break-all;
  }
  .code-artifact {
    margin-top: 10px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 11px 12px;
  }
  .code-artifact.emerald-border { border-color: var(--emerald-line); }
  .code-artifact.cyan-border { border-color: var(--cyan-line); }
  .artifact-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 7px;
  }
  .artifact-pre {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 10px 11px;
    font-family: var(--mono);
    font-size: 11.5px;
    color: #93C5FD;
    overflow: auto;
    max-height: 220px;
    white-space: pre-wrap;
    word-break: break-all;
    line-height: 1.45;
  }

  /* Integration Bar */
  .integration-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-top: 12px;
  }
  @media (max-width: 900px) { .integration-grid { grid-template-columns: 1fr; } }
  .int-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .int-card strong { font-size: 13.5px; color: var(--text); }
  .int-card p { font-size: 12.5px; color: var(--text-2); line-height: 1.5; }

  .proof-summary { margin-top: 12px; padding: 8px 12px; border-radius: 8px; white-space: normal; }
  .proof-details { margin-top: 10px; color: var(--muted); font-size: 12px; }
  .proof-details summary { cursor: pointer; font-family: var(--mono); }
  .out-label {
    margin-top: 14px;
    margin-bottom: 6px;
    font-family: var(--mono);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  pre {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 13px;
    overflow: auto;
    font-size: 11.5px;
    color: var(--text-2);
    max-height: 300px;
    line-height: 1.5;
  }
  .note { color: var(--muted); font-size: 12.5px; margin-top: 10px; }

  /* Two-Column Security / Threat Model */
  .two-col {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  @media (max-width: 820px) { .two-col { grid-template-columns: 1fr; } }
  .sec-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 20px;
  }
  .sec-card.verified { border-top: 2px solid var(--emerald); }
  .sec-card.limits { border-top: 2px solid var(--amber); }
  .sec-list {
    list-style: none;
    margin-top: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .sec-list li {
    position: relative;
    padding-left: 16px;
    font-size: 13px;
    color: var(--text-2);
    line-height: 1.55;
  }
  .sec-list li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 8px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--emerald);
  }
  .sec-card.limits .sec-list li::before { background: var(--amber); }

  /* Footer */
  .footer {
    margin-top: 44px;
    padding-top: 20px;
    border-top: 1px solid var(--border);
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .footer-links { display: flex; flex-wrap: wrap; gap: 14px; font-family: var(--mono); font-size: 12px; }
  .txt-emerald { color: var(--emerald) !important; }
  .txt-cyan { color: var(--cyan) !important; }
  .txt-amber { color: var(--amber) !important; }
  .txt-red { color: var(--red) !important; }
</style>
</head>
<body>

<header class="topbar">
  <div class="topbar-inner">
    <div class="brand-group">
      <a href="#overview" class="brand-mark">
        <span class="brand-icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M13 2 4 14h7l-1 8 10-12h-7l0-8Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
        </span>
        <span>FlashSentinel</span>
      </a>
      <span class="live-pill ${s.verifiedViaLiveRpc ? '' : 'warn'}">
        <span class="pulse-dot"></span>${s.verifiedViaLiveRpc ? 'LIVE ON 3 CHAINS' : '3 CHAINS · RPC PARTIAL'}
      </span>
    </div>
    <nav class="topnav" aria-label="Primary navigation">
      <a href="#overview">Overview</a>
      <a href="#live-console">Live Test Console</a>
      <a href="#proof-matrix">Proof Matrix</a>
      <a href="#integration">Integration</a>
      <a href="#security">Security</a>
    </nav>
    <div class="nav-actions">
      <button type="button" id="walletBtn" class="btn btn-secondary">Connect MetaMask</button>
      <a href="https://github.com/duybao01/flashsentinel-reactive" target="_blank" rel="noreferrer" class="btn btn-secondary">GitHub ↗</a>
    </div>
  </div>
</header>

<main class="wrap">

  <!-- SECTION 1: HERO & PROJECT INTRO -->
  <section id="overview" class="hero">
    <div class="hero-meta">
      <span>REACTIVE OMNI (<code>0x8888...8888</code>) · BASE SEPOLIA (84532) · LASNA (5318007) · ETHEREUM SEPOLIA (11155111)</span>
      <span class="hero-meta-links">
        <a href="https://youtu.be/9ST2IjDw1gQ" target="_blank" rel="noreferrer">Demo Video ↗</a>
        <a href="https://github.com/duybao01/flashsentinel-reactive/releases/download/v1.0.0/FlashSentinel_Demo_1080p.mp4" target="_blank" rel="noreferrer">1080p MP4 ↗</a>
      </span>
    </div>

    <h1>Autonomous Cross-Chain Proxy &amp; Drain Circuit-Breaker</h1>
    <p class="lead">
      Reactive Omni (<code>0x8888...8888</code>) is load-bearing: <code>FlashSentinelReactive</code> calls <code>SYSTEM.subscribe()</code> dynamically inside <code>react()</code> on every <code>VaultEnrolled</code> event—zero off-chain bots, zero Lasna admin TXs—and dispatches authenticated L2→L1 freeze-and-sweep callbacks to <code>FlashSentinelShield</code>.
    </p>

    <div class="action-bar">
      <button type="button" id="heroVerifyBtn" class="btn btn-primary">Run Live ${totalTxCount}-TX Verification</button>
      <a href="#live-console" class="btn btn-secondary">Inspect Mainnet Proxy ↓</a>
      <button type="button" class="cli-pill" data-copy="npm run verify:live" title="Copy zero-key CLI verification command">
        <span class="cli-prompt">$</span>
        <code>npm run verify:live</code>
        <span class="cli-copy-tag">Copy</span>
      </button>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card accent-emerald">
        <div class="k">Deployed Bytecode Parity</div>
        <div class="kpi-val txt-emerald">11/11 HEAD Parity</div>
        <div class="sub">8/8 Base+Eth Sourcify exact · 3/3 Lasna live</div>
      </div>
      <div class="kpi-card accent-emerald">
        <div class="k">On-Chain Scenario Receipts</div>
        <div class="kpi-val">${totalTxCount}/${totalTxCount} Confirmed TXs</div>
        <div class="sub">3 networks · 3/3 Shields cooldown = ${cooldownSecs}s</div>
      </div>
      <div class="kpi-card accent-cyan">
        <div class="k">Measured Block-Delta Latency</div>
        <div class="kpi-val txt-cyan">${minBaseSec}s Base L2 / ${crossSec}s L2→L1</div>
        <div class="sub">${minBaseSec}–${maxBaseSec}s L2 (7–8 blks) · ${Number.isFinite(dynamicSeconds) ? dynamicSeconds : 12}s Vault #2 (${Number.isFinite(dynamicBlocks) ? dynamicBlocks : 1} L1 blk)</div>
      </div>
      <div class="kpi-card accent-cyan">
        <div class="k">Runtime Self-Subscription</div>
        <div class="kpi-val">${dsTx?.lasnaEnrollmentAdminTxCount ?? 0} Admin TX Dynamic Sub</div>
        <div class="sub">${dsTx?.lasnaSystemSubscribeCount ?? 3}× SYSTEM.subscribe() in react() · 0 FP</div>
      </div>
    </div>

    <div class="telemetry-strip">
      <div class="strip-head">
        <span class="strip-title">Live 3-Chain RPC &amp; Contract Storage Telemetry</span>
        <span class="badge ${s.verifiedViaLiveRpc ? 'ok' : 'warn'}">${s.verifiedViaLiveRpc ? 'LIVE 3-CHAIN RPC VERIFIED' : 'RPC PARTIAL'}</span>
      </div>
      <div class="chain-bar">
        <div class="chain-node">
          <div>
            <div class="chain-name">Base Sepolia (Origin / L2)</div>
            <div class="chain-meta">Chain 84532 · 3/3 Sourcify exact</div>
          </div>
          <div class="chain-block ${telemetry.baseSepolia.status === 'ONLINE' ? 'txt-emerald' : 'txt-amber'}">
            ${telemetry.baseSepolia.status} · #${telemetry.baseSepolia.latestBlock ?? '—'}
          </div>
        </div>
        <div class="chain-node">
          <div>
            <div class="chain-name">Reactive Lasna Omni</div>
            <div class="chain-meta">Chain 5318007 · Reactscan (no Sourcify)</div>
          </div>
          <div class="chain-block ${telemetry.reactiveLasna.status === 'ONLINE' ? 'txt-cyan' : 'txt-amber'}">
            ${telemetry.reactiveLasna.status} · #${telemetry.reactiveLasna.latestBlock ?? '—'}
          </div>
        </div>
        <div class="chain-node">
          <div>
            <div class="chain-name">Ethereum Sepolia (L1 Dest)</div>
            <div class="chain-meta">Chain 11155111 · 5/5 Sourcify · Vault ${telemetry.ethSepolia.l1TreasuryFrozen === null ? 'N/A' : telemetry.ethSepolia.l1TreasuryFrozen ? 'FROZEN' : 'ACTIVE'}</div>
          </div>
          <div class="chain-block ${telemetry.ethSepolia.status === 'ONLINE' ? 'txt-emerald' : 'txt-amber'}">
            ${telemetry.ethSepolia.status} · #${telemetry.ethSepolia.latestBlock ?? '—'}
          </div>
        </div>
      </div>
      <div class="state-strip">
        <div class="stat-mini"><div class="k">Lasna evaluatedLogs</div><div class="val txt-cyan">${s.reactiveEvaluatedLogs ?? '—'}</div><div class="sub">FlashSentinelReactive</div></div>
        <div class="stat-mini"><div class="k">Callbacks Requested</div><div class="val txt-cyan">${s.reactiveCallbacksRequested ?? '—'}</div><div class="sub">requestCallbackV_1_0</div></div>
        <div class="stat-mini"><div class="k">Allowlisted Ignored</div><div class="val txt-emerald">${s.reactiveBenignIgnored ?? '—'}</div><div class="sub">0 false positives</div></div>
        <div class="stat-mini"><div class="k">Total Shield Incidents</div><div class="val">${totalMitigated}</div><div class="sub">Base ${baseMitigated ?? '—'} · L1 ${ethereumMitigated ?? '—'} · Dyn ${dynamicVaultIncidents ?? '—'}</div></div>
        <div class="stat-mini"><div class="k">Base Vault State</div><div class="val ${s.vaultCurrentlyFrozen ? 'txt-red' : 'txt-emerald'}">${s.vaultCurrentlyFrozen === null ? '—' : s.vaultCurrentlyFrozen ? 'FROZEN' : 'ACTIVE'}</div><div class="sub">MonitoredDeFiVault</div></div>
        <div class="stat-mini"><div class="k">L1 SafeHarbor Bal</div><div class="val txt-emerald">${fmtEth(telemetry.ethSepolia.l1SafeHarborBalanceWei)}</div><div class="sub">Ethereum Sepolia</div></div>
      </div>
    </div>
  </section>

  <!-- SECTION 2: 3-HOP ARCHITECTURE STRIP -->
  <section id="architecture" class="section">
    <div class="section-head">
      <div>
        <div class="section-kicker">Architecture · 3-Hop Reactive Omni Flow</div>
        <h2>Origin Threat → Reactive Lasna <code>react()</code> → Authenticated Shield</h2>
        <p class="section-desc">On-chain authentication across all three hops with exact Solidity modifiers and verified receipt hashes.</p>
      </div>
    </div>

    <div class="hop-grid">
      <div class="hop-card hop-origin">
        <div class="hop-step">
          <span>Hop 01 · Origin</span>
          <span class="badge warn">Base 84532 / Eth 11155111</span>
        </div>
        <div class="hop-title">1. Origin Threat (Base / Eth)</div>
        <p class="hop-body">
          <code>MonitoredDeFiVault</code> emits <code>Upgraded</code>, <code>AdminChanged</code>, or <code>LargeLiquidityDrain</code>; <code>FlashSentinelRegistry</code> emits consent-gated <code>VaultEnrolled</code> for post-deployment vaults.
        </p>
        <div class="mod-row">
          <span class="mod-tag amber">vault || owner()</span>
          <span class="mod-tag">onlyOwner</span>
        </div>
        <div class="hop-proofs">
          <div class="hop-proof-row"><span class="muted">L2→L1 Upgrade:</span>${proofTxLink(BASE_EXPLORER, xExec?.originTxHash)}</div>
          <div class="hop-proof-row"><span class="muted">Vault #2 Enroll:</span>${proofTxLink(ETH_EXPLORER, dsTx?.enrollVault2TxHash)}</div>
        </div>
      </div>

      <div class="hop-arrow" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>

      <div class="hop-card hop-reactive">
        <div class="hop-step">
          <span>Hop 02 · Lasna</span>
          <span class="badge cyan">Chain 5318007 · 0x8888</span>
        </div>
        <div class="hop-title">2. Reactive Lasna <code>react()</code> + <code>SYSTEM.subscribe()</code></div>
        <p class="hop-body">
          <code>FlashSentinelReactive</code> registers 3 topic filters dynamically inside <code>react()</code> with 0 admin TXs, drops allowlisted upgrades (0 FP), and emits <code>SYSTEM.requestCallbackV_1_0()</code>.
        </p>
        <div class="mod-row">
          <span class="mod-tag cyan">onlySystem</span>
          <span class="mod-tag cyan">SYSTEM.subscribe()</span>
        </div>
        <div class="hop-proofs">
          <div class="hop-proof-row"><span class="muted">L2→L1 Detect:</span>${proofTxLink(LASNA_EXPLORER, xExec?.reactiveTxHash)}</div>
          <div class="hop-proof-row"><span class="muted">Dynamic Sub (3×):</span>${proofTxLink(LASNA_EXPLORER, dsTx?.lasnaDynamicSubscribeTxHash)}</div>
        </div>
      </div>

      <div class="hop-arrow" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>

      <div class="hop-card hop-shield">
        <div class="hop-step">
          <span>Hop 03 · Shield</span>
          <span class="badge ok">Base / Eth L1 Dest</span>
        </div>
        <div class="hop-title">3. Authenticated Shield Freeze &amp; Sweep</div>
        <p class="hop-body">
          <code>FlashSentinelShield</code> authenticates both Callback Proxy and Reactive sender, enforces replay &amp; ${cooldownSecs}s cooldown guards, then calls <code>emergencyFreezeAndEvacuate()</code>.
        </p>
        <div class="mod-row">
          <span class="mod-tag emerald">onlyServiceProvider</span>
          <span class="mod-tag emerald">onlyCallbackSender</span>
        </div>
        <div class="hop-proofs">
          <div class="hop-proof-row"><span class="muted">L1 Sweep (10s):</span>${proofTxLink(ETH_EXPLORER, xExec?.callbackTxHash)}</div>
          <div class="hop-proof-row"><span class="muted">Vault #2 (12s):</span>${proofTxLink(ETH_EXPLORER, dsTx?.ethSepoliaEvacuationCallbackTxHash)}</div>
        </div>
      </div>
    </div>
  </section>

  <!-- SECTION 3: INTERACTIVE LIVE TEST CONSOLE -->
  <section id="live-console" class="section">
    <div class="section-head">
      <div>
        <div class="section-kicker">Interactive Console · Live JSON-RPC</div>
        <h2>Mainnet Proxy Inspector, Multisig Onboarding &amp; Live EVM Feed</h2>
        <p class="section-desc">Inspect live EIP-1967 / Beacon / OZ storage slots, generate <code>enrollVault()</code> calldata or Gnosis Safe Transaction Builder JSON, and read live Shield storage.</p>
      </div>
    </div>

    <!-- 3A. Mainnet Proxy Inspector & Multisig Onboarding -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Mainnet Proxy Inspector &amp; Multisig Onboarding</h3>
          <p class="note" style="margin-top:3px">Reads live EIP-1967 / Beacon / OZ storage slots. For testnet enrollment, enter your own SafeHarbor address explicitly — no default wallet is prefilled.</p>
        </div>
        <span class="badge cyan">READ-ONLY MAINNET · TESTNET ENROLL</span>
      </div>

      <div class="presets">
        <button type="button" class="chip" data-chain="ethereum" data-addr="0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48">Ethereum Mainnet USDC</button>
        <button type="button" class="chip" data-chain="base" data-addr="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913">Base Mainnet USDC</button>
        <button type="button" class="chip" data-chain="base-sepolia" data-addr="${telemetry.proof.contracts.MonitoredDeFiVault}">Base Sepolia Demo Vault</button>
        <button type="button" class="chip" data-chain="eth-sepolia" data-addr="${xc.contracts.EthSepoliaTreasuryVault}">Eth Sepolia L1 Treasury Vault</button>
        <button type="button" class="chip" data-chain="eth-sepolia" data-addr="${ds.contracts.EthSepoliaVault2}">Eth Sepolia Vault #2 (Dynamic)</button>
      </div>

      <div class="form-row">
        <select id="chain" aria-label="Target chain">
          <option value="base">Base Mainnet (8453)</option>
          <option value="base-sepolia">Base Sepolia (84532)</option>
          <option value="eth-sepolia">Ethereum Sepolia (11155111)</option>
          <option value="ethereum">Ethereum Mainnet (1)</option>
        </select>
        <input type="text" id="addr" value="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" placeholder="0x Vault / Proxy Contract Address..." aria-label="Contract address" />
        <button type="button" id="scanBtn" class="btn btn-primary">Inspect Slots</button>
      </div>

      <div class="form-row">
        <input type="text" id="safeHarbor" value="" placeholder="0x Your SafeHarbor Address (required to generate testnet enrollVault() calldata / Safe JSON)" aria-label="SafeHarbor address" />
        <button type="button" id="enrollBtn" class="btn btn-secondary" disabled>Enroll via MetaMask</button>
      </div>

      <p id="enrollNotice" class="notice-line" role="status">Read-only inspection. Live enrollment is testnet-only (Base Sepolia and Ethereum Sepolia) and requires your own SafeHarbor address.</p>

      <div id="inspectStructured" class="inspect-panel">
        <div class="inspect-empty">Select a preset chip above or click "Inspect Slots" to view Proxy Type, Implementation, Admin, Compatibility status, cast send command, and Safe Transaction Builder JSON.</div>
      </div>

      <div class="out-label">Raw RPC JSON &amp; Enrollment Output</div>
      <pre id="out">Click "Inspect Slots" to query live EIP-1967 / Beacon / OZ storage slots...</pre>
    </div>

    <!-- 3B. Base Mainnet Proxy Radar -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Base Mainnet EIP-1967 Proxy Radar (Read-Only)</h3>
          <p class="note" style="margin-top:3px">Live batched <code>eth_getCode</code> + <code>eth_getStorageAt</code> slot scan against canonical Base Mainnet (8453) protocols.</p>
        </div>
        <button type="button" id="reloadRadarBtn" class="btn btn-secondary">Rescan Base Mainnet</button>
      </div>
      <div id="mainnetRadarSummary" role="status"></div>
      <div class="table-wrap" style="margin-top:10px">
        <table>
          <thead>
            <tr>
              <th>Protocol (Base Mainnet 8453)</th>
              <th>Detected Slot</th>
              <th>Implementation Slot</th>
              <th>Slot Status</th>
              <th>Suggested Event Filter</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="mainnetRadarBody">
            <tr><td colspan="6" class="muted">Querying Base Mainnet EIP-1967 / OZ storage slots…</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 3C. Live EVM Incident Storage Feed -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Live EVM Incident Storage Feed (<code>getIncident()</code>)</h3>
          <p class="note" style="margin-top:3px">Reads <code>FlashSentinelShield</code> storage directly across Base Sepolia, Ethereum Cross-Chain Shield, and Dynamic Vault Shield. Block-timestamp deltas clearly distinguish <code>Origin → Callback</code> vs <code>Lasna → Callback</code>.</p>
        </div>
        <button type="button" id="reloadIncidentsBtn" class="btn btn-secondary">Reload EVM Storage</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Network</th>
              <th>Threat Signal</th>
              <th>Score</th>
              <th>Block-Timestamp Delta</th>
              <th>Evacuated Wei</th>
              <th>Incident ID &amp; Evidence Hash</th>
            </tr>
          </thead>
          <tbody id="evmIncidentsBody">
            <tr><td colspan="6" class="muted">Reading FlashSentinelShield EVM storage…</td></tr>
          </tbody>
        </table>
      </div>
      <p class="note">Note: Base Shield records 4 incidents because the cross-chain Base origin upgrade trigger also matched the Base L2 sentinel (4th record shares the cross-chain incidentId and sweeps 0 wei on the already-swept vault).</p>
    </div>

    <!-- 3D. Integration & Multisig Onboarding Guide Anchor -->
    <div id="integration" class="panel">
      <div class="panel-head">
        <div>
          <h3>Vault Adapter &amp; Multisig Integration Path</h3>
          <p class="note" style="margin-top:3px">How existing DeFi vaults and Safe multisigs wire into <code>FlashSentinelRegistry</code> and <code>FlashSentinelShield</code> without off-chain bots.</p>
        </div>
        <span class="badge ok">CONSENT-GATED ONBOARDING</span>
      </div>
      <div class="integration-grid">
        <div class="int-card">
          <span class="k">Step 01 · Guard Mixin</span>
          <strong>Implement <code>IFlashSentinelGuard</code></strong>
          <p>Inherit <code>FlashSentinelProtected</code> or use the ERC-4626 adapter (<a href="${ADAPTER_URL}" target="_blank" rel="noreferrer"><code>ERC4626FlashSentinelVault.sol</code> ↗</a>) to expose <code>onlySentinelShield</code> freeze &amp; sweep hooks (<a href="${GUARD_URL}" target="_blank" rel="noreferrer">interface ↗</a>).</p>
        </div>
        <div class="int-card">
          <span class="k">Step 02 · Consent Enrollment</span>
          <strong>Call <code>enrollVault()</code> via EOA or Safe</strong>
          <p>Inspect your vault above with a nonzero SafeHarbor address to generate verified <code>enrollVault()</code> calldata, CLI <code>cast send</code> command, or Gnosis Safe Transaction Builder JSON.</p>
        </div>
        <div class="int-card">
          <span class="k">Step 03 · Zero-Admin Auto-Sub</span>
          <strong>Automatic <code>SYSTEM.subscribe()</code></strong>
          <p><code>VaultEnrolled</code> triggers <code>FlashSentinelReactive.react()</code> on Lasna, registering all 3 threat filters dynamically inside <code>react()</code> with 0 Lasna admin transactions.</p>
        </div>
      </div>
    </div>
  </section>

  <!-- SECTION 4: PROOF MATRIX & DEPLOYED CONTRACTS -->
  <section id="proof-matrix" class="section">
    <div class="section-head">
      <div>
        <div class="section-kicker">Verifiable On-Chain Evidence</div>
        <h2>Proof Matrix (${totalTxCount} TXs) &amp; Deployed Contracts (11 Live)</h2>
        <p class="section-desc">Every transaction hash links directly to Blockscout or Reactscan and can be verified live against 3-chain JSON-RPC.</p>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h3>Verified Multi-Chain Receipt Ledger (${totalTxCount} TXs)</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="verifyProofsBtn" class="btn btn-primary">Verify All ${totalTxCount} Receipts Live</button>
          <button type="button" id="exportBundleBtn" class="btn btn-secondary">Export Proof JSON</button>
        </div>
      </div>
      <p id="exportBundleStatus" role="status" class="notice-line" style="margin-top:0;margin-bottom:10px"></p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Scenario</th>
              <th>Origin TX</th>
              <th>Reactive TX (Lasna)</th>
              <th>Callback TX (Dest)</th>
              <th>Measured Impact &amp; Latency</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>${proofRows}</tbody>
        </table>
      </div>
      <div id="proofVerifySummary" role="status"></div>
      <details id="proofVerifyDetails" class="proof-details" hidden>
        <summary>Raw ${totalTxCount}-TX JSON-RPC verification output</summary>
        <pre id="proofVerifyOut" style="margin-top:8px"></pre>
      </details>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h3>Deployed Contracts (11/11 HEAD Parity · 8/8 Base &amp; Ethereum Sourcify exact_match)</h3>
        <span class="badge ok">COOLDOWN = ${cooldownSecs}s (3/3 SHIELDS)</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Contract</th>
              <th>Network</th>
              <th>Address</th>
              <th>Verification</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>MonitoredDeFiVault</strong> <span class="sub">(Origin Harness)</span></td><td><span class="badge neutral">Base Sepolia · 84532</span></td><td>${addrLink(BASE_EXPLORER, telemetry.proof.contracts.MonitoredDeFiVault, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>FlashSentinelRegistry</strong> <span class="sub">(Policy Hub)</span></td><td><span class="badge neutral">Base Sepolia · 84532</span></td><td>${addrLink(BASE_EXPLORER, telemetry.proof.contracts.FlashSentinelRegistry, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>FlashSentinelShield</strong> <span class="sub">(L2 Callback)</span></td><td><span class="badge neutral">Base Sepolia · 84532</span></td><td>${addrLink(BASE_EXPLORER, telemetry.proof.contracts.FlashSentinelShield, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>FlashSentinelReactive</strong> <span class="sub">(L2→L2)</span></td><td><span class="badge cyan">Reactive Lasna · 5318007</span></td><td>${addrLink(LASNA_EXPLORER, telemetry.proof.contracts.FlashSentinelReactive, true)}</td><td><span class="badge warn">Reactscan (no Sourcify)</span></td></tr>
            <tr><td><strong>CrossChainReactive</strong> <span class="sub">(Base → Eth L1)</span></td><td><span class="badge cyan">Reactive Lasna · 5318007</span></td><td>${addrLink(LASNA_EXPLORER, xc.contracts.LasnaCrossChainReactive, true)}</td><td><span class="badge warn">Reactscan (no Sourcify)</span></td></tr>
            <tr><td><strong>L1 Companion Treasury Vault</strong></td><td><span class="badge ok">Eth Sepolia · 11155111</span></td><td>${addrLink(ETH_EXPLORER, xc.contracts.EthSepoliaTreasuryVault, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaTreasuryVault}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>L1 FlashSentinelRegistry</strong></td><td><span class="badge ok">Eth Sepolia · 11155111</span></td><td>${addrLink(ETH_EXPLORER, xc.contracts.EthSepoliaRegistry, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaRegistry}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>L1 FlashSentinelShield</strong></td><td><span class="badge ok">Eth Sepolia · 11155111</span></td><td>${addrLink(ETH_EXPLORER, xc.contracts.EthSepoliaShield, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaShield}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>DynamicReactive</strong> <span class="sub">(Runtime Subscribe)</span></td><td><span class="badge cyan">Reactive Lasna · 5318007</span></td><td>${addrLink(LASNA_EXPLORER, ds.contracts.LasnaDynamicReactive, true)}</td><td><span class="badge warn">Reactscan (no Sourcify)</span></td></tr>
            <tr><td><strong>DynamicShield</strong> <span class="sub">(Vault #2 Callback)</span></td><td><span class="badge ok">Eth Sepolia · 11155111</span></td><td>${addrLink(ETH_EXPLORER, ds.contracts.EthSepoliaDynamicShield, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/11155111/${ds.contracts.EthSepoliaDynamicShield}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>Post-Deployment Vault #2</strong></td><td><span class="badge ok">Eth Sepolia · 11155111</span></td><td>${addrLink(ETH_EXPLORER, ds.contracts.EthSepoliaVault2, true)}</td><td><a class="badge ok" href="https://repo.sourcify.dev/11155111/${ds.contracts.EthSepoliaVault2}" target="_blank" rel="noreferrer">Sourcify exact ↗</a></td></tr>
            <tr><td><strong>Configured Testnet SafeHarbor EOA</strong></td><td><span class="badge neutral">Base + Eth Sepolia</span></td><td>${addrLink(ETH_EXPLORER, telemetry.proof.safeHarbor, true)}</td><td><span class="badge neutral">Destination Sink</span></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <!-- SECTION 5: HONEST THREAT MODEL & PRODUCTION HARDENING FOOTER -->
  <section id="security" class="section">
    <div class="section-head">
      <div>
        <div class="section-kicker">Security &amp; Production Hardening</div>
        <h2>Verified Guarantees vs. Honest Async Limits &amp; Mainnet Roadmap</h2>
      </div>
    </div>

    <div class="two-col">
      <div class="sec-card verified">
        <div class="panel-head" style="margin-bottom:4px">
          <h3>Verified On-Chain Guarantees</h3>
          <span class="badge ok">ENFORCED IN SOLIDITY</span>
        </div>
        <ul class="sec-list">
          <li><strong>Dual Callback Authentication:</strong> <code>FlashSentinelShield</code> enforces both <code>onlyServiceProvider</code> (official Callback Proxy) and <code>onlyCallbackSender</code> (exact deployed <code>FlashSentinelReactive</code> address).</li>
          <li><strong>System-Gated Runtime Reactivity:</strong> <code>react()</code> is guarded by <code>onlySystem</code> (<code>0x8888...8888</code>) and invokes <code>SYSTEM.subscribe()</code> dynamically on <code>VaultEnrolled</code> with 0 Lasna admin TXs.</li>
          <li><strong>Replay, Cooldown &amp; Consent Hardening:</strong> Duplicate <code>incidentId</code> callbacks revert; all 3 live Shields enforce <code>cooldownSeconds = ${cooldownSecs}</code> via <code>block.timestamp</code>; <code>enrollVault()</code> requires <code>msg.sender == vault</code> or <code>vault.owner()</code>.</li>
          <li><strong>Zero False Positives on Allowlisted Upgrades:</strong> Allowlisted implementation upgrades emit <code>BenignUpgradeIgnored</code> in <code>react()</code> and dispatch 0 destination callbacks.</li>
        </ul>
      </div>

      <div class="sec-card limits">
        <div class="panel-head" style="margin-bottom:4px">
          <h3>Honest Async Limits &amp; Mainnet Hardening</h3>
          <span class="badge warn">KNOWN BOUNDARIES</span>
        </div>
        <ul class="sec-list">
          <li><strong>Multi-Block &amp; Contagion vs. Same-TX Atomic Flash Loans:</strong> Reactive callbacks settle in a subsequent block (<code>1s–2s</code> Base L2, <code>10s–12s</code> Eth L1). They stop multi-block drains, proxy takeovers, and L2→L1 contagion—they <strong>cannot</strong> halt atomic single-transaction flash-loan drains.</li>
          <li><strong>Testnet Harness Scope:</strong> <code>MonitoredDeFiVault</code> writes EIP-1967 storage slots and emits <code>Upgraded</code> / <code>AdminChanged</code> without <code>delegatecall</code> proxy forwarding; <code>triggerRapidDrain</code> emits an owner-triggered signal.</li>
          <li><strong>Clock Skew &amp; Dual Matching Honesty:</strong> Base (<code>1796480486</code>) vs Lasna (<code>1796480485</code>) 1s clock skew produces <code>10s Origin → Callback</code> vs <code>11s Lasna → Callback</code> on Shield storage. Base Shield records 4 incidents because the Base origin trigger also matched the Base L2 sentinel (0 wei swept).</li>
          <li><strong>Testnet Permissions vs. Mainnet Production Hardening:</strong> Mainnet rollout requires an enrollment bond (anti-spam subscription DOS protection), per-vault Reactive/Callback gas tank accounting, Safe/timelock ownership on Registry &amp; Shield, and audited <code>IFlashSentinelGuard</code> / <a href="${ADAPTER_URL}" target="_blank" rel="noreferrer"><code>ERC4626FlashSentinelVault</code></a> adapters.</li>
        </ul>
      </div>
    </div>

    <footer class="footer">
      <div>FlashSentinel · MIT License · Reactive Omni (<code>0x8888...8888</code>) · <a href="https://github.com/duybao01/flashsentinel-reactive/blob/main/docs/integration.md" target="_blank" rel="noreferrer">Integration Guide</a> · <a href="https://github.com/duybao01/flashsentinel-reactive/blob/main/docs/live-proof.md" target="_blank" rel="noreferrer">Full Proof Ledger</a></div>
      <div class="footer-links">
        <a href="/api/status">/api/status</a>
        <a href="/api/verify-proofs">/api/verify-proofs</a>
        <a href="/api/incidents">/api/incidents</a>
        <a href="/api/mainnet-radar">/api/mainnet-radar</a>
      </div>
    </footer>
  </section>

</main>

<script>
let lastInspect = null;
let lastSafeTxBuilderString = null;
let scanRequest = 0;
let enrolling = false;
const ENROLLMENT_NETWORKS = ${JSON.stringify(ENROLLMENT_NETWORKS)};
const KNOWN_COMPATIBLE_VAULTS = new Set(${JSON.stringify(knownCompatibleVaults)});
const ADAPTER_URL = ${JSON.stringify(ADAPTER_URL)};
const ADDRESS_RE = /^0x[0-9a-f]{40}$/i;
const ZERO_ADDR_RE = /^0x0{40}$/i;
const BASE_MAINNET_EXPLORER = 'https://base.blockscout.com';
const COPY_ICON_HTML = '${COPY_SVG}';
const chainSelect = document.getElementById('chain');
const addressInput = document.getElementById('addr');
const safeHarborInput = document.getElementById('safeHarbor');
const enrollBtn = document.getElementById('enrollBtn');
const inspectStructured = document.getElementById('inspectStructured');
const out = document.getElementById('out');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

function shortHex(hex, head, tail) {
  const h = typeof head === 'number' ? head : 10;
  const t = typeof tail === 'number' ? tail : 6;
  if (typeof hex !== 'string' || !hex) return 'pending';
  return hex.length > h + t + 2 ? esc(hex.slice(0, h) + '…' + hex.slice(-t)) : esc(hex);
}

function makeCopyBtn(text, label) {
  if (typeof text !== 'string' || !text) return '';
  return '<button type="button" class="copy-ico" data-copy="' + esc(text) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' + COPY_ICON_HTML + '</button>';
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

document.addEventListener('click', (event) => {
  const dlBtn = event.target.closest('[data-download-safe]');
  if (dlBtn && lastSafeTxBuilderString) {
    const blob = new Blob([lastSafeTxBuilderString], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'flashsentinel-safe-tx-builder.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const target = event.target.closest('[data-copy]');
  if (!target) return;
  const text = target.getAttribute('data-copy');
  if (!text) return;
  copyText(text).then(() => {
    target.classList.add('copied');
    const tag = target.querySelector('.cli-copy-tag');
    const originalText = !tag && target.classList.contains('chip') ? target.textContent : null;
    if (tag) tag.textContent = 'Copied';
    else if (originalText) target.textContent = 'Copied';
    setTimeout(() => {
      target.classList.remove('copied');
      if (tag) tag.textContent = 'Copy';
      else if (originalText) target.textContent = originalText;
    }, 1400);
  }).catch(() => {});
});

document.getElementById('heroVerifyBtn').addEventListener('click', () => {
  const section = document.getElementById('proof-matrix');
  if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('verifyProofsBtn').click();
});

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

function resolveCompatibility(j) {
  if (!j.isContract) {
    return {
      badgeClass: 'crit',
      label: 'No Contract Bytecode',
      needsAdapter: false,
      note: j.recommendedAction || 'No contract bytecode found at this address.',
    };
  }
  const cObj = j.compatibility && typeof j.compatibility === 'object' ? j.compatibility : null;
  const explicitBool = typeof j.compatible === 'boolean' ? j.compatible
    : typeof j.shieldCompatible === 'boolean' ? j.shieldCompatible
    : typeof j.flashSentinelCompatible === 'boolean' ? j.flashSentinelCompatible
    : typeof j.supportsEmergencyFreezeAndEvacuate === 'boolean' ? j.supportsEmergencyFreezeAndEvacuate
    : typeof cObj?.compatible === 'boolean' ? cObj.compatible
    : typeof cObj?.isCompatible === 'boolean' ? cObj.isCompatible
    : typeof j.requiresAdapter === 'boolean' ? !j.requiresAdapter
    : typeof j.adapterRequired === 'boolean' ? !j.adapterRequired
    : typeof cObj?.requiresAdapter === 'boolean' ? !cObj.requiresAdapter
    : null;
  const explicitLabel = typeof j.compatibility === 'string' ? j.compatibility
    : typeof j.compatibilityLabel === 'string' ? j.compatibilityLabel
    : typeof j.compatibilityStatus === 'string' ? j.compatibilityStatus
    : typeof cObj?.label === 'string' ? cObj.label
    : typeof cObj?.status === 'string' ? cObj.status
    : null;
  const explicitNote = typeof cObj?.reason === 'string' ? cObj.reason
    : typeof cObj?.note === 'string' ? cObj.note
    : typeof j.compatibilityNote === 'string' ? j.compatibilityNote
    : null;

  if (explicitBool === true) {
    return { badgeClass: 'ok', label: explicitLabel || 'Compatible', needsAdapter: false, note: explicitNote || j.recommendedAction || '' };
  }
  if (explicitBool === false) {
    return { badgeClass: 'warn', label: explicitLabel || 'Requires ERC-4626 Adapter', needsAdapter: true, note: explicitNote || j.recommendedAction || '' };
  }
  if (KNOWN_COMPATIBLE_VAULTS.has(String(j.address || '').toLowerCase())) {
    return { badgeClass: 'ok', label: 'Compatible', needsAdapter: false, note: j.recommendedAction || '' };
  }
  return {
    badgeClass: 'warn',
    label: 'Requires ERC-4626 Adapter',
    needsAdapter: true,
    note: j.recommendedAction || 'External proxy/token requires IFlashSentinelGuard or ERC4626FlashSentinelVault adapter.',
  };
}

function renderStructuredInspect(j) {
  lastSafeTxBuilderString = null;
  if (!j) {
    inspectStructured.innerHTML = '<div class="inspect-empty">Select a preset chip above or click "Inspect Slots" to view Proxy Type, Implementation, Admin, Compatibility status, cast send command, and Safe Transaction Builder JSON.</div>';
    return;
  }
  const slotBadge = !j.isContract
    ? '<span class="badge crit">No Bytecode</span>'
    : j.upgradeable
      ? '<span class="badge warn">' + esc(j.slotSummary) + '</span>'
      : '<span class="badge ok">' + esc(j.slotSummary) + '</span>';
  const adminBadge = j.adminType === 'EOA (Single Key)'
    ? '<span class="badge warn">EOA (Single Key)</span>'
    : j.proxyAdmin
      ? '<span class="badge cyan">' + esc(j.adminType) + '</span>'
      : '<span class="badge neutral">None</span>';
  const implHtml = j.implementation
    ? '<span class="hash-cell"><span>' + shortHex(j.implementation, 10, 6) + '</span>' + makeCopyBtn(j.implementation, 'Copy implementation') + '</span>'
    : '<span class="muted">None detected</span>';
  const beaconHtml = j.beacon
    ? '<div class="sub">Beacon: ' + shortHex(j.beacon, 10, 6) + '</div>'
    : '';
  const adminHtml = j.proxyAdmin
    ? '<span class="hash-cell"><span>' + shortHex(j.proxyAdmin, 10, 6) + '</span>' + makeCopyBtn(j.proxyAdmin, 'Copy proxy admin') + '</span>'
    : '<span class="muted">None detected</span>';

  const compat = resolveCompatibility(j);
  const adapterLinkHtml = compat.needsAdapter
    ? '<div class="sub" style="margin-top:6px"><a href="' + esc(ADAPTER_URL) + '" target="_blank" rel="noreferrer">examples/ERC4626FlashSentinelVault.sol ↗</a></div>'
    : '';

  const policy = j.recommendedPolicy || {};
  const calldata = policy.enrollVaultCalldata || j.enrollVaultCalldata || null;
  const castCommand = j.castCommand || policy.castCommand || j.onboarding?.castCommand || null;
  const safeTxRaw = j.safeTxBuilderJson || policy.safeTxBuilderJson || j.onboarding?.safeTxBuilderJson || null;
  const safeTxStr = safeTxRaw ? (typeof safeTxRaw === 'string' ? safeTxRaw : JSON.stringify(safeTxRaw, null, 2)) : null;
  if (safeTxStr) lastSafeTxBuilderString = safeTxStr;

  let extrasHtml = '';
  if (calldata) {
    extrasHtml += '<div class="code-artifact">' +
      '<div class="artifact-head">' +
        '<span class="k">enrollVault() Calldata (' + esc(j.chain) + ')</span>' +
        '<button type="button" class="chip" data-copy="' + esc(calldata) + '">Copy Calldata</button>' +
      '</div>' +
      '<div class="artifact-pre">' + esc(calldata) + '</div>' +
    '</div>';
  }
  if (castCommand) {
    extrasHtml += '<div class="code-artifact cyan-border">' +
      '<div class="artifact-head">' +
        '<span class="k">CLI · Foundry cast send Command</span>' +
        '<button type="button" class="chip" data-copy="' + esc(castCommand) + '">Copy cast Command</button>' +
      '</div>' +
      '<div class="artifact-pre">' + esc(castCommand) + '</div>' +
    '</div>';
  }
  if (safeTxStr) {
    extrasHtml += '<div class="code-artifact emerald-border">' +
      '<div class="artifact-head">' +
        '<span class="k">Multisig · Gnosis Safe Transaction Builder JSON</span>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" class="chip" data-copy="' + esc(safeTxStr) + '">Copy Safe JSON</button>' +
          '<button type="button" class="chip" data-download-safe="1">Download JSON</button>' +
        '</div>' +
      '</div>' +
      '<div class="artifact-pre">' + esc(safeTxStr) + '</div>' +
    '</div>';
  }
  if (!calldata && !castCommand && !safeTxStr) {
    extrasHtml += '<div class="code-artifact">' +
      '<div class="artifact-head"><span class="k">Enrollment Calldata &amp; Multisig Artifacts</span><span class="badge neutral">' + (policy.registryAddress ? 'Awaiting SafeHarbor' : 'Read-Only Network') + '</span></div>' +
      '<div class="sub" style="margin-top:0">' + esc(j.recommendedAction || '') + '</div>' +
    '</div>';
  }

  inspectStructured.innerHTML =
    '<div class="inspect-grid">' +
      '<div class="inspect-tile"><div class="k">Proxy Type</div><div class="inspect-val">' + esc(j.proxyStandard) + '</div><div style="margin-top:6px">' + slotBadge + '</div></div>' +
      '<div class="inspect-tile"><div class="k">Implementation</div><div class="inspect-val">' + implHtml + '</div>' + beaconHtml + '<div class="sub">' + esc(j.chain) + ' · ' + esc(j.bytecodeBytes) + ' B</div></div>' +
      '<div class="inspect-tile"><div class="k">Proxy Admin</div><div class="inspect-val">' + adminHtml + '</div><div style="margin-top:6px">' + adminBadge + '</div></div>' +
      '<div class="inspect-tile"><div class="k">Shield Compatibility</div><div style="margin-top:6px"><span class="badge ' + esc(compat.badgeClass) + '">' + esc(compat.label) + '</span></div>' + adapterLinkHtml + '<div class="sub">' + esc(compat.note) + '</div></div>' +
    '</div>' +
    extrasHtml;
}

function resetInspection() {
  scanRequest += 1;
  lastInspect = null;
  lastSafeTxBuilderString = null;
  updateEnrollment();
  renderStructuredInspect(null);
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
  inspectStructured.innerHTML = '<div class="inspect-empty">Querying live JSON-RPC storage slots…</div>';
  try {
    const params = new URLSearchParams({ chain, address });
    if (safeHarbor) params.set('safeHarbor', safeHarbor);
    const r = await fetch('/api/inspect?' + params.toString());
    const j = await readApiJson(r);
    if (request !== scanRequest) return;
    lastInspect = j;
    updateEnrollment();
    renderStructuredInspect(j);
    out.textContent = JSON.stringify(j, null, 2);
  } catch (e) {
    if (request === scanRequest) {
      inspectStructured.innerHTML = '<div class="inspect-empty txt-red">Inspection error: ' + esc(e.message) + '</div>';
      out.textContent = 'Inspection error: ' + e.message;
    }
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
    const receipts = Array.isArray(data.receipts) ? data.receipts : [];
    const networks = new Set(receipts.filter((receipt) => receipt.confirmed).map((receipt) => receipt.network)).size;
    status.className = 'badge proof-summary ' + (data.allConfirmed ? 'ok' : 'warn');
    status.textContent = data.confirmedCount + '/' + data.totalChecked + ' CONFIRMED · ' + networks + ' networks';
    pre.textContent = JSON.stringify(data, null, 2);
    details.hidden = false;
  } catch (e) {
    status.className = 'badge crit proof-summary';
    status.textContent = 'Verification error: ' + e.message;
  } finally {
    button.disabled = false;
  }
});

async function loadEvmIncidents() {
  const tb = document.getElementById('evmIncidentsBody');
  tb.innerHTML = '<tr><td colspan="6" class="muted">Reading incident storage from Base, Ethereum Cross-Chain, and Dynamic Vault Shields…</td></tr>';
  try {
    const response = await fetch('/api/incidents');
    const d = await response.json();
    if (!response.ok) throw new Error(d.error || 'Incident request failed');
    const list = Array.isArray(d.incidents) ? d.incidents : [];
    tb.innerHTML = list.map((inc) => {
      const weiNum = Number(inc.evacuatedWei);
      const ethAmt = Number.isFinite(weiNum) ? (weiNum / 1e18).toFixed(4) : '—';
      const originLine = inc.originToCallbackSeconds == null
        ? ''
        : '<div><strong class="txt-emerald">Origin → Callback ' + esc(inc.originToCallbackSeconds) + 's</strong> <span class="sub">(' + esc(inc.originToCallbackBasis) + ')</span></div>';
      const primaryColor = inc.originTimestamp === 0 ? 'txt-cyan' : 'txt-emerald';
      const primaryPrefix = inc.originTimestamp === 0 ? 'Lasna → Callback ' : 'Origin → Callback ';
      const shieldLine = '<div><strong class="' + primaryColor + '">' + primaryPrefix + esc(inc.endToEndSeconds) + 's</strong> <span class="sub">(' + esc(inc.latencyBasis) + ')</span></div>';
      const netLabel = String(inc.network || '');
      return '<tr>' +
        '<td><span class="badge ' + (netLabel.includes('11155111') ? 'ok' : 'cyan') + '">' + esc(netLabel) + '</span></td>' +
        '<td><strong>' + esc(inc.threatLabel) + '</strong>' + (inc.note ? '<div class="sub">' + esc(inc.note) + '</div>' : '') + '</td>' +
        '<td><span class="badge crit">' + esc(inc.threatScore) + '/100</span></td>' +
        '<td class="mono-cell">' + originLine + shieldLine + '</td>' +
        '<td class="mono-cell"><div><strong>' + esc(ethAmt) + ' ETH</strong></div><div class="sub">' + esc(inc.evacuatedWei ?? '0') + ' wei</div></td>' +
        '<td class="mono-cell">' +
          '<div class="hash-cell"><code>' + shortHex(inc.incidentId, 10, 6) + '</code>' + makeCopyBtn(inc.incidentId, 'Copy incidentId') + '</div>' +
          '<div class="hash-cell" style="margin-top:4px"><span class="sub">ev:</span><code>' + shortHex(inc.evidenceHash, 10, 6) + '</code>' + makeCopyBtn(inc.evidenceHash, 'Copy evidenceHash') + '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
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
    const protocols = Array.isArray(d.protocols) ? d.protocols : [];
    const total = protocols.length;
    const verified = protocols.filter((p) => !p.rpcError && p.upgradeable !== null).length;
    const cache = response.headers.get('X-Radar-Cache');
    status.className = 'badge proof-summary ' + (verified === total && total > 0 ? 'ok' : 'warn');
    status.textContent = verified + '/' + total + ' verified · ' + d.upgradeableCount + '/' + total +
      ' proxy slot populated · X-Radar-Cache ' + (cache ?? 'unavailable');
    tb.innerHTML = protocols.map((p) => {
      const implCell = typeof p.implementation === 'string' && p.implementation
        ? '<span class="hash-cell"><a class="mono-link" href="' + BASE_MAINNET_EXPLORER + '/address/' + esc(p.implementation) + '" target="_blank" rel="noreferrer">' + shortHex(p.implementation, 10, 6) + '</a>' + makeCopyBtn(p.implementation, 'Copy implementation') + '</span>'
        : '<span class="muted">—</span>';
      const addrHtml = typeof p.address === 'string' && p.address
        ? '<div class="hash-cell" style="margin-top:3px"><a class="mono-link" href="' + BASE_MAINNET_EXPLORER + '/address/' + esc(p.address) + '" target="_blank" rel="noreferrer">' + shortHex(p.address, 10, 6) + '</a>' + makeCopyBtn(p.address, 'Copy contract address') + '</div>'
        : '';
      return '<tr>' +
        '<td><div><strong>' + esc(p.name) + '</strong> <span class="sub">(' + esc(p.category) + ')</span></div>' + addrHtml + '</td>' +
        '<td><span class="badge ' + (p.upgradeable === false ? 'ok' : 'warn') + '">' + esc(p.proxyStandard) + '</span></td>' +
        '<td>' + implCell + '</td>' +
        '<td><span class="badge ' + (p.upgradeable === null ? 'warn' : p.upgradeable ? 'warn' : 'ok') + '">' + esc(p.slotStatus ?? '—') + '</span></td>' +
        '<td style="color:var(--text-2);font-size:12px">' + esc(p.recommendedShield ?? 'RPC verification unavailable') + '</td>' +
        '<td>' + (p.upgradeable === null ? '<span class="muted">—</span>' : '<button type="button" class="chip" data-radar-address="' + esc(p.address) + '">Inspect</button>') + '</td>' +
      '</tr>';
    }).join('');
  } catch (e) {
    status.className = 'badge crit proof-summary';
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
  inspectStructured.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.getElementById('reloadRadarBtn').addEventListener('click', loadMainnetRadar);
loadMainnetRadar();

async function connectWallet() {
  if (!window.ethereum) throw new Error('MetaMask / EIP-1193 wallet not detected.');
  const [account] = await window.ethereum.request({ method: 'eth_requestAccounts' });
  if (!account || typeof account !== 'string') throw new Error('Wallet did not provide an account.');
  document.getElementById('walletBtn').textContent = 'Connected: ' + shortHex(account, 6, 4);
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

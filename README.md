# FlashSentinel v4.0 — 1-Second Autonomous EIP-1967 Proxy-Upgrade & Liquidity Evacuation Shield

[![FlashSentinel CI](https://github.com/duybao01/flashsentinel-reactive/actions/workflows/ci.yml/badge.svg)](https://github.com/duybao01/flashsentinel-reactive/actions/workflows/ci.yml)
[![Sourcify Verified](https://img.shields.io/badge/Base_Sepolia-Sourcify_Verified_✓-14dcb2)](https://repo.sourcify.dev/84532/0x71EEf54619A98081AC8e93813C863F177DA0c74e)
[![Live Console](https://img.shields.io/badge/Live_Console-Cloudflare_Edge-38bdf8)](https://flashsentinel.tranduybaocloud2026.workers.dev)
[![Demo Video](https://img.shields.io/badge/Demo_Video-1080p_(2:19)-FF0000?logo=youtube)](https://youtu.be/9ST2IjDw1gQ)

> **Reactive Omni Buildathon Submission · Track: _Every Second Counts_**
>
> **Live Telemetry, RPC Verifier & Multi-Chain Enroller:** https://flashsentinel.tranduybaocloud2026.workers.dev
> **2-Minute 19-Second Demo Video:** https://youtu.be/9ST2IjDw1gQ
> **Live JSON Receipt Verifier (`11/11` TXs):** https://flashsentinel.tranduybaocloud2026.workers.dev/api/verify-proofs
> **Live Base Sepolia EVM Storage Ledger (`getIncident`):** https://flashsentinel.tranduybaocloud2026.workers.dev/api/incidents

![FlashSentinel Live Telemetry & 3-Hop Proof Console](docs/flashsentinel-dashboard.png)

---

## Judging Rubric Self-Verification (`Execution · Integration · Usefulness · Craft`)

| Rubric Pillar | Verifiable Proof in FlashSentinel v4.0 |
| :--- | :--- |
| **1. Execution (`Does it run?`)** | **4/4 live deployed contracts** (**Base Sepolia contracts Sourcify `exact_match` Verified ✓**) + **11/11 confirmed on-chain TX receipts** across Base Sepolia (`84532`) & Reactive Lasna Omni (`5318007`) + 3-RPC failover pool (Base Sepolia, Lasna Omni, Unichain Sepolia all live `ONLINE`). Independently verify in 1 command via `npm run verify:live` or 1 click at `/api/verify-proofs`. |
| **2. Integration (`Is Reactivity core?`)** | `FlashSentinelReactive` inherits 2026 `AbstractReactive` (`SYSTEM = 0x8888...8888`, `onlySystem`), dynamically calls `SYSTEM.subscribe(...)` **right inside `react()`** when new vaults enroll, runs on-chain allowlist filtering, and dispatches `SYSTEM.requestCallbackV_1_0` to `FlashSentinelShield` (`AbstractCallback` with `onlyServiceProvider` + `onlyCallbackSender`). |
| **3. Usefulness (`Real DeFi problem?`)** | Prevents catastrophic EIP-1967 Proxy Takeovers, ProxyAdmin Hijacks, and Rapid TVL Drains in **`1.0s` (`5` Base blocks)** vs `45s–15m` for bots/multisigs. Includes live **5-chain EIP-1967/Beacon Proxy Scanner** (Base, Base Sepolia, Unichain, Unichain Sepolia, Ethereum) + **1-click MetaMask Registry Enrollment** + interactive **"Every Second Counts" Loss Simulator**. |
| **4. Craft (`Code, tests & UX`)** | Solidity `0.8.29`, dual test suites (`npm test` Node dual-chain EVM VM + `forge test -vvv` Foundry native Solidity suite in GitHub Actions CI), strictly `block.timestamp` timers (Base 200ms compliant), gas/fund isolation, and live zero-static-trust RPC telemetry dashboard. |

---

## Measured Live End-to-End Performance (Base Sepolia ~200ms ↔ Reactive Lasna Omni)

Every scenario below was executed **live on-chain** between **Base Sepolia (`84532`)** and **Reactive Lasna Omni (`5318007`)** using the official **2026 `Reactive-Network/reactive-lib-omni`**:

| Scenario | Origin TX (Base Sepolia) | Reactive TX (Lasna Omni) | Callback TX (Base Sepolia) | Measured Loop Latency | Score & Outcome |
|---|---|---|---|---|---|
| **0. Allowlisted EIP-1967 Upgrade** | [`0xba1163...65f1`](https://sepolia.basescan.org/tx/0xba1163038b388b6cc6fdd64017a5720775a3883fd31de25eadc59843f1bd65f1) | [`0xfda316...b11a`](https://lasna.reactscan.net/tx/0xfda31620a2af626af7f558ea1c7fa55916208b9e80c5a651c2aa404c697fb11a) | *None — Ignored (Zero FP)* | Filtered in `react()` | **`0/100`** · Vault stayed **ACTIVE** |
| **1. Malicious EIP-1967 Proxy Upgrade** | [`0xd07117...c9b4`](https://sepolia.basescan.org/tx/0xd071170d306a07ef75f937fa45c9fad29457726f7f1c0a56204af1c2a34bc9b4) | [`0x846b75...315a`](https://lasna.reactscan.net/tx/0x846b75d86f07ce28d6131900f560fac240da2cf509c04b4fd64ad63a3588315a) | [`0xcdd83b...2fbb`](https://sepolia.basescan.org/tx/0xcdd83b8ea0352b6402ecc80f09fd5e042a48ed90df081d735a543dce63542fbb) | **`1s` on-chain (`5` Base blocks!)** | **`100/100`** · Frozen + **100% ETH evacuated** |
| **2. Unauthorized ProxyAdmin Change** | [`0xd15ecf...a11e`](https://sepolia.basescan.org/tx/0xd15ecfb481fa9f60a0430cd1cde2557d63ffc8b2781b414bcf3effe15a03a11e) | [`0xcff7bf...1a53`](https://lasna.reactscan.net/tx/0xcff7bf88f8f2478303b47de11f8234fe0e2123388ce91d279248a52262231a53) | [`0xb8b4c1...4b7a`](https://sepolia.basescan.org/tx/0xb8b4c1e885629bfc3e9eff96bd12a2b165a50b7969261307836b8f4281574b7a) | **`1s` on-chain · `1,389 ms` wall-clock** | **`95/100`** · Frozen + **100% ETH evacuated** |
| **3. Rapid 45% TVL Liquidity Drain** | [`0xa9c07b...4d34`](https://sepolia.basescan.org/tx/0xa9c07b2090e09dc99258df9c01fc3594c8e1a2d979ad78e3f4914500ccb34d34) | [`0x8d8d30...6f46`](https://lasna.reactscan.net/tx/0x8d8d308cc59cb9ad5a9c7a317227d425afbf0891d1ddcdeabd53679ef2b66f46) | [`0x373851...2875`](https://sepolia.basescan.org/tx/0x3738513f1e5ab24fd33f456adcfb46de1956fd1a2a2d6b57acdf1891aa9b2875) | **`1s` on-chain · `1,392 ms` wall-clock** | **`88/100`** · Frozen + **100% ETH evacuated** |

### Why Every Second Counts on Base (~200ms Blocks) & Unichain (~1s Blocks)
| Defense Approach | Detection-to-Evacuation Latency | Autonomous Fund Rescue | False-Positive Guard |
|---|---|---|---|
| Manual Multisig Response | 15 – 60 minutes (4,500 – 18,000 Base blocks) | No | Manual |
| Off-Chain Polling Bot / Webhook | 15 – 120 seconds (75 – 600 Base blocks) | Needs hot key | Off-chain script |
| **FlashSentinel (Reactive Omni)** | **`1.0s` on-chain / `~1.39s` wall-clock (`5` Base blocks)** | **Yes — atomic to SafeHarbor** | **Yes — on-chain allowlist** |

---

## Live Deployed Contract Addresses

| Contract | Network | Verified Address |
|---|---|---|
| **`MonitoredDeFiVault`** *(ERC-1967 Origin Vault)* | Base Sepolia (`84532`) | [`0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2`](https://sepolia.basescan.org/address/0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2) · [Sourcify Verified ✓](https://repo.sourcify.dev/84532/0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2) |
| **`FlashSentinelRegistry`** *(Permissionless Policy Hub)* | Base Sepolia (`84532`) | [`0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB`](https://sepolia.basescan.org/address/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) · [Sourcify Verified ✓](https://repo.sourcify.dev/84532/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) |
| **`FlashSentinelShield`** *(2026 Omni `AbstractCallback`)* | Base Sepolia (`84532`) | [`0x71EEf54619A98081AC8e93813C863F177DA0c74e`](https://sepolia.basescan.org/address/0x71EEf54619A98081AC8e93813C863F177DA0c74e) · [Sourcify Verified ✓](https://repo.sourcify.dev/84532/0x71EEf54619A98081AC8e93813C863F177DA0c74e) |
| **`FlashSentinelReactive`** *(2026 Omni `AbstractReactive`)* | Reactive Lasna Omni (`5318007`) | [`0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB`](https://lasna.reactscan.net/address/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) |
| **Immutable `SafeHarbor` Wallet** *(Rescued Liquidity)* | Base Sepolia (`84532`) | [`0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70`](https://sepolia.basescan.org/address/0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70) |
| **Reactive Omni System Contract** | Reactive Lasna Omni (`5318007`) | `0x8888888888888888888888888888888888888888` |
| **Base Sepolia Callback Proxy** | Base Sepolia (`84532`) | `0x476F44b11F5C942c58f4c8E3d0300E5710743585` |

Full machine-readable deployment proof: [`deployments/live-proof.json`](deployments/live-proof.json).

---

## Architecture (Native 2026 Reactive Omni)

```mermaid
sequenceDiagram
    participant Vault as MonitoredDeFiVault (Base Sepolia · 200ms)
    participant Reg as FlashSentinelRegistry (Base Sepolia)
    participant Omni as FlashSentinelReactive (Lasna Omni · 0x8888...8888)
    participant Proxy as Callback Proxy (0x476F...3585)
    participant Shield as FlashSentinelShield (Base Sepolia)
    participant Safe as Immutable SafeHarbor Wallet

    Reg-->>Omni: VaultEnrolled -> dynamic SYSTEM.subscribe() right inside react()
    Vault->>Vault: upgradeTo(impl) / changeAdmin() / triggerRapidDrain()
    Vault-->>Omni: Canonical EIP-1967 Upgraded / AdminChanged / LargeDrainDetected
    Omni->>Omni: react(LogRecord) onlySystem -> Allowlist check + Score (0..100)
    alt Allowlisted Upgrade or Sub-Threshold Drain
        Omni->>Omni: Emit BenignUpgradeIgnored (0 false positives)
    else Critical Threat (Score 88-100)
        Omni->>Omni: SYSTEM.requestCallbackV_1_0(84532, Shield, 800_000, payload)
        Proxy->>Shield: executeMitigation(reactiveSender, incidentId, vault, ...)
        Shield->>Shield: Verify onlyServiceProvider + onlyCallbackSender + block.timestamp cooldown
        Shield->>Vault: emergencyFreezeAndEvacuate(safeHarbor, incidentId)
        Vault->>Safe: Sweep 100% remaining ETH atomically
        Shield->>Shield: Emit ShieldExecuted(..., endToEndSeconds = 1s)
    end
```

---

## Reproducing Locally, Auditing & Verifying Live

```bash
npm install
npm test            # Compiles Solidity 0.8.29 + runs full dual-chain Omni EVM test suite
npm run verify:live # Verifies 4/4 deployed contracts + 11/11 live 3-hop receipts on Base Sepolia & Lasna
```

Foundry users can also run the included Solidity unit + fuzz suite:
```bash
forge test -vvv     # Runs test/FlashSentinel.t.sol (allowlist, evacuation, onlySystem, dynamic sub, fuzz)
```

Live testnet deployment & dashboard sync:
```bash
npm run wallet:new        # Generates gitignored testnet-only wallet in .env
npm run deploy:live       # Bridges lREACT, deploys all 4 contracts, runs all 4 scenarios
node scripts/sync-dashboard-proof.mjs && cd dashboard-worker && npx wrangler deploy
```

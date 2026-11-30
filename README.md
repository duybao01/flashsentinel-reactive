# FlashSentinel — Sub-Second Autonomous Proxy-Upgrade & Liquidity Evacuation Shield

> **Reactive Omni Buildathon Submission · Track: _Every Second Counts_**
>
> Live Telemetry & Pre-Audit Portal: **https://flashsentinel.tranduybaocloud2026.workers.dev**

---

## Why Every Second Counts on Base (~200ms Blocks)

Over **\$2B+ in DeFi exploits** stem from malicious **EIP-1967 proxy implementation upgrades**, **ProxyAdmin key takeovers**, and **rapid single-block vault drains**. On **Base Sepolia / Base Mainnet (~200ms block times)**, an attacker can upgrade an implementation and sweep 100% of vault liquidity in **under 1–2 seconds**.

Legacy monitoring stacks fail by design:
| Defense Approach | Detection-to-Mitigation Latency | Autonomous Fund Evacuation | False-Positive Filtering | Single Point of Failure |
|---|---|---|---|---|
| **Manual Multisig / Incident Response** | 15 – 60 minutes | No | Manual | Human latency |
| **Off-Chain Polling Bot / Webhook** | 15 – 120 seconds | Needs hot key | Off-chain script | Server / RPC downtime |
| **FlashSentinel (Reactive Omni)** | **~1 – 3 seconds (on-chain)** | **Yes (atomic to SafeHarbor)** | **Yes (ReactVM allowlist)** | **None (decentralized RVM)** |

---

## Architecture (Bidirectional Base Sepolia ↔ Reactive Lasna)

```mermaid
sequenceDiagram
    participant Vault as MonitoredDeFiVault (Base Sepolia · 200ms)
    participant Reg as FlashSentinelRegistry (Base Sepolia)
    participant RVM as FlashSentinelReactive (Lasna · 5318007)
    participant Proxy as Callback Proxy (0x476F...3585)
    participant Shield as FlashSentinelShield (Base Sepolia)
    participant Safe as Immutable SafeHarbor Wallet

    Reg-->>RVM: VaultEnrolled / AllowlistUpdated (Dynamic Policy Sync)
    Vault->>Vault: upgradeTo(impl) / changeAdmin() / triggerRapidDrain()
    Vault-->>RVM: Emit EIP-1967 Upgraded / AdminChanged / LargeDrainDetected
    RVM->>RVM: react(LogRecord) -> Allowlist check + Threat Score (0..100)
    alt Allowlisted Upgrade or Sub-Threshold Drain
        RVM->>RVM: Emit BenignUpgradeIgnored (0 false positives)
    else Critical Threat (Score 88-100)
        RVM-->>Proxy: Emit Callback(84532, Shield, 800_000, executeMitigation)
        Proxy->>Shield: executeMitigation(rvmId, incidentId, vault, threatType, score, ...)
        Shield->>Shield: Verify authorizedSenderOnly + rvmIdOnly + block.timestamp cooldown
        Shield->>Vault: emergencyFreezeAndEvacuate(safeHarbor, incidentId)
        Vault->>Safe: Sweep 100% remaining ETH atomically
        Shield->>Shield: Emit ShieldExecuted(..., originTs, reactiveTs, callbackTs, endToEndSeconds)
    end
```

### Engineering Highlights
1. **Strictly `block.timestamp`-Based Timers (Base Sepolia 200ms Compliance):** Zero `block.number` cooldowns or deadlines anywhere in the stack. Cooldowns, replay protection, and on-chain loop latency (`callbackTimestamp - originTimestamp`) all use `uint64(block.timestamp)`.
2. **Official `Reactive-Network/reactive-lib` Integration:**
   - `FlashSentinelReactive` inherits `AbstractReactive` (`if (!vm)` subscription guard + `vmOnly` `react()` + `rnOnly` dynamic `subscribeVault()` / `unsubscribeVault()`).
   - `FlashSentinelShield` inherits `AbstractCallback` with dual authentication (`authorizedSenderOnly` against Base Sepolia Callback Proxy `0x476F44b11F5C942c58f4c8E3d0300E5710743585` + `rvmIdOnly(rvmId)`).
3. **Zero False Positives via On-Chain ReactVM Policy State:** `FlashSentinelReactive` mirrors allowlisted implementations and drain thresholds from `FlashSentinelRegistry`. Pre-audited upgrades emit `BenignUpgradeIgnored` without pausing the protocol.
4. **Strict Gas / User-Fund Isolation:** Evacuated funds transfer directly from `MonitoredDeFiVault` to the user's immutable `SafeHarbor` address so `FlashSentinelShield`'s ETH balance stays 100% isolated for Reactive Callback Proxy gas reimbursement (`pay()` / `coverDebt()`).

---

## Contract Suite

| Contract | Chain | Role |
|---|---|---|
| `contracts/MonitoredDeFiVault.sol` | Base Sepolia (`84532`) | ERC-1967 storage-compliant upgradeable vault with canonical `Upgraded`, `AdminChanged`, `LargeDrainDetected` events & `onlyShield` atomic freeze/evacuation |
| `contracts/FlashSentinelRegistry.sol` | Base Sepolia (`84532`) | Permissionless vault enrollment, `SafeHarbor` registration, allowlist & drain-bps policy hub |
| `contracts/FlashSentinelShield.sol` | Base Sepolia (`84532`) | Official `AbstractCallback` receiver authenticating Reactive Callback Proxy + `rvmId`, recording tamper-proof on-chain loop latency |
| `contracts/FlashSentinelReactive.sol` | Reactive Lasna (`5318007`) | Official `AbstractReactive` RVM threat classifier, allowlist filter, dynamic policy sync & cross-chain `Callback` dispatcher |

---

## Quickstart & Verification

### 1. Compile & Run Full Dual-Chain Local EVM Test Suite (7 End-to-End Scenarios)
```bash
npm install
npm test
```
Tests verify: EIP-1967 raw storage slots, allowlist zero-false-positive filtering, malicious proxy upgrade evacuation (`1.5 ETH` rescued), unauthorized caller / wrong `rvmId` reverts, incident replay protection, `block.timestamp` cooldown enforcement, rogue `AdminChanged` evacuation (`0.8 ETH` rescued), sub-threshold vs rapid drain (`2.0 ETH` rescued), and dynamic `VaultEnrolled` ReactVM policy sync.

Foundry users can also compile directly with `forge build` (`foundry.toml` included).

### 2. Deploy Live to Base Sepolia + Reactive Lasna & Record Verified TX Proofs
```bash
# 1. Generate a fresh testnet-only wallet (writes gitignored .env; never prints private key)
npm run wallet:new

# 2. Drip >= 0.05 free Base Sepolia ETH to PUBLIC_DEPLOYER_ADDRESS
#    (deploy script automatically bridges 0.02 Base Sepolia ETH -> 2 lREACT via official faucet 0x2afa...5967)

# 3. Deploy all 4 contracts & execute all 4 live cross-chain scenarios with measured ms latency
npm run deploy:live

# 4. Sync live TX hashes into Cloudflare Workers Telemetry Dashboard & redeploy
node scripts/sync-dashboard-proof.mjs
cd dashboard-worker && npx wrangler deploy
```

---

## Live Deployed Contracts & Measured Latency Proofs

*(Populated automatically from `deployments/live-proof.json` after `npm run deploy:live`)*

- **Base Sepolia Callback Proxy:** `0x476F44b11F5C942c58f4c8E3d0300E5710743585`
- **Reactive Lasna System Contract:** `0x0000000000000000000000000000000000fffFfF`
- **Live Edge Telemetry & Proxy Scanner:** https://flashsentinel.tranduybaocloud2026.workers.dev

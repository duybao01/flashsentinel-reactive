# FlashSentinel — Autonomous Cross-Chain Reactive Omni Circuit-Breaker

FlashSentinel uses on-chain Reactive Omni (`0x8888...8888`) to call `SYSTEM.subscribe()` inside `react()`. In the testnet demonstrations, it evacuated Base Sepolia L2 vaults in **1s–2s** and an Ethereum Sepolia L1 treasury in **10s**, measured from origin to callback block timestamps, with **zero off-chain bots**.

**Zero-Key Verify:** `git clone https://github.com/duybao01/flashsentinel-reactive.git && cd flashsentinel-reactive && npm ci && npm run verify:live`
**Live Console:** https://flashsentinel.tranduybaocloud2026.workers.dev · **Demo Video:** https://youtu.be/9ST2IjDw1gQ · ![3-Chain Proof Architecture](docs/architecture-proof.png)

## Verified Live Proof Table (`19/19` Receipts · `11/11` Contracts · `8/8` Sourcify `exact_match`)
| Route / Scenario | Origin TX | Reactive TX (Lasna `5318007`) | Callback TX (Dest) | True Block Delta & Swept ETH |
|---|---|---|---|---|
| **Dynamic `SYSTEM.subscribe()` (Vault #2)** | [Enroll `0x64d3e3...0911`](https://eth-sepolia.blockscout.com/tx/0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911) · [Attack `0x138f63...33b9`](https://eth-sepolia.blockscout.com/tx/0x138f6308557ac0ad6e574900499acc75ee4893980098c8ade77566a5d8e333b9) | [Sub `0x8f1c12...f492`](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492) · [Detect `0x0517ed...c913`](https://lasna.reactscan.net/tx/0x0517edfb60d02907586121b4f6dfaaac2d7a48e2e4e80e23ab5df49091b0c913) | [`0x4fea70...a2a5`](https://eth-sepolia.blockscout.com/tx/0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5) | **12s** (1 L1 blk) · **0.0003 ETH** · 0 Lasna admin TXs |
| **Base L2 → Eth L1 Contagion Evacuation** | [`0x359ab6...88f3`](https://base-sepolia.blockscout.com/tx/0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3) | [`0x332118...99e5`](https://lasna.reactscan.net/tx/0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5) | [`0xffa2a0...3af7`](https://eth-sepolia.blockscout.com/tx/0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7) | **10s** Origin→Cb (`11s` Lasna→Cb Shield) · **0.0005 ETH** |
| **Base L2 Malicious EIP-1967 Upgrade** | [`0x672f66...5ce4`](https://base-sepolia.blockscout.com/tx/0x672f66a726b78ba9c55876c0ac4d954e78448ce1ef60f3dab1d29c384a135ce4) | [`0xbdddc7...22f8`](https://lasna.reactscan.net/tx/0xbdddc717b94656b73533071f74e10940d496990d35ef1c6db1d68c0bad6e22f8) | [`0xa3511a...3e00`](https://base-sepolia.blockscout.com/tx/0xa3511abaa0112c4e295689b2435e7194f71d9e75684c91f97e586b4cee993e00) | **1s** (7 Base blks) · **0.0005 ETH** · Score 100 |
| **Base L2 ProxyAdmin + Rapid Drain*** | [Admin `0x6f53d3...ce78`](https://base-sepolia.blockscout.com/tx/0x6f53d31027b2c255848b06c4f6be6b295d6fd0c1a897c9a3fd37f6588a43ce78) · [Drain `0xeda5a6...2532`](https://base-sepolia.blockscout.com/tx/0xeda5a6aff150b9547a7161459841d0bcea7fd4fdc7dc4498ecc622f6a6fc2532) | [`0x3b8a5b...c10b`](https://lasna.reactscan.net/tx/0x3b8a5b3d798bfe7f7b06b0c0a2552afd2b06d199c782c409ee1dbd846d0ec10b) · [`0x55d00b...45a3`](https://lasna.reactscan.net/tx/0x55d00be899bbe8b6b08445fa3675227311db8a9ef71f9722ebf2055197a545a3) | [`0x284ba6...f743`](https://base-sepolia.blockscout.com/tx/0x284ba6bf1544c1e6b022ee5a0d37d0818805b7389519c1599db8a0c803a3f743) · [`0x304f46...b68f`](https://base-sepolia.blockscout.com/tx/0x304f464aff10c4c1005368bb0b86f743f733f33dbbd3af3a638500dc18d2b68f) | **2s** (8 blks) / **1s** (7 blks) · **0.0003 ETH** each |
| **Base L2 Allowlisted Upgrade** | [`0xfddaff...7bcf`](https://base-sepolia.blockscout.com/tx/0xfddaff6683d1484117206d103d11508cfd847e7537a384c7bb90f61826137bcf) | [`0xdc1c9c...9a5b`](https://lasna.reactscan.net/tx/0xdc1c9c7fe4af46c1ea611bdd6bacb34bd47747b382148eab70382a0842e69a5b) | *None (0 callbacks)* | **Filtered in `react()`** (`BenignUpgradeIgnored`) |
*\*Demo drain (`triggerRapidDrain`) emits an owner-triggered `LargeDrainDetected` signal while retaining vault ETH so the live Reactive callback executes a real `0.0003 ETH` freeze + sweep (not a fake token drain).*

## Honest Threat Model & Production Hardening
- **Asynchronous scope:** Reactive callbacks block multi-block drains, staged upgrades, and cross-chain L2→L1 treasury contagion (`Base -> Eth`); they cannot prevent an atomic same-TX drain inside a compromised implementation.
- **Callback access control:** `FlashSentinelReactive.react()` enforces `onlySystem` (`0x8888...8888`); `FlashSentinelShield.executeMitigation()` enforces `onlyServiceProvider` (Callback Proxy) + `onlyCallbackSender` (exact Lasna sender), and vaults restrict evacuation to `onlyShield`.
- **Live cooldown:** All three Shields have `cooldownSeconds = 5` per vault. The proof table records earlier scenario runs. Read back the current setting and verify the three update receipts with `npm run verify:live`. [Base Shield](https://base-sepolia.blockscout.com/tx/0x2d67d0b7fb0902460389e1d08ef3031950bcd896b051a3d3b6d1af98bc1fc480) · [Ethereum L1 Shield](https://eth-sepolia.blockscout.com/tx/0x949968f45f6c96768c63a4f65ae76a12ea16fc360604164781f8f3a4eb4d7e1f) · [Ethereum Dynamic Shield](https://eth-sepolia.blockscout.com/tx/0x05eb7770214d2ea0ef8f6044d4455c4f6aa90d377e8d95a8af1f60fbb19be7f3)
- **Testnet harness:** The live registry requires vault or vault-owner consent for enrollment. Enrollment has no bond. `MonitoredDeFiVault` is a demo vault with a governance reset.
- **Production hardening:** Charge an enrollment bond or fund a per-vault gas tank to protect shared lREACT and ETH reserves. Add a `whenNotFrozen` guard and reconcile per-user balances before re-arming a vault. Allowlist authorized governance rotations with `allowlistedAdmins`.
- **L1 timestamp provenance:** The cross-chain Shield records `originTimestamp = 0` and uses the Lasna timestamp for its **11s** latency field. The origin and callback receipts give the **10s** Base-to-Ethereum delta. Carry the origin timestamp through the callback payload in a future deployment.

---

## 60-Second Judge Verification Checklist

| Time | Check | Expected result |
|---|---|---|
| 0–15s | Run `npm run verify:live` (zero keys). For receipt status only, open [`/api/verify-proofs`](https://flashsentinel.tranduybaocloud2026.workers.dev/api/verify-proofs). | `11/11` contracts, `19/19` scenario receipts, decoded logs, incident IDs, evacuated wei, block-timestamp deltas, and `3/3` Shield cooldowns checked. |
| 15–30s | Inspect Vault #2 Enroll (`0x64d3e3...0911`), Lasna Subscribe (`0x8f1c12...f492`), and Eth Callback (`0x4fea70...a2a5`). | `VaultEnrolled` triggers `PolicySyncedAndSubscribed` + 3x `SYSTEM.subscribe()` inside `react()`, then auto-evacuates `0.0003 ETH` in `12s` (1 L1 block). |
| 30–45s | Inspect [`/api/incidents`](https://flashsentinel.tranduybaocloud2026.workers.dev/api/incidents) and [`/api/mainnet-radar`](https://flashsentinel.tranduybaocloud2026.workers.dev/api/mainnet-radar). | Live EVM `getIncident()` storage on Base + Eth Sepolia (`10s` Origin→Callback vs `11s` Lasna→Callback Shield record) and `8/8` live Base Mainnet proxy slot reads. |
| 45–60s | Click **Export Judge Proof JSON** on the [live console](https://flashsentinel.tranduybaocloud2026.workers.dev). | Downloads live RPC telemetry, verified receipts, EVM incident storage, and Base Mainnet radar output. |

## Three-Network Reactive Omni Architecture

```mermaid
flowchart LR
  subgraph Base["Base Sepolia L2 · 84532"]
    BV["Monitored vault"]
    BS["Base Shield"]
    BH["Base SafeHarbor"]
    BS -->|"freeze + sweep"| BV --> BH
  end
  subgraph Lasna["Reactive Lasna Omni · 5318007"]
    R["Sentinel and cross-chain route · react() / onlySystem"]
    D["DynamicReactive · react() / onlySystem"]
    S["SYSTEM.subscribe() · vault address + threat topics"]
    D -->|"first enrollment"| S
  end
  subgraph Eth["Ethereum Sepolia L1 · 11155111"]
    ER["Ethereum Registry"]
    EV["Post-deploy Vault #2"]
    LS["L1 and Dynamic Shields"]
    T["Companion Treasury"]
    EH["Ethereum SafeHarbor"]
    LS -->|"freeze + sweep"| T --> EH
    LS -->|"freeze + sweep"| EV --> EH
  end
  BV -->|"Upgraded / AdminChanged / LargeDrainDetected"| R
  R -->|"requestCallbackV_1_0 → Base callback proxy"| BS
  R -->|"requestCallbackV_1_0 → Ethereum callback proxy"| LS
  ER -->|"VaultEnrolled"| D
  S -.->|"watch Vault #2"| EV
  EV -->|"subscribed threat log"| D
  D -->|"requestCallbackV_1_0 → Ethereum callback proxy"| LS
```

## Drop-In Solidity SDK (`contracts/interfaces/IFlashSentinelGuard.sol`)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {FlashSentinelProtected} from "./contracts/interfaces/IFlashSentinelGuard.sol";

contract MyDeFiVault is FlashSentinelProtected {
    address public immutable owner;

    constructor(address shield, address safeHarbor) FlashSentinelProtected(shield, safeHarbor) {
        owner = msg.sender;
    }

    function deposit() external payable whenNotSentinelFrozen {}
}
```

Compile-check this snippet directly against the repository root with `solc` (`0` errors, `0` warnings). On supported testnets, the vault deployer calls `FlashSentinelRegistry.enrollVault(...)` with the same SafeHarbor address. `FlashSentinelReactive` handles `VaultEnrolled` and executes `SYSTEM.subscribe(...)` inside `react()` with zero Lasna admin transactions.

## Live Deployed Contracts (`11/11` Live · `8/8` Sourcify `exact_match`)

| Contract | Network | Verified Address |
|---|---|---|
| **`MonitoredDeFiVault`** *(L2 Origin Vault)* | Base Sepolia (`84532`) | [`0x5fb5e8a9F5e6C2FC78c35BE216320058E786D4b2`](https://sepolia.basescan.org/address/0x5fb5e8a9F5e6C2FC78c35BE216320058E786D4b2) · [Sourcify Exact ✓](https://repo.sourcify.dev/84532/0x5fb5e8a9F5e6C2FC78c35BE216320058E786D4b2) |
| **`FlashSentinelRegistry`** *(L2 Policy Hub)* | Base Sepolia (`84532`) | [`0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994`](https://sepolia.basescan.org/address/0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994) · [Sourcify Exact ✓](https://repo.sourcify.dev/84532/0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994) |
| **`FlashSentinelShield`** *(L2 `AbstractCallback`)* | Base Sepolia (`84532`) | [`0xA2A28243a9aeD0439144F07755F924F61e1bCC2F`](https://sepolia.basescan.org/address/0xA2A28243a9aeD0439144F07755F924F61e1bCC2F) · [Sourcify Exact ✓](https://repo.sourcify.dev/84532/0xA2A28243a9aeD0439144F07755F924F61e1bCC2F) |
| **`FlashSentinelReactive`** *(L2 → L2 Sentinel)* | Reactive Lasna (`5318007`) | [`0x73551143E8eff0f21c569716E5C43Eb7D2a5B397`](https://lasna.reactscan.net/address/0x73551143E8eff0f21c569716E5C43Eb7D2a5B397) |
| **`CrossChainReactive`** *(Base L2 → Eth L1)* | Reactive Lasna (`5318007`) | [`0xCF42a4A324868B04b08CD31E0BEF0C47C527DaF6`](https://lasna.reactscan.net/address/0xCF42a4A324868B04b08CD31E0BEF0C47C527DaF6) |
| **`L1 Companion Treasury Vault`** | Eth Sepolia (`11155111`) | [`0x62D030c2Df631ed1e677d05e2D4Ed67f9f070281`](https://sepolia.etherscan.io/address/0x62D030c2Df631ed1e677d05e2D4Ed67f9f070281) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0x62D030c2Df631ed1e677d05e2D4Ed67f9f070281) |
| **`L1 FlashSentinelRegistry`** | Eth Sepolia (`11155111`) | [`0xdEcad357135aD202cAa3d6c2300423e0b2ABd9c3`](https://sepolia.etherscan.io/address/0xdEcad357135aD202cAa3d6c2300423e0b2ABd9c3) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0xdEcad357135aD202cAa3d6c2300423e0b2ABd9c3) |
| **`L1 FlashSentinelShield`** | Eth Sepolia (`11155111`) | [`0x3eCC00cFc2affd17932daf42fBf48378372d2339`](https://sepolia.etherscan.io/address/0x3eCC00cFc2affd17932daf42fBf48378372d2339) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0x3eCC00cFc2affd17932daf42fBf48378372d2339) |
| **`DynamicReactive`** *(Runtime `SYSTEM.subscribe()`)* | Reactive Lasna (`5318007`) | [`0xBF960B0e1600d5580224bcd808A1b28444D43C02`](https://lasna.reactscan.net/address/0xBF960B0e1600d5580224bcd808A1b28444D43C02) |
| **`DynamicShield`** *(Post-Deploy Evacuation)* | Eth Sepolia (`11155111`) | [`0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994`](https://sepolia.etherscan.io/address/0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994) |
| **`Post-Deployment Vault #2`** *(0-Admin Onboard)* | Eth Sepolia (`11155111`) | [`0x4639D3D1ACec392d08D779C0cD24bBd0242CA433`](https://sepolia.etherscan.io/address/0x4639D3D1ACec392d08D779C0cD24bBd0242CA433) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0x4639D3D1ACec392d08D779C0cD24bBd0242CA433) |
| **Immutable `SafeHarbor` Wallet** | Base + Eth Sepolia | [`0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70`](https://sepolia.etherscan.io/address/0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70) |

Machine-readable deployment proof: [`deployments/live-proof.json`](deployments/live-proof.json).

## Reproducing Locally & Verifying Live

```bash
npm ci
npm run verify:live           # Zero-key deep verifier: 11/11 contracts, 19/19 receipts, logs, deltas, and 3 cooldowns
npm test                      # Compiles Solidity 0.8.29 and runs 14 Node EVM & Worker tests
forge test -vvv --gas-report  # Runs 20 Foundry unit & fuzz tests (verified in GitHub Actions CI)
```

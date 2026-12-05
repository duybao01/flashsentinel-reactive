# FlashSentinel v6.0 APEX — Autonomous 3-Network Cross-Chain & Self-Expanding Reactive Omni Shield

[![FlashSentinel CI](https://github.com/duybao01/flashsentinel-reactive/actions/workflows/ci.yml/badge.svg)](https://github.com/duybao01/flashsentinel-reactive/actions/workflows/ci.yml)
[![Sourcify Verified](https://img.shields.io/badge/Sourcify-8%2F8_Exact_Match_%28Base_+_Eth%29-00f5d4)](https://repo.sourcify.dev/11155111/0x1aB816Aed6c9d8a8Ad6Fae3484Fe5aaaA8f3CAce)
[![Live Console](https://img.shields.io/badge/Live_Console-Cloudflare_Edge-38bdf8)](https://flashsentinel.tranduybaocloud2026.workers.dev)
[![Demo Video](https://img.shields.io/badge/Demo_Video-1080p_%282:19%29-FF0000?logo=youtube)](https://youtu.be/9ST2IjDw1gQ)

> **Reactive Omni Buildathon Submission · Track: _Every Second Counts_**
>
> **Live 3-Network Console, Base Mainnet Proxy Radar & Multi-Chain Enroller:** https://flashsentinel.tranduybaocloud2026.workers.dev
> **Live JSON Receipt Verifier (`19/19` TXs across 3 chains):** https://flashsentinel.tranduybaocloud2026.workers.dev/api/verify-proofs
> **Live Base Mainnet Top-8 DeFi Proxy Risk Matrix (`eth_getStorageAt`):** https://flashsentinel.tranduybaocloud2026.workers.dev/api/mainnet-radar
> **Live EVM Storage Ledger (Base Sepolia + Eth Sepolia `getIncident`):** https://flashsentinel.tranduybaocloud2026.workers.dev/api/incidents

![FlashSentinel v6.0 APEX — 3-Network Cross-Chain & Self-Expanding Reactive Omni Console](docs/flashsentinel-dashboard.png)

---

## 60-Second Judge Verification Checklist

| Time | Check | Expected result |
|---|---|---|
| 0–15s | Open the [live console](https://flashsentinel.tranduybaocloud2026.workers.dev) and click **Verify All 19 TX Receipts Live On-Chain**. | `19/19 CONFIRMED · 3 networks`. Expand **Raw verification JSON** for receipt hashes and block numbers. |
| 15–30s | Open the Vault #2 **Enroll**, Lasna subscription, and Ethereum callback receipts in the execution ledger. | Enrollment precedes `PolicySyncedAndSubscribed`. A later callback freezes the vault and sweeps 0.0003 testnet ETH. |
| 30–45s | Check the **Base Mainnet** radar badge and click **Generate Policy**. | A complete scan shows `8/8 verified · 6/8 upgradeable` and the `X-Radar-Cache` state. The scanner opens a read-only mainnet policy. |
| 45–60s | Click **Export Judge Proof JSON**. | Download contains telemetry, verified receipts, the incident ledger, and mainnet radar results. |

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

Each destination Shield authenticates the callback proxy with `onlyServiceProvider` and the configured Reactive sender with `onlyCallbackSender`. The Base → Ethereum route evacuates a separate Ethereum treasury to its local SafeHarbor.

## Base 200 ms vs. an Off-Chain Keeper

Base Flashblocks provide preconfirmations about every 200 ms. The simulator uses that interval to illustrate exposure. Its fixed $10M TVL example assumes a loss of 1.2% of initial TVL per interval, capped at 100%. [Base Flashblocks RPC documentation](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_getTransactionCount)

| Response | Delay used | 200 ms intervals | Modeled loss | Modeled funds remaining |
|---|---:|---:|---:|---:|
| FlashSentinel, recorded Base Sepolia upgrade demo | 1.0 s | 1.0 ÷ 0.2 = 5 | 6% | $9.4M |
| Off-chain keeper, assumed response time | 45 s | 45 ÷ 0.2 = 225 | 100% (capped from 270%) | $0 |

The keeper row is a scenario assumption. The receipt table below gives the measured demo results.

![FlashSentinel Live Base Mainnet Top-8 DeFi Proxy Risk Matrix & Multi-Chain Scanner](docs/flashsentinel-radar.png)

## Security Invariants & Honest Threat Model

- **Checks–effects–interactions (CEI).** The Shield validates the callback, policy, replay ID, and cooldown, then records the incident ID and mitigation timestamp before calling the vault. The vault marks itself frozen before sending ETH. A failed transfer reverts the mitigation.
- **Gas isolation.** The vault sends ETH directly to SafeHarbor. The [Foundry fuzz test](test/FlashSentinel.t.sol#L344) varies the deposited amount and checks that SafeHarbor receives that amount and the Shield’s callback gas reserve stays unchanged.
- **Replay and cooldown.** The incident ID includes the source chain, vault, transaction hash, log index, and event topic. The Shield rejects processed IDs and enforces a per-vault `block.timestamp` cooldown in seconds.
- **Testnet enrollment.** The first caller to `Registry.enrollVault()` becomes the policy owner and can choose the SafeHarbor. The registry checks policy ownership on later changes. Mainnet deployment would require verified vault `Ownable` authority or EIP-712 consent from an authorized vault owner, binding the policy fields, vault, chain, registry, nonce, and deadline. The console exposes mainnet inspection as read-only.
- **Coverage and trust.** Mitigation requires a subscribed event, a reachable and funded callback path, and a vault that honors its configured Shield. A drain completed before the callback can exhaust the vault. The Base Mainnet radar reads proxy storage and reports heuristic risk.

## Judging Rubric Self-Verification (`Execution · Integration · Usefulness · Craft`)

| Rubric Pillar | Verifiable Proof in FlashSentinel v6.0 APEX |
| :--- | :--- |
| **1. Execution (`Does it run?`)** | **11/11 live deployed contracts** (**8/8 Base Sepolia + Ethereum Sepolia contracts Sourcify `exact_match` Verified ✓**) + **19/19 confirmed live on-chain TX receipts** across **3 real blockchains** (**Base Sepolia `84532`**, **Reactive Lasna Omni `5318007`**, and **Ethereum Sepolia `11155111`**). Independently verify in 1 command via `npm run verify:live` or 1 click at `/api/verify-proofs`. |
| **2. Integration (`Is Reactivity core?`)** | After `DynamicReactive` was deployed, Ethereum Sepolia Vault #2 was enrolled and Lasna emitted `PolicySyncedAndSubscribed` (`0x650c41...acdc`) with zero Lasna admin transactions. A separate Base L2 → Ethereum L1 evacuation recorded 9.36s wall-clock time to callback. |
| **3. Usefulness (`Real DeFi problem?`)** | Demo mitigations cover unallowlisted EIP-1967 upgrades, unauthorized admin changes, and rapid-drain signals. The console includes a Base Mainnet proxy radar and a loss simulator. |
| **4. Craft (`Code, tests & UX`)** | Solidity `0.8.29`, dual test suites (`npm test` Node dual-chain Omni VM + **`forge test -vvv --gas-report` 10/10 Foundry tests including Gas/Fund Isolation Fuzz Invariant + 256 fuzz runs** in GitHub Actions CI), strictly `block.timestamp` timers, and interactive 3-hop animated packet trace console with 1-click Judge Proof JSON export. |

---

## Measured Live End-to-End Execution Proof (`19/19` Confirmed Receipts Across 3 Networks)

Every scenario below was executed **live on-chain** using the official **2026 `Reactive-Network/reactive-lib-omni`**:

| Scenario | Origin TX | Reactive TX (Lasna Omni `5318007`) | Callback TX (Destination) | Measured Impact & Latency | Score |
|---|---|---|---|---|---|
| **★ ZERO-ADMIN DYNAMIC RUNTIME `SYSTEM.subscribe()` in `react()` (Post-Deploy Vault #2)** | Enroll [`0x0d500f...8a63`](https://sepolia.etherscan.io/tx/0x0d500fd763d69d114976658eafb445b6c26e68101d81c5692a166ef055f88a63) · Attack [`0x0cc520...3f02`](https://sepolia.etherscan.io/tx/0x0cc5207b6bcee9a447923130b2ac4aaaeb7afb306cf61a5d51dc788e60613f02) | Subscribe [`0x650c41...acdc`](https://lasna.reactscan.net/tx/0x650c417d8be246ea9bc7ba6231e5fba99a1d4bac7a7ad0cbb5d2399a6afeacdc) · Detect [`0xb0b9b9...5a5f`](https://lasna.reactscan.net/tx/0xb0b9b93d6c7665b70d724cb3bfe167b1541ddb8ba46d46658ee50e542d6e5a5f) | [`0xcea5ba...13c4`](https://sepolia.etherscan.io/tx/0xcea5bae3924ed67fb452bd0e15cd3da1404a826f1040e6a8187c5f9e2dcc13c4) *(Eth L1)* | **`0` admin TXs on Lasna · `0.0003 ETH` rescued · Frozen in 2 L1 blocks (`12.0s`)** | **`100/100`** |
| **★ TRUE 3-CHAIN CROSS-ORIGIN: Base L2 (`84532`) Proxy Exploit → Eth L1 (`11155111`) Evacuation** | [`0xdda6ef...c789`](https://sepolia.basescan.org/tx/0xdda6efbbfdedefcb4eeb66f90f6d12a5bfb78878487e03322541ea732dccc789) *(Base)* | [`0xfb2ae1...4b01`](https://lasna.reactscan.net/tx/0xfb2ae1abad4df78c7880ac5c492155c3f407cf449c72a988b7d7904bb6944b01) | [`0x530fbc...048e`](https://sepolia.etherscan.io/tx/0x530fbc5518f01a635e4cf6f926a053fcf7f919e3abdcc052367927b491d2048e) *(Eth L1)* | **`9.36s` wall-clock to the Ethereum callback · `0.0005 ETH` swept to L1 SafeHarbor · L1 Vault FROZEN** | **`100/100`** |
| **0. Allowlisted EIP-1967 Upgrade (Base L2)** | [`0xba1163...65f1`](https://sepolia.basescan.org/tx/0xba1163038b388b6cc6fdd64017a5720775a3883fd31de25eadc59843f1bd65f1) | [`0xfda316...b11a`](https://lasna.reactscan.net/tx/0xfda31620a2af626af7f558ea1c7fa55916208b9e80c5a651c2aa404c697fb11a) | *None — Ignored (0 FP)* | Filtered in `react()` · Vault stayed **ACTIVE** | **`0/100`** |
| **1. Malicious EIP-1967 Proxy Upgrade (Base L2)** | [`0xd07117...c9b4`](https://sepolia.basescan.org/tx/0xd071170d306a07ef75f937fa45c9fad29457726f7f1c0a56204af1c2a34bc9b4) | [`0x846b75...315a`](https://lasna.reactscan.net/tx/0x846b75d86f07ce28d6131900f560fac240da2cf509c04b4fd64ad63a3588315a) | [`0xcdd83b...2fbb`](https://sepolia.basescan.org/tx/0xcdd83b8ea0352b6402ecc80f09fd5e042a48ed90df081d735a543dce63542fbb) | **`1s` on-chain (`5` Base blocks!)** · Frozen + **100% ETH evacuated** | **`100/100`** |
| **2. Unauthorized ProxyAdmin Change (Base L2)** | [`0xd15ecf...a11e`](https://sepolia.basescan.org/tx/0xd15ecfb481fa9f60a430cd1cde2557d63ffc8b2781b414bcf3effe15a03a11e) | [`0xcff7bf...1a53`](https://lasna.reactscan.net/tx/0xcff7bf88f8f2478303b47de11f8234fe0e2123388ce91d279248a52262231a53) | [`0xb8b4c1...4b7a`](https://sepolia.basescan.org/tx/0xb8b4c1e885629bfc3e9eff96bd12a2b165a50b7969261307836b8f4281574b7a) | **`1s` on-chain · `1,389 ms` wall-clock** · Frozen + **100% ETH evacuated** | **`95/100`** |
| **3. Rapid 45% TVL Liquidity Drain (Base L2)** | [`0xa9c07b...4d34`](https://sepolia.basescan.org/tx/0xa9c07b2090e09dc99258df9c01fc3594c8e1a2d979ad78e3f4914500ccb34d34) | [`0x8d8d30...6f46`](https://lasna.reactscan.net/tx/0x8d8d308cc59cb9ad5a9c7a317227d425afbf0891d1ddcdeabd53679ef2b66f46) | [`0x373851...2875`](https://sepolia.basescan.org/tx/0x3738513f1e5ab24fd33f456adcfb46de1956fd1a2a2d6b57acdf1891aa9b2875) | **`1s` on-chain · `1,392 ms` wall-clock** · Frozen + **100% ETH evacuated** | **`88/100`** |

---

## 5-Line Drop-In Solidity SDK (`contracts/interfaces/IFlashSentinelGuard.sol`)

```solidity
import {FlashSentinelProtected} from "@flashsentinel/contracts/interfaces/IFlashSentinelGuard.sol";

contract MyDeFiVault is FlashSentinelProtected {
    constructor(address shield, address safeHarbor) FlashSentinelProtected(shield, safeHarbor) {}
    function withdraw(uint256 amt) external whenNotSentinelFrozen { /* ... */ }
}
```

On the supported testnets, enroll a compatible vault through `FlashSentinelRegistry.enrollVault(...)` on the origin chain. `FlashSentinelReactive` handles `VaultEnrolled` and calls `SYSTEM.subscribe(...)` inside `react()` without a Lasna admin transaction.

---

## Live Deployed Contracts (`11/11` Live · `8/8` Sourcify `exact_match` Verified Across 2 Chains)

| Contract | Network | Verified Address |
|---|---|---|
| **`MonitoredDeFiVault`** *(L2 Origin Vault)* | Base Sepolia (`84532`) | [`0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2`](https://sepolia.basescan.org/address/0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2) · [Sourcify Exact ✓](https://repo.sourcify.dev/84532/0x12Be535B6b2f2e2b48958df4dCdF59d5C959a8e2) |
| **`FlashSentinelRegistry`** *(L2 Policy Hub)* | Base Sepolia (`84532`) | [`0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB`](https://sepolia.basescan.org/address/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) · [Sourcify Exact ✓](https://repo.sourcify.dev/84532/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) |
| **`FlashSentinelShield`** *(L2 `AbstractCallback`)* | Base Sepolia (`84532`) | [`0x71EEf54619A98081AC8e93813C863F177DA0c74e`](https://sepolia.basescan.org/address/0x71EEf54619A98081AC8e93813C863F177DA0c74e) · [Sourcify Exact ✓](https://repo.sourcify.dev/84532/0x71EEf54619A98081AC8e93813C863F177DA0c74e) |
| **`FlashSentinelReactive`** *(L2 → L2 Sentinel)* | Reactive Lasna (`5318007`) | [`0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB`](https://lasna.reactscan.net/address/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) |
| **`CrossChainReactive`** *(Base L2 → Eth L1)* | Reactive Lasna (`5318007`) | [`0x71EEf54619A98081AC8e93813C863F177DA0c74e`](https://lasna.reactscan.net/address/0x71EEf54619A98081AC8e93813C863F177DA0c74e) |
| **`L1 Companion Treasury Vault`** | Eth Sepolia (`11155111`) | [`0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB`](https://sepolia.etherscan.io/address/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0xcD71776B7AF2A3190Ec411e80A681A933a2f21CB) |
| **`L1 FlashSentinelRegistry`** | Eth Sepolia (`11155111`) | [`0xb1675E0baACF52D672E3b95eE6630F3d039150F9`](https://sepolia.etherscan.io/address/0xb1675E0baACF52D672E3b95eE6630F3d039150F9) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0xb1675E0baACF52D672E3b95eE6630F3d039150F9) |
| **`L1 FlashSentinelShield`** | Eth Sepolia (`11155111`) | [`0xC57642bA1820924501129f663FB30B4546844768`](https://sepolia.etherscan.io/address/0xC57642bA1820924501129f663FB30B4546844768) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0xC57642bA1820924501129f663FB30B4546844768) |
| **`DynamicReactive`** *(Runtime `SYSTEM.subscribe()`)* | Reactive Lasna (`5318007`) | [`0x7B886f0Ad368baf5Ec5BC466d82bEa791cA9b121`](https://lasna.reactscan.net/address/0x7B886f0Ad368baf5Ec5BC466d82bEa791cA9b121) |
| **`DynamicShield`** *(Post-Deploy Evacuation)* | Eth Sepolia (`11155111`) | [`0x1aB816Aed6c9d8a8Ad6Fae3484Fe5aaaA8f3CAce`](https://sepolia.etherscan.io/address/0x1aB816Aed6c9d8a8Ad6Fae3484Fe5aaaA8f3CAce) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0x1aB816Aed6c9d8a8Ad6Fae3484Fe5aaaA8f3CAce) |
| **`Post-Deployment Vault #2`** *(0-Admin Onboard)* | Eth Sepolia (`11155111`) | [`0x7B886f0Ad368baf5Ec5BC466d82bEa791cA9b121`](https://sepolia.etherscan.io/address/0x7B886f0Ad368baf5Ec5BC466d82bEa791cA9b121) · [Sourcify Exact ✓](https://repo.sourcify.dev/11155111/0x7B886f0Ad368baf5Ec5BC466d82bEa791cA9b121) |
| **Immutable `SafeHarbor` Wallet** | Base + Eth Sepolia | [`0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70`](https://sepolia.etherscan.io/address/0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70) |

Full machine-readable deployment proof: [`deployments/live-proof.json`](deployments/live-proof.json).

---

## Reproducing Locally & Verifying Live

```bash
npm install
npm test                  # Compiles Solidity 0.8.29 + runs Node dual-chain Omni EVM test suite
forge test -vvv --gas-report  # Runs 10/10 Foundry Solidity tests (Cross-Chain + Gas Isolation Fuzz)
npm run verify:live       # Verifies 11/11 deployed contracts + 19/19 live 3-hop receipts across 3 chains!
```

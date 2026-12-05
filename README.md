# FlashSentinel v6.0 APEX — Autonomous 3-Network Cross-Chain & Self-Expanding Reactive Omni Shield

[![FlashSentinel CI](https://github.com/duybao01/flashsentinel-reactive/actions/workflows/ci.yml/badge.svg)](https://github.com/duybao01/flashsentinel-reactive/actions/workflows/ci.yml)
[![Sourcify Verified](https://img.shields.io/badge/Sourcify-8%2F8_Exact_Match_%28Base_+_Eth%29-00f5d4)](https://repo.sourcify.dev/11155111/0xdEcad357135aD202cAa3d6c2300423e0b2ABd9c3)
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

The keeper row is a scenario assumption. The three Base Sepolia mitigations measured 1,614–1,678 ms wall-clock. The receipt table below gives the measured demo results.

![FlashSentinel Live Base Mainnet Top-8 DeFi Proxy Risk Matrix & Multi-Chain Scanner](docs/flashsentinel-radar.png)

## Security Invariants & Honest Threat Model

- **Checks–effects–interactions (CEI).** The Shield validates the callback, policy, replay ID, and cooldown, then records the incident ID and mitigation timestamp before calling the vault. The vault marks itself frozen before sending ETH. A failed transfer reverts the mitigation.
- **Gas isolation.** The vault sends ETH directly to SafeHarbor. The [Foundry fuzz test](test/FlashSentinel.t.sol#L585) varies the deposited amount and checks that SafeHarbor receives that amount and the Shield’s callback gas reserve stays unchanged.
- **Replay and cooldown.** The incident ID includes the source chain, vault, transaction hash, log index, and event topic. The Shield rejects processed IDs and enforces a per-vault `block.timestamp` cooldown in seconds.
- **On-chain vault consent enforced.** On first enrollment, `enrollVault()` calls [`_hasVaultConsent`](contracts/FlashSentinelRegistry.sol#L75). The caller must be the vault itself (`msg.sender == vault`) or match the nonzero address in the vault’s canonical 32-byte `owner()` return value. The registry records the successful caller as policy owner and requires that caller for later policy changes. A multisig that owns the vault can call the registry directly. Both live registries have Sourcify `exact_match` verification. [Base Sepolia](https://repo.sourcify.dev/84532/0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994) · [Ethereum Sepolia](https://repo.sourcify.dev/11155111/0xdEcad357135aD202cAa3d6c2300423e0b2ABd9c3)
- **Proposed signature-based enrollment.** A relayer would submit typed approval from the current vault owner, binding the vault, SafeHarbor, allowlisted implementation, drain threshold, designated policy owner, nonce, and deadline to the chain ID and registry address. The registry would consume the nonce and validate multisig approvals through `isValidSignature`. [EIP-712](https://eips.ethereum.org/EIPS/eip-712) · [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271)
- **Coverage and trust.** Mitigation requires a subscribed event, a reachable and funded callback path, and a vault that honors its configured Shield. A drain completed before the callback can exhaust the vault. The Base Mainnet radar reads proxy storage and reports heuristic risk.

## Judging Rubric Self-Verification (`Execution · Integration · Usefulness · Craft`)

| Rubric Pillar | Verifiable Proof in FlashSentinel v6.0 APEX |
| :--- | :--- |
| **1. Execution (`Does it run?`)** | **11/11 live deployed contracts** (**8/8 Base Sepolia + Ethereum Sepolia contracts Sourcify `exact_match` Verified ✓**) + **19/19 confirmed live on-chain TX receipts** across **3 real blockchains** (**Base Sepolia `84532`**, **Reactive Lasna Omni `5318007`**, and **Ethereum Sepolia `11155111`**). Independently verify in 1 command via `npm run verify:live` or 1 click at `/api/verify-proofs`. |
| **2. Integration (`Is Reactivity core?`)** | After `DynamicReactive` was deployed, Ethereum Sepolia Vault #2 was enrolled and Lasna emitted `PolicySyncedAndSubscribed` ([`0x8f1c12...f492`](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492)) with zero Lasna admin transactions. A separate Base L2 → Ethereum L1 evacuation recorded 12.11s wall-clock to callback (10s on-chain). |
| **3. Usefulness (`Real DeFi problem?`)** | Demo mitigations cover unallowlisted EIP-1967 upgrades, unauthorized admin changes, and rapid-drain signals. The console includes a Base Mainnet proxy radar and a loss simulator. |
| **4. Craft (`Code, tests & UX`)** | Solidity `0.8.29`, dual test suites (`npm test` for **14/14 Node tests** covering the dual-chain Omni VM and Worker logic, plus **`forge test -vvv --gas-report` for 20/20 Foundry tests with 256 runs per fuzz test** in GitHub Actions CI), strictly `block.timestamp` timers, and interactive 3-hop animated packet trace console with 1-click Judge Proof JSON export. |

---

## Measured Live End-to-End Execution Proof (`19/19` Confirmed Receipts Across 3 Networks)

Every scenario below was executed **live on-chain** using the official **2026 `Reactive-Network/reactive-lib-omni`**:

| Scenario | Origin TX | Reactive TX (Lasna Omni `5318007`) | Callback TX (Destination) | Measured Impact & Latency | Score |
|---|---|---|---|---|---|
| **Dynamic runtime `SYSTEM.subscribe()` in `react()` (Post-Deploy Vault #2)** | Enroll [`0x64d3e3...0911`](https://sepolia.etherscan.io/tx/0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911) · Attack [`0x138f63...33b9`](https://sepolia.etherscan.io/tx/0x138f6308557ac0ad6e574900499acc75ee4893980098c8ade77566a5d8e333b9) | Subscribe [`0x8f1c12...f492`](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492) · Detect [`0x0517ed...c913`](https://lasna.reactscan.net/tx/0x0517edfb60d02907586121b4f6dfaaac2d7a48e2e4e80e23ab5df49091b0c913) | [`0x4fea70...a2a5`](https://sepolia.etherscan.io/tx/0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5) | **0 Lasna admin TXs · `11.61s` wall-clock · `1` Ethereum L1 block · Frozen and 0.0003 ETH swept** | **100/100** |
| **Base Sepolia → Ethereum Sepolia Treasury Evacuation** | [`0x359ab6...88f3`](https://sepolia.basescan.org/tx/0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3) | [`0x332118...99e5`](https://lasna.reactscan.net/tx/0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5) | [`0xffa2a0...3af7`](https://sepolia.etherscan.io/tx/0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7) | **`12.11s` wall-clock · `10s` on-chain · Ethereum treasury frozen and 0.0005 ETH swept** | **100/100** |
| **0. Allowlisted EIP-1967 Upgrade (Base L2)** | [`0xfddaff...7bcf`](https://sepolia.basescan.org/tx/0xfddaff6683d1484117206d103d11508cfd847e7537a384c7bb90f61826137bcf) | [`0xdc1c9c...9a5b`](https://lasna.reactscan.net/tx/0xdc1c9c7fe4af46c1ea611bdd6bacb34bd47747b382148eab70382a0842e69a5b) | *None (filtered)* | Filtered in `react()` · Vault stayed **ACTIVE** | **0/100** |
| **1. Malicious EIP-1967 Proxy Upgrade (Base L2)** | [`0x672f66...5ce4`](https://sepolia.basescan.org/tx/0x672f66a726b78ba9c55876c0ac4d954e78448ce1ef60f3dab1d29c384a135ce4) | [`0xbdddc7...22f8`](https://lasna.reactscan.net/tx/0xbdddc717b94656b73533071f74e10940d496990d35ef1c6db1d68c0bad6e22f8) | [`0xa3511a...3e00`](https://sepolia.basescan.org/tx/0xa3511abaa0112c4e295689b2435e7194f71d9e75684c91f97e586b4cee993e00) | **`1s` on-chain (7 Base blocks) · `1,678 ms` wall-clock · Frozen and remaining ETH swept** | **100/100** |
| **2. Unauthorized ProxyAdmin Change (Base L2)** | [`0x6f53d3...ce78`](https://sepolia.basescan.org/tx/0x6f53d31027b2c255848b06c4f6be6b295d6fd0c1a897c9a3fd37f6588a43ce78) | [`0x3b8a5b...c10b`](https://lasna.reactscan.net/tx/0x3b8a5b3d798bfe7f7b06b0c0a2552afd2b06d199c782c409ee1dbd846d0ec10b) | [`0x284ba6...f743`](https://sepolia.basescan.org/tx/0x284ba6bf1544c1e6b022ee5a0d37d0818805b7389519c1599db8a0c803a3f743) | **`2s` on-chain (8 Base blocks) · `1,636 ms` wall-clock · Frozen and remaining ETH swept** | **95/100** |
| **3. Rapid 45% TVL Liquidity Drain (Base L2)** | [`0xeda5a6...2532`](https://sepolia.basescan.org/tx/0xeda5a6aff150b9547a7161459841d0bcea7fd4fdc7dc4498ecc622f6a6fc2532) | [`0x55d00b...45a3`](https://lasna.reactscan.net/tx/0x55d00be899bbe8b6b08445fa3675227311db8a9ef71f9722ebf2055197a545a3) | [`0x304f46...b68f`](https://sepolia.basescan.org/tx/0x304f464aff10c4c1005368bb0b86f743f733f33dbbd3af3a638500dc18d2b68f) | **`1s` on-chain (7 Base blocks) · `1,614 ms` wall-clock · Frozen and remaining ETH swept** | **88/100** |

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

Full machine-readable deployment proof: [`deployments/live-proof.json`](deployments/live-proof.json).

---

## Reproducing Locally & Verifying Live

```bash
npm install
npm test                  # Compiles Solidity 0.8.29 and runs 14 Node EVM and Worker tests
forge test -vvv --gas-report  # Runs 20 Foundry tests, including the SDK evacuation and fuzz tests
npm run verify:live       # Verifies 11/11 deployed contracts + 19/19 live 3-hop receipts across 3 chains!
```

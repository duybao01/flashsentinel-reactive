# FlashSentinel

Reactive Omni (`0x8888...8888`) circuit-breaker that dynamically subscribes to newly enrolled vaults inside `react()` via `SYSTEM.subscribe()` and routes authenticated freeze-and-sweep callbacks across testnets.

[Live console](https://flashsentinel.tranduybaocloud2026.workers.dev/) · [Demo video](https://youtu.be/oF3p7VujGi4) · [1080p MP4 release](https://github.com/duybao01/flashsentinel-reactive/releases/download/v1.0.0/FlashSentinel_Demo_1080p.mp4) · [Full proof ledger](docs/live-proof.md)

![FlashSentinel 3-Chain Live Proof](docs/architecture-proof.png)

## v1 Live Testnet Proof

The zero-key verifier matches **11/11 HEAD runtimes**, checks **8/8 Sourcify `exact_match` records** on Base and Ethereum Sepolia, decodes **19/19 scenario receipts**, confirms **3/3 active Vault #2 filters** with Lasna `rnk_getFilters`, and verifies **3/3 Shields** have a five-second cooldown.

| Route / Scenario | Receipt Trail | Measured Result |
|---|---|---|
| **Base L2 → Lasna → Ethereum L1** | [Origin](https://base-sepolia.blockscout.com/tx/0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3) → [Lasna](https://lasna.reactscan.net/tx/0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5) → [Callback](https://eth-sepolia.blockscout.com/tx/0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7) | **10 s** Origin→Cb · **0.0005 ETH** swept |
| **Vault #2 Dynamic `SYSTEM.subscribe()`** | [Enroll](https://eth-sepolia.blockscout.com/tx/0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911) → [Sub](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492) → [Trigger](https://eth-sepolia.blockscout.com/tx/0x138f6308557ac0ad6e574900499acc75ee4893980098c8ade77566a5d8e333b9) → [Lasna](https://lasna.reactscan.net/tx/0x0517edfb60d02907586121b4f6dfaaac2d7a48e2e4e80e23ab5df49091b0c913) → [Callback](https://eth-sepolia.blockscout.com/tx/0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5) | **12 s** (1 L1 blk) · **0.0003 ETH** · 0 Lasna admin TXs |
| **Base L2 Upgrade Signal** | [Origin](https://base-sepolia.blockscout.com/tx/0x672f66a726b78ba9c55876c0ac4d954e78448ce1ef60f3dab1d29c384a135ce4) → [Lasna](https://lasna.reactscan.net/tx/0xbdddc717b94656b73533071f74e10940d496990d35ef1c6db1d68c0bad6e22f8) → [Callback](https://base-sepolia.blockscout.com/tx/0xa3511abaa0112c4e295689b2435e7194f71d9e75684c91f97e586b4cee993e00) | **1 s** (7 blks) · **0.0005 ETH** swept |
| **Base L2 Admin & Drain Signals** | [Admin](https://base-sepolia.blockscout.com/tx/0x6f53d31027b2c255848b06c4f6be6b295d6fd0c1a897c9a3fd37f6588a43ce78) / [Drain](https://base-sepolia.blockscout.com/tx/0xeda5a6aff150b9547a7161459841d0bcea7fd4fdc7dc4498ecc622f6a6fc2532) → [Callbacks](docs/live-proof.md#scenario-receipts) | **2 s** (8 blks) / **1 s** (7 blks) · **0.0003 ETH** each |
| **Allowlisted Upgrade (Negative Test)** | [Origin](https://base-sepolia.blockscout.com/tx/0xfddaff6683d1484117206d103d11508cfd847e7537a384c7bb90f61826137bcf) → [Lasna](https://lasna.reactscan.net/tx/0xdc1c9c7fe4af46c1ea611bdd6bacb34bd47747b382148eab70382a0842e69a5b) | **0 callbacks** (`BenignUpgradeIgnored`) |

## Repeated Base Sepolia Latency Benchmark

**20/20 full loops confirmed** on Base Sepolia → Reactive Lasna → Base Sepolia using one dedicated test vault and the deployed Registry, Reactive contract and Shield. The Shield froze the fixture and evacuated **0.000001 testnet ETH per run** with its five-second cooldown enabled. Each run used the same controlled drain signal.

| Measurement | p50 | p95 | Slowest |
|---|---:|---:|---:|
| Origin-to-callback Base block distance | 5 blocks | 8 blocks | 9 blocks |
| Callback block timestamp minus origin block timestamp | 1 s | 2 s | 2 s |
| Local RPC observation time | 1.331 s | 2.311 s | 2.393 s |

Percentiles use nearest rank. Block timestamps have one-second resolution. RPC observation times depend on the provider and polling schedule. These figures cover the repeated Base testnet workload. The Ethereum routes above have separate single-run measurements.

[Raw data and all 60 run transaction hashes](deployments/base-latency-benchmark.json) · [First full loop](https://base-sepolia.blockscout.com/tx/0xb3b1d7359edaee8553a678d6fcc3a35b39ebfe1f9eb5381e91041eb114d6b799) · [Last callback](https://base-sepolia.blockscout.com/tx/0x13eec69b94f8b8ed671e67849957a483bbf4ab1477119291f0a8fbfab513cdad)

Replay the benchmark from public receipts with no wallet or key.

```bash
npm ci
npm run verify:live -- --latency-benchmark
```

## Production Integration & Hardened v2

- [Treasury guard](examples/ERC4626FlashSentinelVault.sol) implements `IFlashSentinelGuard` for an owner-managed ERC-20 and ETH treasury. The EVM suite exercises deposits, withdrawals, Shield authentication, and the sweep to SafeHarbor.
- [Hardened v2 examples](examples/mainnet-hardened/) cover an enrollment bond, epoch-scoped vault balances, and an `AdminChanged` allowlist. The [EVM tests](test/mainnet-hardened.test.mjs) exercise those controls. The examples run locally in `npm test`. The live testnet evidence above comes from `contracts/`.
- The live Inspector reads guard compatibility and proxy admin bytecode. Compatible testnet vaults get Registry enrollment calldata, a `cast` command, and Safe Transaction Builder JSON.

## 1-Command Zero-Key Verification

```bash
npm ci && npm run verify:live
```

The CLI verifies bytecode, source matches, current subscriptions, and receipt logs. The browser endpoint checks the 19 scenario receipts. [Live receipt status](https://flashsentinel.tranduybaocloud2026.workers.dev/api/verify-proofs)

## Reactive Omni Architecture

| Contract | Network | Role & Reactive Primitive |
|---|---|---|
| [`FlashSentinelReactive.sol`](contracts/FlashSentinelReactive.sol) | Reactive Lasna (`5318007`) | Inherits `AbstractReactive` (`onlySystem`); dynamically calls `SYSTEM.subscribe()` inside `react()` on `VaultEnrolled`, filters allowlisted upgrades, emits `SYSTEM.requestCallbackV_1_0()`. |
| [`FlashSentinelShield.sol`](contracts/FlashSentinelShield.sol) | Base & Eth Sepolia | Inherits `AbstractCallback` (`onlyServiceProvider` + `onlyCallbackSender`); enforces replay & `block.timestamp` cooldowns, calls `emergencyFreezeAndEvacuate()`. |
| [`FlashSentinelRegistry.sol`](contracts/FlashSentinelRegistry.sol) | Base & Eth Sepolia | Consent-gated vault enrollment (`msg.sender == vault` or `vault.owner()`) storing `safeHarbor`, allowlist, and `maxDrainBps`. |
| [`MonitoredDeFiVault.sol`](contracts/MonitoredDeFiVault.sol) | Base & Eth Sepolia | EIP-1967 storage/event testnet harness with `onlyShield` freeze-and-sweep circuit-breaker. |
| [`IFlashSentinelGuard.sol`](contracts/interfaces/IFlashSentinelGuard.sol) | Any EVM | Minimal interface + `FlashSentinelProtected` mixin (`onlySentinelShield`, `whenNotSentinelFrozen`). |

## Local Tests & Repository Layout

```bash
npm test      # Solidity compile, v1 EVM, treasury adapter, Worker logic, and hardened v2
forge test    # 20 Foundry Solidity unit + fuzz tests (in CI)
```

- `contracts/` — 4 deployed contracts + `interfaces/IFlashSentinelGuard.sol` (`lib/reactive-lib-omni/` vendored)
- `scripts/` — `compile.mjs`, `verify-live.mjs`, `sourcify.mjs`, and `scripts/deploy/` provisioning scripts
- `dashboard-worker/` — Cloudflare Worker verification console (`src/index.ts`, `rpc.ts`, `render.ts`, `logic.mts`, `proof.ts`)
- `deployments/` — single-source manifest [`live-proof.json`](deployments/live-proof.json)
- `test/` — Node EVM/Worker tests (`*.test.mjs`) and Foundry suite (`FlashSentinel.t.sol`)
- `docs/` — [`live-proof.md`](docs/live-proof.md), [`integration.md`](docs/integration.md), [`architecture-proof.png`](docs/architecture-proof.png)

## Scope & Known Limits

- **Testnet harness:** `MonitoredDeFiVault` writes EIP-1967 slots and emits `Upgraded`/`AdminChanged` without `delegatecall` proxy forwarding; `triggerRapidDrain` emits an owner-triggered signal without draining ETH.
- **Timing & incident counts:** Timings are receipt block-timestamp samples. Base (`1796480486`) vs Lasna (`1796480485`) had a 1 s clock skew on the cross-chain run (`10 s` Origin→Callback vs `11 s` Shield Lasna→Callback). The Base Shield records 4 incidents because the cross-chain Base origin trigger also matched the Base L2 sentinel (`0 wei` swept on already-frozen vault).
- **Async boundary:** Asynchronous cross-chain callbacks cannot halt atomic single-transaction drains.

[Integration guide](docs/integration.md) · [MIT License](LICENSE)

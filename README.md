# FlashSentinel

FlashSentinel uses Reactive Omni to subscribe to vault events on enrollment and route authenticated freeze-and-sweep callbacks across testnets. [Live console](https://flashsentinel.tranduybaocloud2026.workers.dev/) · [Demo](https://youtu.be/9ST2IjDw1gQ) · [Download 1080p demo](https://github.com/duybao01/flashsentinel-reactive/releases/download/v1.0.0/FlashSentinel_Demo_1080p.mp4)

## Live testnet proof

| Observed run | Receipt trail | Result |
|---|---|---|
| Base Sepolia → Lasna → Ethereum Sepolia | [Origin](https://base-sepolia.blockscout.com/tx/0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3) → [Classification](https://lasna.reactscan.net/tx/0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5) → [Callback](https://eth-sepolia.blockscout.com/tx/0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7) | **10 s**, **0.0005 ETH** swept |
| Vault #2 enrolled after deployment | [Enroll](https://eth-sepolia.blockscout.com/tx/0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911) → [Subscribe](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492) → [Trigger](https://eth-sepolia.blockscout.com/tx/0x138f6308557ac0ad6e574900499acc75ee4893980098c8ade77566a5d8e333b9) → [Classification](https://lasna.reactscan.net/tx/0x0517edfb60d02907586121b4f6dfaaac2d7a48e2e4e80e23ab5df49091b0c913) → [Callback](https://eth-sepolia.blockscout.com/tx/0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5) | **12 s** from trigger, **0.0003 ETH** swept |

## Verify with zero keys

From a checkout with Node.js 24, run `npm ci && npm run verify:live`. It checks bytecode at 11 deployed addresses, 19 scenario receipts and three Shield cooldowns. [Browser receipt status](https://flashsentinel.tranduybaocloud2026.workers.dev/api/verify-proofs) · [Full proof ledger](docs/live-proof.md)

## How Reactive Omni routes the callback

`VaultEnrolled` → Lasna `react()` calls `SYSTEM.subscribe()` → a later subscribed threat event triggers `SYSTEM.requestCallbackV_1_0()` → the destination Shield authenticates the callback and freezes the integrated vault while sweeping ETH to SafeHarbor. [Architecture diagram](docs/architecture-proof.png)

## Testnet scope

The timings are receipt block-timestamp samples. One allowlisted upgrade produced zero callbacks. The drain demo uses an owner-triggered signal, and asynchronous mitigation cannot prevent an atomic same-transaction drain. The cross-chain sample was 10 s from Base origin to Ethereum callback. The Shield recorded 11 s from Lasna to callback.

## Develop and integrate

Use `npm test` for the Node suite and `forge test` for the Foundry suite. [Integration guide](docs/integration.md) · [Deployment manifest](deployments/live-proof.json) · [Demo script](docs/demo-script.md) · [Project license](LICENSE)

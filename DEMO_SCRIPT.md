# FlashSentinel 2:30 Demo Script · 2026 Reactive Omni Buildathon

## 0:00–0:25 · Every Second Counts on Base

Open the [live console](https://flashsentinel.tranduybaocloud2026.workers.dev) at the Illustrative Sensitivity Model. “The sliders show how assumed TVL, drain speed, and response time change the modeled loss. The separate testnet samples show what we measured. FlashSentinel reacts to subscribed events through Reactive Omni. It can freeze an integrated vault and sweep its remaining ETH to SafeHarbor.”

## 0:25–0:55 · Three Networks and Dynamic Enrollment

Show the architecture diagram. “The Omni System calls `react()` through `onlySystem`. An enrollment event can add subscriptions to a new vault from inside `react()` via `SYSTEM.subscribe()`. For a threat, `requestCallbackV_1_0` routes to the destination Shield, which checks `onlyServiceProvider` and `onlyCallbackSender` and applies a `block.timestamp` cooldown.” Point to the allowlisted upgrade row, which triggered no mitigation.

## 0:55–1:45 · Live Base L2 → Ethereum L1 Proof

Open the Base Sepolia [`0x359ab6...88f3`](https://sepolia.basescan.org/tx/0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3), Lasna [`0x332118...99e5`](https://lasna.reactscan.net/tx/0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5), and Ethereum Sepolia [`0xffa2a0...3af7`](https://sepolia.etherscan.io/tx/0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7) receipts. “A Base Sepolia event froze a separate Ethereum Sepolia treasury and swept 0.0005 ETH. The callback took 12.11s wall-clock and 10s by block timestamps. The three Base-only mitigations took 1s–2s across 7–8 blocks and measured 1,614–1,678 ms wall-clock.”

Show Vault #2’s [enrollment](https://sepolia.etherscan.io/tx/0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911), [Lasna subscription](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492), and [Ethereum callback](https://sepolia.etherscan.io/tx/0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5). “This vault enrolled after the Reactive contract was deployed. The Lasna subscription required zero admin transactions. The Ethereum callback froze the vault and swept 0.0003 ETH one L1 block after the origin event, 12s by block timestamps and 11.61s wall-clock.”

## 1:45–2:20 · Verify and Export

Click **Verify All 19 TX Receipts Live On-Chain** and expand the raw receipts. Run `npm run verify:live` for deep log decoding, incident ID and evacuated wei checks, block-timestamp deltas, and readback of `cooldownSeconds = 5` on all three Shields. Show **11/11 deployed contracts**, **19/19 scenario receipts**, **8/8 Sourcify `exact_match`**, **14/14 Node tests**, and **20/20 Foundry tests**. In the Base Mainnet radar, click **Generate Policy** for USDC. Point out the read-only mainnet preview and the testnet vault-consent check. See the README’s [contract table](README.md#live-deployed-contracts-1111-live--88-sourcify-exact_match) and [receipt table](README.md#verified-live-proof-table-1919-receipts--1111-contracts--88-sourcify-exact_match).

## 2:20–2:30 · Close

Click **Export Judge Proof JSON**. “The export contains live receipts, on-chain incidents, network telemetry, and the Base Mainnet radar results.”

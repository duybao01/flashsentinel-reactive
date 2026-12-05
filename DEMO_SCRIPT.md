# FlashSentinel 2:30 Demo Script · 2026 Reactive Omni Buildathon

## 0:00–0:25 · Every Second Counts on Base

Open the [live console](https://flashsentinel.tranduybaocloud2026.workers.dev) at the simulator. “Base Flashblocks provide preconfirmations about every 200 milliseconds. In this model, a 45-second keeper response leaves 225 intervals of exposure. FlashSentinel reacts to subscribed events through Reactive Omni and can freeze an integrated vault and sweep its remaining ETH to SafeHarbor.”

## 0:25–0:55 · Three Networks and Dynamic Enrollment

Show the architecture diagram. “The Omni System calls `react()` through `onlySystem`. An enrollment event can add subscriptions to a new vault from inside `react()` via `SYSTEM.subscribe()`. For a threat, `requestCallbackV_1_0` routes to the destination Shield, which checks `onlyServiceProvider` and `onlyCallbackSender` and applies a `block.timestamp` cooldown.” Point to the allowlisted upgrade row, which triggered no mitigation.

## 0:55–1:45 · Live Base L2 → Ethereum L1 Proof

Open the Base Sepolia [`0x359ab6...88f3`](https://sepolia.basescan.org/tx/0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3), Lasna [`0x332118...99e5`](https://lasna.reactscan.net/tx/0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5), and Ethereum Sepolia [`0xffa2a0...3af7`](https://sepolia.etherscan.io/tx/0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7) receipts. “A Base Sepolia event froze a separate Ethereum Sepolia treasury and swept 0.0005 ETH. The callback took 12.11s wall-clock and 10s by block timestamps. The Base-only upgrade and drain demos each took 1s on-chain across 7 blocks. The three Base mitigations measured 1,614–1,678 ms wall-clock.”

Show Vault #2’s [enrollment](https://sepolia.etherscan.io/tx/0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911), [Lasna subscription](https://lasna.reactscan.net/tx/0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492), and [Ethereum callback](https://sepolia.etherscan.io/tx/0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5). “This vault enrolled after the Reactive contract was deployed. The Lasna subscription required zero admin transactions. The Ethereum callback froze the vault and swept 0.0003 ETH in 11.61s wall-clock, one L1 block after the origin event.”

## 1:45–2:20 · Verify and Export

Click **Verify All 19 TX Receipts Live On-Chain**. Show the **19/19 CONFIRMED · 3 networks** summary and expand the raw receipts. In the Base Mainnet radar, click **Generate Policy** for USDC. Point out the read-only mainnet preview and the vault or vault-owner consent check for testnet enrollment. Show CI output for **20/20 Foundry**, **14/14 Node**, and **11/11 deployed contracts plus 19/19 live receipts**. Use the README’s [contract table](README.md#live-deployed-contracts-1111-live--88-sourcify-exact_match-verified-across-2-chains) for all 11 addresses and eight Sourcify exact matches, and the [receipt table](README.md#measured-live-end-to-end-execution-proof-1919-confirmed-receipts-across-3-networks) for all 19 hashes.

## 2:20–2:30 · Close

Click **Export Judge Proof JSON**. “The export contains live receipts, on-chain incidents, network telemetry, and the Base Mainnet radar results.”

# FlashSentinel 2:30 Demo Script · 2026 Reactive Omni Buildathon

## 0:00–0:25 · Every Second Counts on Base

Open the [live console](https://flashsentinel.tranduybaocloud2026.workers.dev) at the simulator. “Base Flashblocks provide preconfirmations about every 200 milliseconds. In this model, a 45-second keeper response leaves 225 intervals of exposure. FlashSentinel reacts to subscribed events through Reactive Omni and can freeze an integrated vault and sweep its remaining ETH to SafeHarbor.”

## 0:25–0:55 · Three Networks and Dynamic Enrollment

Show the architecture diagram. “The Omni System calls `react()` through `onlySystem`. An enrollment event can add subscriptions to a new vault from inside `react()` via `SYSTEM.subscribe()`. For a threat, `requestCallbackV_1_0` routes to the destination Shield, which checks `onlyServiceProvider` and `onlyCallbackSender` and applies a `block.timestamp` cooldown.” Point to the allowlisted upgrade row, which triggered no mitigation.

## 0:55–1:45 · Live Base L2 → Ethereum L1 Proof

Open the Base Sepolia origin receipt, Reactive Lasna Omni receipt, and Ethereum Sepolia callback receipt. “In this run, a Base Sepolia event triggered a freeze and sweep of 0.0005 ETH from a separate Ethereum Sepolia treasury. The callback took 9.36 seconds wall-clock.” Then show Vault #2’s enrollment and `PolicySyncedAndSubscribed` receipts. “This vault was enrolled after the Reactive contract was deployed. The Lasna subscription required no admin transaction.”

## 1:45–2:20 · Verify and Export

Click **Verify All 19 TX Receipts Live On-Chain**. Show the **19/19 CONFIRMED · 3 networks** summary and expand the raw receipts. In the Base Mainnet radar, click **Generate Policy** for USDC. Point out the read-only mainnet preview and testnet-only enrollment. Show CI output for **17/17 Foundry** and **13/13 Node** tests.

## 2:20–2:30 · Close

Click **Export Judge Proof JSON**. “The export contains live receipts, on-chain incidents, network telemetry, and the Base Mainnet radar results.”

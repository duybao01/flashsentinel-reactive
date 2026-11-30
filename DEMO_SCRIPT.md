# FlashSentinel — 2-Minute 30-Second Demo Video Script (DoraHacks Submission)

> **Requirement Check:** Under 3 minutes, clearly shows live contracts, real cross-chain transactions (Origin → Reactive → Callback), measured loop latency, and working live dashboard.

- **0:00 – 0:25 | The Problem (Every Second Counts on Base):**
  - Open `https://flashsentinel.tranduybaocloud2026.workers.dev`.
  - Say: *"On Base, blocks arrive every 200 milliseconds. When an attacker compromises an EIP-1967 proxy admin or triggers a rapid vault drain, a 30-second polling bot is already 150 blocks too late. FlashSentinel uses Reactive Omni to detect malicious upgrades and autonomously freeze and evacuate funds directly to a SafeHarbor wallet in seconds—with zero off-chain servers."*

- **0:25 – 0:55 | Architecture & Zero False Positives:**
  - Show the 3-hop architecture diagram & highlight `FlashSentinelReactive.sol` (`AbstractReactive`) and `FlashSentinelShield.sol` (`AbstractCallback` with `authorizedSenderOnly`, `rvmIdOnly`, and strictly `block.timestamp` cooldowns).
  - Show Scenario 0 (Allowlisted Upgrade): *"Pre-audited upgrades registered in `FlashSentinelRegistry` are ignored inside ReactVM—so we get zero false-positive freezes."*

- **0:55 – 1:45 | Live End-to-End Proof & Measured Latency:**
  - Open the live proof table on `https://flashsentinel.tranduybaocloud2026.workers.dev` and click through:
    1. **Origin TX on BaseScan Sepolia** (`upgradeTo(0x...dead)` emitting canonical EIP-1967 `Upgraded`)
    2. **Reactive TX on Lasna Reactscan** (`FlashSentinelReactive.react()` scoring Threat `100/100` and emitting `Callback`)
    3. **Callback TX on BaseScan Sepolia** (`FlashSentinelShield.executeMitigation()` atomically freezing `MonitoredDeFiVault`, sweeping ETH straight to `SafeHarbor`, and emitting `ShieldExecuted` with tamper-proof on-chain `endToEndSeconds`)
  - Highlight the measured wall-clock & on-chain latency across all 3 threat vectors (Proxy Upgrade, Admin Takeover, Rapid 45% Drain).

- **1:45 – 2:20 | Live EIP-1967 Pre-Audit Scanner & Local Test Suite:**
  - Click **"Inspect Proxy Slots Live"** on Base USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) to show real-time EIP-1967 slot inspection from the edge.
  - Flash terminal output of `npm test` (`✔ 7 end-to-end dual-chain scenarios PASS in 515ms`).

- **2:20 – 2:30 | Close:**
  - *"FlashSentinel: autonomous sub-second DeFi defense powered by Reactive Network. All contracts, live TX proofs, and tests are open-source on GitHub."*

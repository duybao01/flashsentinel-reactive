# Integrate a vault

The integration couples a consent-based Registry enrollment to authenticated Reactive Omni callbacks on the configured testnet route. Always use a `SafeHarbor` address under your own control. [Guard source](../contracts/interfaces/IFlashSentinelGuard.sol) · [Deployed addresses](live-proof.md#deployed-contracts)

## Example

The import below assumes the Solidity file is at the repository root.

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

The vault deployer calls `FlashSentinelRegistry.enrollVault(...)` with the vault address and the same `safeHarbor` address. The Registry accepts first enrollment only from the vault itself or through its `owner()` check. Reactive Lasna processes `VaultEnrolled` inside `react()` and subscribes to the vault's monitored events via `SYSTEM.subscribe()`.

## Integration limits

- **Callback access control:** `FlashSentinelReactive.react()` enforces `onlySystem` (`0x8888...8888`); `FlashSentinelShield.executeMitigation()` enforces `onlyServiceProvider` (Callback Proxy) + `onlyCallbackSender` (exact Lasna sender); `FlashSentinelProtected` restricts evacuation with `onlySentinelShield` (while the demo `MonitoredDeFiVault` uses `onlyShield`).
- **Timestamp provenance:** `FlashSentinelProtected` writes `lastThreatEventTimestamp` inside `emergencyFreezeAndEvacuate()`, so `FlashSentinelShield` reads `originTimestamp = 0` and falls back to `reactiveTimestamp` unless the inheriting vault updates `lastThreatEventTimestamp` when emitting monitored origin events.
- **Testnet harness:** The live registry requires vault or vault-owner consent for enrollment and has no bond. `MonitoredDeFiVault` is an EIP-1967 storage/event harness (without `delegatecall` forwarding) with a governance reset.

Guard all sensitive entrypoints with `whenNotSentinelFrozen`, review ERC-20 sweep logic in `_afterEmergencyFreeze()`, and note that asynchronous callbacks cannot prevent atomic same-transaction drains.

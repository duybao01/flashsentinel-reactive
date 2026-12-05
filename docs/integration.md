# Integrate a vault

The integration couples a consent-based Registry enrollment to authenticated Reactive Omni callbacks on the configured testnet route. Use a SafeHarbor address under the vault operator's control. [Guard source](../contracts/interfaces/IFlashSentinelGuard.sol) · [Deployed addresses](live-proof.md#deployed-contracts)

## Example

The import below assumes the example Solidity file is at the repository root.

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

The vault deployer can call `FlashSentinelRegistry.enrollVault(...)` with the vault address and the same SafeHarbor address. The Registry accepts first enrollment from the vault itself or through its `owner()` check. Lasna processes `VaultEnrolled` in `react()` and subscribes to the supported vault events.

## Integration limits

- **Callback access control:** `FlashSentinelReactive.react()` enforces `onlySystem` (`0x8888...8888`); `FlashSentinelShield.executeMitigation()` enforces `onlyServiceProvider` (Callback Proxy) + `onlyCallbackSender` (exact Lasna sender), and vaults restrict evacuation to `onlyShield`.
- **Testnet harness:** The live registry requires vault or vault-owner consent for enrollment. Enrollment has no bond. `MonitoredDeFiVault` is a demo vault with a governance reset.

The sample guards `deposit()`. Integrate pause checks on the application entrypoints that require protection. Review reserve funding and post-evacuation accounting before using the pattern outside the testnet harness. Same-transaction drains can complete before an asynchronous callback executes.

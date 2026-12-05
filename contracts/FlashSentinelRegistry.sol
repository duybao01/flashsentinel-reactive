// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title FlashSentinelRegistry
/// @notice On-chain protection policy hub on Base Sepolia. Protocol owners enroll any
///         EIP-1967 proxy or vault with a SafeHarbor wallet, allowlisted implementation,
///         and rapid-drain threshold (in bps). Emitted events sync dynamically to Reactive Lasna.
contract FlashSentinelRegistry {
    struct VaultPolicy {
        address vault;
        address vaultOwner;
        address safeHarbor;
        address allowlistedImpl;
        uint16 maxDrainBps;
        uint64 enrolledAt;
        bool active;
    }

    event VaultEnrolled(
        address indexed vault,
        address indexed safeHarbor,
        address allowlistedImpl,
        uint16 maxDrainBps,
        uint64 enrolledAt
    );

    event AllowlistUpdated(
        address indexed vault,
        address indexed implementation,
        bool allowed,
        uint64 updatedAt
    );

    mapping(address => VaultPolicy) public policies;
    mapping(address => mapping(address => bool)) public allowlistedImplementations;
    address[] public enrolledVaults;

    /// @notice Registers or updates a vault's autonomous Reactive protection policy.
    function enrollVault(
        address vault,
        address safeHarbor,
        address allowlistedImpl,
        uint16 maxDrainBps
    ) external {
        require(vault != address(0), "ZERO_VAULT");
        require(safeHarbor != address(0), "ZERO_SAFE_HARBOR");
        require(maxDrainBps >= 500 && maxDrainBps <= 10000, "BPS_OUT_OF_RANGE");

        VaultPolicy storage existing = policies[vault];
        if (existing.enrolledAt == 0) {
            require(_hasVaultConsent(vault), "NOT_VAULT_OWNER");
            enrolledVaults.push(vault);
        } else {
            require(existing.vaultOwner == msg.sender, "NOT_POLICY_OWNER");
        }

        uint64 nowTs = uint64(block.timestamp);
        policies[vault] = VaultPolicy({
            vault: vault,
            vaultOwner: msg.sender,
            safeHarbor: safeHarbor,
            allowlistedImpl: allowlistedImpl,
            maxDrainBps: maxDrainBps,
            enrolledAt: nowTs,
            active: true
        });

        if (allowlistedImpl != address(0)) {
            allowlistedImplementations[vault][allowlistedImpl] = true;
        }

        emit VaultEnrolled(vault, safeHarbor, allowlistedImpl, maxDrainBps, nowTs);
    }

    function _hasVaultConsent(address vault) private view returns (bool) {
        if (msg.sender == vault) return true;
        if (vault.code.length == 0) return false;

        (bool success, bytes memory result) = vault.staticcall(abi.encodeWithSignature("owner()"));
        if (!success || result.length != 32) return false;
        // Compare the full word to reject non-canonical address encodings.
        uint256 owner = abi.decode(result, (uint256));
        return owner != 0 && owner == uint256(uint160(msg.sender));
    }

    /// @notice Adds or revokes a pre-audited implementation address for a vault.
    function setAllowlistedImplementation(
        address vault,
        address impl,
        bool allowed
    ) external {
        require(policies[vault].vaultOwner == msg.sender, "NOT_POLICY_OWNER");
        require(impl != address(0), "ZERO_IMPL");
        allowlistedImplementations[vault][impl] = allowed;
        emit AllowlistUpdated(vault, impl, allowed, uint64(block.timestamp));
    }

    function getEnrolledCount() external view returns (uint256) {
        return enrolledVaults.length;
    }
}

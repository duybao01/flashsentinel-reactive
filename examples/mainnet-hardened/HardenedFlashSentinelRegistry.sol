// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title HardenedFlashSentinelRegistry
/// @notice Registers paid vault policies and emits the events consumed by FlashSentinel Reactive.
contract HardenedFlashSentinelRegistry {
    error InsufficientEnrollmentFee(uint256 paid, uint256 required);
    error InvalidEnrollmentFee();
    error FeeWithdrawalFailed();

    address public immutable owner = msg.sender;
    uint256 public minEnrollmentFee = 0.001 ether;

    /// @notice Cumulative non-refundable ETH paid for a vault's enrollment and policy updates.
    mapping(address => uint256) public enrollmentBonds;

    event MinEnrollmentFeeUpdated(uint256 previousFee, uint256 newFee);
    event FeesWithdrawn(address indexed recipient, uint256 amount);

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

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    function setMinEnrollmentFee(uint256 newFee) external onlyOwner {
        if (newFee == 0) revert InvalidEnrollmentFee();
        emit MinEnrollmentFeeUpdated(minEnrollmentFee, newFee);
        minEnrollmentFee = newFee;
    }

    function withdrawFees(address payable recipient, uint256 amount) external onlyOwner {
        require(recipient != address(0), "ZERO_RECIPIENT");
        (bool ok, ) = recipient.call{value: amount}("");
        if (!ok) revert FeeWithdrawalFailed();
        emit FeesWithdrawn(recipient, amount);
    }

    /// @notice Registers or updates a vault's policy. Each enrollment event requires a fee.
    function enrollVault(
        address vault,
        address safeHarbor,
        address allowlistedImpl,
        uint16 maxDrainBps
    ) external payable {
        if (msg.value < minEnrollmentFee) {
            revert InsufficientEnrollmentFee(msg.value, minEnrollmentFee);
        }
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

        enrollmentBonds[vault] += msg.value;
        emit VaultEnrolled(vault, safeHarbor, allowlistedImpl, maxDrainBps, nowTs);
    }

    function _hasVaultConsent(address vault) private view returns (bool) {
        if (msg.sender == vault) return true;
        if (vault.code.length == 0) return false;

        (bool success, bytes memory result) = vault.staticcall(abi.encodeWithSignature("owner()"));
        if (!success || result.length != 32) return false;
        // Compare the full word to reject non-canonical address encodings.
        uint256 vaultOwner = abi.decode(result, (uint256));
        return vaultOwner != 0 && vaultOwner == uint256(uint160(msg.sender));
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

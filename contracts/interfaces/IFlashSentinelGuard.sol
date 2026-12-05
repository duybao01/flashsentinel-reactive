// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title IFlashSentinelGuard
/// @notice Drop-in 5-line interface for any EVM DeFi protocol (Base, Ethereum, Unichain)
///         to integrate autonomous Reactive Omni sub-second proxy & drain protection.
interface IFlashSentinelGuard {
    event EmergencyFrozenAndEvacuated(
        bytes32 indexed incidentId,
        address indexed safeHarbor,
        uint256 evacuatedWei,
        uint64 timestamp
    );

    function sentinelShield() external view returns (address);
    function sentinelSafeHarbor() external view returns (address);
    function frozen() external view returns (bool);
    function lastThreatEventTimestamp() external view returns (uint64);
    function emergencyFreezeAndEvacuate(
        address payable safeHarbor,
        bytes32 incidentId
    ) external returns (uint256 evacuatedWei);
}

/// @title FlashSentinelProtected
/// @notice Lightweight abstract mixin any DeFi Vault can inherit to opt into FlashSentinel
///         autonomous evacuation via FlashSentinelRegistry + Reactive Lasna Omni.
abstract contract FlashSentinelProtected is IFlashSentinelGuard {
    address public override sentinelShield;
    bool public override frozen;
    uint64 public override lastThreatEventTimestamp;
    address public immutable override sentinelSafeHarbor;

    constructor(address shield_, address safeHarbor_) {
        require(safeHarbor_ != address(0) && safeHarbor_ != address(this), "INVALID_SAFE_HARBOR");
        _setSentinelShield(shield_);
        sentinelSafeHarbor = safeHarbor_;
    }

    modifier onlySentinelShield() {
        require(msg.sender == sentinelShield, "ONLY_FLASH_SENTINEL_SHIELD");
        _;
    }

    modifier whenSentinelActive() {
        _requireSentinelActive();
        _;
    }

    modifier whenNotSentinelFrozen() {
        _requireSentinelActive();
        _;
    }

    function _requireSentinelActive() private view {
        require(!frozen, "FLASH_SENTINEL_VAULT_FROZEN");
    }

    function emergencyFreezeAndEvacuate(
        address payable safeHarbor,
        bytes32 incidentId
    ) external virtual override onlySentinelShield whenSentinelActive returns (uint256 evacuatedWei) {
        require(safeHarbor == sentinelSafeHarbor, "UNEXPECTED_SAFE_HARBOR");

        frozen = true;
        lastThreatEventTimestamp = uint64(block.timestamp);
        evacuatedWei = address(this).balance;
        if (evacuatedWei != 0) {
            (bool sent, ) = safeHarbor.call{value: evacuatedWei}("");
            require(sent, "EVACUATION_FAILED");
        }
        _afterEmergencyFreeze(safeHarbor, incidentId);
        emit EmergencyFrozenAndEvacuated(incidentId, safeHarbor, evacuatedWei, lastThreatEventTimestamp);
    }

    /// @dev Called after freezing and sweeping native ETH. A revert rolls back the evacuation.
    function _afterEmergencyFreeze(address payable safeHarbor, bytes32 incidentId) internal virtual {}

    function _setSentinelShield(address shield_) internal {
        require(shield_ != address(0), "ZERO_SHIELD");
        sentinelShield = shield_;
    }
}

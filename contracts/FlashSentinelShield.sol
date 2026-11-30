// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "../lib/reactive-lib/src/abstract-base/AbstractCallback.sol";

interface IMonitoredVault {
    function lastThreatEventTimestamp() external view returns (uint64);
    function emergencyFreezeAndEvacuate(
        address payable safeHarbor,
        bytes32 incidentId
    ) external returns (uint256 evacuatedWei);
}

interface IFlashSentinelRegistry {
    function policies(address vault)
        external
        view
        returns (
            address v,
            address vaultOwner,
            address safeHarbor,
            address allowlistedImpl,
            uint16 maxDrainBps,
            uint64 enrolledAt,
            bool active
        );
}

/// @title FlashSentinelShield
/// @notice Base Sepolia destination callback contract inheriting official `AbstractCallback`.
///         Authenticates Reactive Callback Proxy + RVM ID, enforces timestamp-based cooldowns
///         (Base Sepolia ~200ms blocks -> strictly `block.timestamp`, never `block.number`),
///         freezes & evacuates the compromised vault atomically, and logs verifiable on-chain latency.
contract FlashSentinelShield is AbstractCallback {
    uint8 public constant THREAT_PROXY_UPGRADE = 1;
    uint8 public constant THREAT_ADMIN_TAKEOVER = 2;
    uint8 public constant THREAT_RAPID_DRAIN = 3;

    struct IncidentRecord {
        bytes32 incidentId;
        address vault;
        address safeHarbor;
        uint8 threatType;
        uint8 threatScore;
        uint64 originTimestamp;
        uint64 reactiveTimestamp;
        uint64 callbackTimestamp;
        uint64 endToEndSeconds;
        uint256 evacuatedWei;
        bytes32 evidenceHash;
    }

    event ShieldExecuted(
        bytes32 indexed incidentId,
        address indexed vault,
        uint8 indexed threatType,
        uint8 threatScore,
        address safeHarbor,
        uint256 evacuatedWei,
        uint64 originTimestamp,
        uint64 reactiveTimestamp,
        uint64 callbackTimestamp,
        uint64 endToEndSeconds,
        bytes32 evidenceHash
    );

    event CooldownUpdated(uint64 oldCooldownSeconds, uint64 newCooldownSeconds);

    address public owner;
    IFlashSentinelRegistry public immutable registry;
    uint64 public cooldownSeconds;

    mapping(bytes32 => bool) public processedIncidents;
    mapping(address => uint64) public lastMitigationTimestamp;
    IncidentRecord[] public incidents;

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    /// @param callbackProxy Base Sepolia Callback Proxy (`0x476F44b11F5C942c58f4c8E3d0300E5710743585`)
    /// @param registryAddress Deployed FlashSentinelRegistry address on Base Sepolia
    /// @param initialCooldownSeconds Minimum seconds between mitigations per vault (timestamp-based)
    constructor(
        address callbackProxy,
        address registryAddress,
        uint64 initialCooldownSeconds
    ) AbstractCallback(callbackProxy) payable {
        require(callbackProxy != address(0), "ZERO_CALLBACK_PROXY");
        require(registryAddress != address(0), "ZERO_REGISTRY");
        owner = msg.sender;
        registry = IFlashSentinelRegistry(registryAddress);
        cooldownSeconds = initialCooldownSeconds;
    }

    /// @notice Executes autonomous freeze + fund evacuation upon Reactive Network callback.
    /// @dev First argument `rvmId` is injected by Reactive Network and verified via `rvmIdOnly(rvmId)`.
    function executeMitigation(
        address rvmId,
        bytes32 incidentId,
        address vault,
        uint8 threatType,
        uint8 threatScore,
        uint64 reactiveTimestamp,
        bytes32 evidenceHash
    ) external authorizedSenderOnly rvmIdOnly(rvmId) {
        (address safeHarbor, uint64 nowTs) = _validateAndMarkIncident(vault, incidentId);
        uint64 originTs = IMonitoredVault(vault).lastThreatEventTimestamp();

        // Execute atomic freeze + evacuation directly from vault to SafeHarbor
        // Shield's own balance remains strictly reserved for Reactive Callback Proxy gas reimbursement
        uint256 evacuatedWei = IMonitoredVault(vault).emergencyFreezeAndEvacuate(
            payable(safeHarbor),
            incidentId
        );

        _recordIncident(
            IncidentRecord({
                incidentId: incidentId,
                vault: vault,
                safeHarbor: safeHarbor,
                threatType: threatType,
                threatScore: threatScore,
                originTimestamp: originTs,
                reactiveTimestamp: reactiveTimestamp,
                callbackTimestamp: nowTs,
                endToEndSeconds: (originTs > 0 && nowTs >= originTs) ? (nowTs - originTs) : 0,
                evacuatedWei: evacuatedWei,
                evidenceHash: evidenceHash
            })
        );
    }

    function _validateAndMarkIncident(
        address vault,
        bytes32 incidentId
    ) internal returns (address safeHarbor, uint64 nowTs) {
        require(vault != address(0), "ZERO_VAULT");
        require(!processedIncidents[incidentId], "INCIDENT_ALREADY_PROCESSED");

        nowTs = uint64(block.timestamp);
        uint64 lastTs = lastMitigationTimestamp[vault];
        if (lastTs > 0 && cooldownSeconds > 0) {
            require(nowTs >= lastTs + cooldownSeconds, "COOLDOWN_ACTIVE");
        }

        bool active;
        (, , safeHarbor, , , , active) = registry.policies(vault);
        require(active && safeHarbor != address(0), "VAULT_NOT_ENROLLED");

        processedIncidents[incidentId] = true;
        lastMitigationTimestamp[vault] = nowTs;
    }

    function _recordIncident(IncidentRecord memory rec) internal {
        incidents.push(rec);
        emit ShieldExecuted(
            rec.incidentId,
            rec.vault,
            rec.threatType,
            rec.threatScore,
            rec.safeHarbor,
            rec.evacuatedWei,
            rec.originTimestamp,
            rec.reactiveTimestamp,
            rec.callbackTimestamp,
            rec.endToEndSeconds,
            rec.evidenceHash
        );
    }

    function setCooldownSeconds(uint64 newCooldownSeconds) external onlyOwner {
        uint64 old = cooldownSeconds;
        cooldownSeconds = newCooldownSeconds;
        emit CooldownUpdated(old, newCooldownSeconds);
    }

    function setRvmId(address newRvmId) external onlyOwner {
        require(newRvmId != address(0), "ZERO_RVM_ID");
        rvm_id = newRvmId;
    }

    function getIncidentCount() external view returns (uint256) {
        return incidents.length;
    }

    function getIncident(uint256 index) external view returns (IncidentRecord memory) {
        return incidents[index];
    }
}

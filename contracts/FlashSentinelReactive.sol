// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "../lib/reactive-lib/src/abstract-base/AbstractReactive.sol";

/// @title FlashSentinelReactive
/// @notice Autonomous on-chain threat detection & cross-chain evacuation brain deployed on
///         Reactive Network (Lasna Testnet / Mainnet). Listens to Base Sepolia (~200ms blocks)
///         EIP-1967 `Upgraded`, `AdminChanged`, `LargeDrainDetected`, and `VaultEnrolled` events,
///         filters out allowlisted upgrades (zero false positives), and fires immediate callbacks
///         to `FlashSentinelShield` on Base Sepolia.
contract FlashSentinelReactive is AbstractReactive {
    uint64 public constant CALLBACK_GAS_LIMIT = 800_000;

    // Canonical topic0 hashes
    // keccak256("Upgraded(address)")
    uint256 public constant TOPIC_UPGRADED =
        uint256(keccak256("Upgraded(address)"));
    // keccak256("AdminChanged(address,address)")
    uint256 public constant TOPIC_ADMIN_CHANGED =
        uint256(keccak256("AdminChanged(address,address)"));
    // keccak256("LargeDrainDetected(address,uint256,uint256,uint64)")
    uint256 public constant TOPIC_LARGE_DRAIN =
        uint256(keccak256("LargeDrainDetected(address,uint256,uint256,uint64)"));
    // keccak256("VaultEnrolled(address,address,address,uint16,uint64)")
    uint256 public constant TOPIC_VAULT_ENROLLED =
        uint256(keccak256("VaultEnrolled(address,address,address,uint16,uint64)"));
    // keccak256("AllowlistUpdated(address,address,bool,uint64)")
    uint256 public constant TOPIC_ALLOWLIST_UPDATED =
        uint256(keccak256("AllowlistUpdated(address,address,bool,uint64)"));

    uint8 public constant THREAT_PROXY_UPGRADE = 1;
    uint8 public constant THREAT_ADMIN_TAKEOVER = 2;
    uint8 public constant THREAT_RAPID_DRAIN = 3;

    struct MonitoredPolicy {
        uint16 maxDrainBps;
        bool active;
    }

    event ThreatClassified(
        bytes32 indexed incidentId,
        address indexed vault,
        uint8 threatType,
        uint8 threatScore,
        bool callbackEmitted,
        uint64 reactiveTimestamp
    );

    event BenignUpgradeIgnored(
        address indexed vault,
        address indexed allowlistedImpl,
        uint64 reactiveTimestamp
    );

    event PolicySyncedInVM(
        address indexed vault,
        address allowlistedImpl,
        uint16 maxDrainBps,
        uint64 reactiveTimestamp
    );

    address public owner;
    uint256 public immutable originChainId;
    uint256 public immutable destinationChainId;
    address public immutable registryAddress;
    address public immutable shieldAddress;

    // In-ReactVM deterministic security policy state (synced live from Base Sepolia Registry)
    mapping(address => MonitoredPolicy) public vmPolicies;
    mapping(address => mapping(address => bool)) public vmAllowlistedImpl;
    uint256 public vmEvaluatedLogs;
    uint256 public vmCallbacksTriggered;
    uint256 public vmBenignIgnored;

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    constructor(
        uint256 _originChainId,
        uint256 _destinationChainId,
        address _registryAddress,
        address _primaryVault,
        address _initialAllowlistedImpl,
        uint16 _initialMaxDrainBps,
        address _shieldAddress
    ) payable {
        require(_registryAddress != address(0), "ZERO_REGISTRY");
        require(_primaryVault != address(0), "ZERO_VAULT");
        require(_shieldAddress != address(0), "ZERO_SHIELD");

        owner = msg.sender;
        originChainId = _originChainId;
        destinationChainId = _destinationChainId;
        registryAddress = _registryAddress;
        shieldAddress = _shieldAddress;

        // Seed primary vault policy inside both RN and ReactVM state
        vmPolicies[_primaryVault] = MonitoredPolicy({
            maxDrainBps: _initialMaxDrainBps > 0 ? _initialMaxDrainBps : 2500,
            active: true
        });
        if (_initialAllowlistedImpl != address(0)) {
            vmAllowlistedImpl[_primaryVault][_initialAllowlistedImpl] = true;
        }

        // Only subscribe on Reactive Network (not inside ReactVM mirror instance)
        if (!vm) {
            // 1. Registry policy sync events
            service.subscribe(
                _originChainId,
                _registryAddress,
                TOPIC_VAULT_ENROLLED,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE
            );
            service.subscribe(
                _originChainId,
                _registryAddress,
                TOPIC_ALLOWLIST_UPDATED,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE,
                REACTIVE_IGNORE
            );
            // 2. Primary vault 3-vector exploit subscriptions
            _subscribeVaultInternal(_primaryVault);
        }
    }

    /// @notice Dynamically adds subscriptions for any newly enrolled Base Sepolia vault.
    function subscribeVault(address vault) external rnOnly onlyOwner {
        require(vault != address(0), "ZERO_VAULT");
        _subscribeVaultInternal(vault);
    }

    /// @notice Unsubscribes a decommissioned vault on Reactive Network.
    function unsubscribeVault(address vault) external rnOnly onlyOwner {
        service.unsubscribe(originChainId, vault, TOPIC_UPGRADED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        service.unsubscribe(originChainId, vault, TOPIC_ADMIN_CHANGED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        service.unsubscribe(originChainId, vault, TOPIC_LARGE_DRAIN, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    /// @notice Core autonomous ReactVM execution entry point invoked immediately on matching logs.
    function react(LogRecord calldata log) external vmOnly {
        vmEvaluatedLogs += 1;
        uint64 nowTs = uint64(block.timestamp);

        // 1. Live policy synchronization from FlashSentinelRegistry
        if (log._contract == registryAddress) {
            if (log.topic_0 == TOPIC_VAULT_ENROLLED) {
                address vault = address(uint160(log.topic_1));
                (address allowlistedImpl, uint16 maxDrainBps, ) = abi.decode(
                    log.data,
                    (address, uint16, uint64)
                );
                vmPolicies[vault] = MonitoredPolicy({
                    maxDrainBps: maxDrainBps,
                    active: true
                });
                if (allowlistedImpl != address(0)) {
                    vmAllowlistedImpl[vault][allowlistedImpl] = true;
                }
                emit PolicySyncedInVM(vault, allowlistedImpl, maxDrainBps, nowTs);
                return;
            }
            if (log.topic_0 == TOPIC_ALLOWLIST_UPDATED) {
                address vault = address(uint160(log.topic_1));
                address impl = address(uint160(log.topic_2));
                (bool allowed, ) = abi.decode(log.data, (bool, uint64));
                vmAllowlistedImpl[vault][impl] = allowed;
                return;
            }
            return;
        }

        // 2. Threat vector evaluation for monitored vault
        address targetVault = log._contract;
        MonitoredPolicy memory policy = vmPolicies[targetVault];
        if (!policy.active) {
            return;
        }

        bytes32 incidentId = keccak256(
            abi.encodePacked(log.chain_id, targetVault, log.tx_hash, log.log_index, log.topic_0)
        );

        // Vector A: EIP-1967 Proxy Implementation Upgrade
        if (log.topic_0 == TOPIC_UPGRADED) {
            address newImpl = address(uint160(log.topic_1));
            if (vmAllowlistedImpl[targetVault][newImpl]) {
                // Smart filtering: pre-audited allowlisted upgrade -> ZERO false-positive freeze!
                vmBenignIgnored += 1;
                emit BenignUpgradeIgnored(targetVault, newImpl, nowTs);
                return;
            }
            bytes32 evidenceHash = keccak256(abi.encodePacked("UPGRADED", newImpl));
            _dispatchMitigation(incidentId, targetVault, THREAT_PROXY_UPGRADE, 100, nowTs, evidenceHash);
            return;
        }

        // Vector B: EIP-1967 ProxyAdmin Takeover / Unexpected Admin Change
        if (log.topic_0 == TOPIC_ADMIN_CHANGED) {
            (address previousAdmin, address newAdmin) = abi.decode(log.data, (address, address));
            bytes32 evidenceHash = keccak256(abi.encodePacked("ADMIN_CHANGED", previousAdmin, newAdmin));
            _dispatchMitigation(incidentId, targetVault, THREAT_ADMIN_TAKEOVER, 95, nowTs, evidenceHash);
            return;
        }

        // Vector C: Rapid TVL Liquidity Drain Exceeding Policy Threshold
        if (log.topic_0 == TOPIC_LARGE_DRAIN) {
            address actor = address(uint160(log.topic_1));
            (uint256 amountWei, uint256 drainBps, uint64 originTs) = abi.decode(
                log.data,
                (uint256, uint256, uint64)
            );
            if (drainBps < policy.maxDrainBps) {
                vmBenignIgnored += 1;
                emit ThreatClassified(incidentId, targetVault, THREAT_RAPID_DRAIN, 25, false, nowTs);
                return;
            }
            uint8 score = drainBps >= 5000 ? 98 : 88;
            bytes32 evidenceHash = keccak256(
                abi.encodePacked("RAPID_DRAIN", actor, amountWei, drainBps, originTs)
            );
            _dispatchMitigation(incidentId, targetVault, THREAT_RAPID_DRAIN, score, nowTs, evidenceHash);
            return;
        }
    }

    function _dispatchMitigation(
        bytes32 incidentId,
        address vault,
        uint8 threatType,
        uint8 threatScore,
        uint64 reactiveTimestamp,
        bytes32 evidenceHash
    ) internal {
        vmCallbacksTriggered += 1;
        emit ThreatClassified(incidentId, vault, threatType, threatScore, true, reactiveTimestamp);

        // First argument `address(0)` is automatically replaced by Reactive Network with our RVM ID
        bytes memory payload = abi.encodeWithSignature(
            "executeMitigation(address,bytes32,address,uint8,uint8,uint64,bytes32)",
            address(0),
            incidentId,
            vault,
            threatType,
            threatScore,
            reactiveTimestamp,
            evidenceHash
        );

        emit Callback(destinationChainId, shieldAddress, CALLBACK_GAS_LIMIT, payload);
    }

    function _subscribeVaultInternal(address vault) internal {
        service.subscribe(originChainId, vault, TOPIC_UPGRADED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        service.subscribe(originChainId, vault, TOPIC_ADMIN_CHANGED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        service.subscribe(originChainId, vault, TOPIC_LARGE_DRAIN, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }
}

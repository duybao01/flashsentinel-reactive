// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";

/// @title HardenedFlashSentinelReactive
/// @notice Native 2026 Reactive Omni contract (Lasna Testnet 5318007 / Mainnet) inheriting
///         `Reactive-Network/reactive-lib-omni`'s `AbstractReactive` (`SYSTEM = 0x8888...8888`,
///         `onlySystem`, `SYSTEM.requestCallbackV_1_0(...)`).
///         Listens to Base Sepolia (~200ms blocks) EIP-1967 `Upgraded`, `AdminChanged`,
///         `LargeDrainDetected`, and `VaultEnrolled` events, dynamically subscribes newly enrolled
///         vaults in `react()`, ignores allowlisted upgrades and admin rotations,
///         and dispatches immediate evacuation callbacks to `FlashSentinelShield`.
contract HardenedFlashSentinelReactive is AbstractReactive {
    uint64 public constant CALLBACK_GAS_LIMIT = 2_000_000;

    // Canonical topic0 hashes
    uint256 public constant TOPIC_UPGRADED =
        uint256(keccak256("Upgraded(address)"));
    uint256 public constant TOPIC_ADMIN_CHANGED =
        uint256(keccak256("AdminChanged(address,address)"));
    uint256 public constant TOPIC_LARGE_DRAIN =
        uint256(keccak256("LargeDrainDetected(address,uint256,uint256,uint64)"));
    uint256 public constant TOPIC_VAULT_ENROLLED =
        uint256(keccak256("VaultEnrolled(address,address,address,uint16,uint64)"));
    uint256 public constant TOPIC_ALLOWLIST_UPDATED =
        uint256(keccak256("AllowlistUpdated(address,address,bool,uint64)"));

    uint8 public constant THREAT_PROXY_UPGRADE = 1;
    uint8 public constant THREAT_ADMIN_TAKEOVER = 2;
    uint8 public constant THREAT_RAPID_DRAIN = 3;

    struct MonitoredPolicy {
        uint16 maxDrainBps;
        bool active;
        bool subscribed;
    }

    event ThreatClassified(
        bytes32 indexed incidentId,
        address indexed vault,
        uint8 threatType,
        uint8 threatScore,
        bool callbackRequested,
        uint64 reactiveTimestamp
    );

    event BenignUpgradeIgnored(
        address indexed vault,
        address indexed allowlistedImpl,
        uint64 reactiveTimestamp
    );

    event BenignAdminRotationIgnored(address indexed vault, address indexed newAdmin);
    event AllowlistedAdminUpdated(address indexed admin, bool allowed);

    event PolicySyncedAndSubscribed(
        address indexed vault,
        address allowlistedImpl,
        uint16 maxDrainBps,
        uint64 reactiveTimestamp
    );

    event ShieldAddressUpdated(address indexed oldShield, address indexed newShield);
    event CrossChainRouteSet(address indexed originVault, address indexed destinationVault);

    address public owner;
    uint256 public immutable originChainId;
    uint256 public immutable destinationChainId;
    address public immutable registryAddress;
    address public shieldAddress;

    // Unified single-layer Reactive Omni state
    mapping(address => MonitoredPolicy) public policies;
    mapping(address => mapping(address => bool)) public allowlistedImpls;
    mapping(address => bool) public allowlistedAdmins;
    // Optional cross-chain vault routing (e.g. Base Sepolia L2 vault -> Ethereum Sepolia L1 treasury)
    mapping(address => address) public crossChainTargetVault;
    uint256 public evaluatedLogs;
    uint256 public callbacksRequested;
    uint256 public benignIgnored;

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    /// @dev Per Reactive Omni docs, deploy FlashSentinelReactive FIRST so its address can be passed
    ///      immutably as `callbackSender_` into `FlashSentinelShield`, then call `setShieldAddress(shield)`.
    constructor(
        uint256 _originChainId,
        uint256 _destinationChainId,
        address _registryAddress,
        address _primaryVault,
        address _initialAllowlistedImpl,
        uint16 _initialMaxDrainBps,
        address _initialShieldAddress
    ) payable {
        require(_registryAddress != address(0), "ZERO_REGISTRY");
        require(_primaryVault != address(0), "ZERO_VAULT");

        owner = msg.sender;
        originChainId = _originChainId;
        destinationChainId = _destinationChainId;
        registryAddress = _registryAddress;
        shieldAddress = _initialShieldAddress;

        policies[_primaryVault] = MonitoredPolicy({
            maxDrainBps: _initialMaxDrainBps > 0 ? _initialMaxDrainBps : 2500,
            active: true,
            subscribed: true
        });
        if (_initialAllowlistedImpl != address(0)) {
            allowlistedImpls[_primaryVault][_initialAllowlistedImpl] = true;
        }

        // Native Reactive Omni subscriptions via SYSTEM (0x8888...8888)
        SYSTEM.subscribe(
            _originChainId,
            _registryAddress,
            TOPIC_VAULT_ENROLLED,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            _originChainId,
            _registryAddress,
            TOPIC_ALLOWLIST_UPDATED,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
        _subscribeVaultInternal(_primaryVault);
    }

    /// @notice Sets the deployed destination `FlashSentinelShield` callback recipient address.
    function setShieldAddress(address _shieldAddress) external onlyOwner {
        require(_shieldAddress != address(0), "ZERO_SHIELD");
        address old = shieldAddress;
        shieldAddress = _shieldAddress;
        emit ShieldAddressUpdated(old, _shieldAddress);
    }

    /// @notice Allows or revokes an approved new admin across monitored vaults.
    function setAllowlistedAdmin(address admin, bool allowed) external onlyOwner {
        require(admin != address(0), "ZERO_ADMIN");
        allowlistedAdmins[admin] = allowed;
        emit AllowlistedAdminUpdated(admin, allowed);
    }

    /// @notice Maps an origin-chain monitored vault to a companion vault on `destinationChainId`
    ///         (enabling true multi-chain evacuation, e.g., Base Sepolia L2 exploit -> Eth Sepolia L1 freeze).
    function setCrossChainTargetVault(address originVault, address destinationVault) external onlyOwner {
        require(originVault != address(0) && destinationVault != address(0), "ZERO_VAULT");
        crossChainTargetVault[originVault] = destinationVault;
        emit CrossChainRouteSet(originVault, destinationVault);
    }

    /// @notice Manually subscribe an additional vault on Reactive Omni.
    function subscribeVault(address vault) external onlyOwner {
        require(vault != address(0), "ZERO_VAULT");
        policies[vault].subscribed = true;
        _subscribeVaultInternal(vault);
    }

    /// @notice Unsubscribe a decommissioned vault on Reactive Omni.
    function unsubscribeVault(address vault) external onlyOwner {
        policies[vault].active = false;
        policies[vault].subscribed = false;
        SYSTEM.unsubscribe(originChainId, vault, TOPIC_UPGRADED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.unsubscribe(originChainId, vault, TOPIC_ADMIN_CHANGED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.unsubscribe(originChainId, vault, TOPIC_LARGE_DRAIN, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    /// @inheritdoc IReactive
    function react(LogRecord memory log_) external override onlySystem {
        evaluatedLogs += 1;
        uint64 nowTs = uint64(block.timestamp);

        // 1. Live policy sync + dynamic runtime subscription right inside react() (Reactive Omni native!)
        if (log_.contractAddress == registryAddress) {
            if (log_.topic0 == TOPIC_VAULT_ENROLLED) {
                address vault = address(uint160(log_.topic1));
                (address allowlistedImpl, uint16 maxDrainBps, ) = abi.decode(
                    log_.data,
                    (address, uint16, uint64)
                );
                bool alreadySub = policies[vault].subscribed;
                policies[vault] = MonitoredPolicy({
                    maxDrainBps: maxDrainBps,
                    active: true,
                    subscribed: true
                });
                if (allowlistedImpl != address(0)) {
                    allowlistedImpls[vault][allowlistedImpl] = true;
                }
                if (!alreadySub) {
                    _subscribeVaultInternal(vault);
                }
                emit PolicySyncedAndSubscribed(vault, allowlistedImpl, maxDrainBps, nowTs);
                return;
            }
            if (log_.topic0 == TOPIC_ALLOWLIST_UPDATED) {
                address vault = address(uint160(log_.topic1));
                address impl = address(uint160(log_.topic2));
                (bool allowed, ) = abi.decode(log_.data, (bool, uint64));
                allowlistedImpls[vault][impl] = allowed;
                return;
            }
            return;
        }

        // 2. Deterministic threat evaluation for monitored vault
        address targetVault = log_.contractAddress;
        MonitoredPolicy memory policy = policies[targetVault];
        if (!policy.active || shieldAddress == address(0)) {
            return;
        }

        bytes32 incidentId = keccak256(
            abi.encodePacked(log_.chainId, targetVault, log_.txHash, log_.logIndex, log_.topic0)
        );

        // Vector A: EIP-1967 Proxy Implementation Upgrade
        if (log_.topic0 == TOPIC_UPGRADED) {
            address newImpl = address(uint160(log_.topic1));
            if (allowlistedImpls[targetVault][newImpl]) {
                benignIgnored += 1;
                emit BenignUpgradeIgnored(targetVault, newImpl, nowTs);
                return;
            }
            bytes32 evidenceHash = keccak256(abi.encodePacked("UPGRADED", newImpl));
            _requestMitigationCallback(incidentId, targetVault, THREAT_PROXY_UPGRADE, 100, nowTs, evidenceHash);
            return;
        }

        // Vector B: EIP-1967 ProxyAdmin Takeover
        if (log_.topic0 == TOPIC_ADMIN_CHANGED) {
            (address previousAdmin, address newAdmin) = abi.decode(log_.data, (address, address));
            if (allowlistedAdmins[newAdmin]) {
                benignIgnored += 1;
                emit BenignAdminRotationIgnored(targetVault, newAdmin);
                return;
            }
            bytes32 evidenceHash = keccak256(abi.encodePacked("ADMIN_CHANGED", previousAdmin, newAdmin));
            _requestMitigationCallback(incidentId, targetVault, THREAT_ADMIN_TAKEOVER, 95, nowTs, evidenceHash);
            return;
        }

        // Vector C: Rapid TVL Liquidity Drain
        if (log_.topic0 == TOPIC_LARGE_DRAIN) {
            address actor = address(uint160(log_.topic1));
            (uint256 amountWei, uint256 drainBps, uint64 originTs) = abi.decode(
                log_.data,
                (uint256, uint256, uint64)
            );
            if (drainBps < policy.maxDrainBps) {
                benignIgnored += 1;
                emit ThreatClassified(incidentId, targetVault, THREAT_RAPID_DRAIN, 25, false, nowTs);
                return;
            }
            uint8 score = drainBps >= 5000 ? 98 : 88;
            bytes32 evidenceHash = keccak256(
                abi.encodePacked("RAPID_DRAIN", actor, amountWei, drainBps, originTs)
            );
            _requestMitigationCallback(incidentId, targetVault, THREAT_RAPID_DRAIN, score, nowTs, evidenceHash);
            return;
        }
    }

    function _requestMitigationCallback(
        bytes32 incidentId,
        address vault,
        uint8 threatType,
        uint8 threatScore,
        uint64 reactiveTimestamp,
        bytes32 evidenceHash
    ) internal {
        callbacksRequested += 1;
        emit ThreatClassified(incidentId, vault, threatType, threatScore, true, reactiveTimestamp);

        address targetDestVault = crossChainTargetVault[vault] != address(0)
            ? crossChainTargetVault[vault]
            : vault;

        // Reactive Omni replaces the first 160 bits (address(0)) with address(this) before delivering
        bytes memory payload = abi.encodeWithSignature(
            "executeMitigation(address,bytes32,address,uint8,uint8,uint64,bytes32)",
            address(0),
            incidentId,
            targetDestVault,
            threatType,
            threatScore,
            reactiveTimestamp,
            evidenceHash
        );

        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: destinationChainId,
                recipient: shieldAddress,
                gasLimit: CALLBACK_GAS_LIMIT,
                payload: payload
            })
        );
    }

    function _subscribeVaultInternal(address vault) internal {
        SYSTEM.subscribe(originChainId, vault, TOPIC_UPGRADED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(originChainId, vault, TOPIC_ADMIN_CHANGED, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(originChainId, vault, TOPIC_LARGE_DRAIN, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }
}

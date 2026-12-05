// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { MonitoredDeFiVault } from "../contracts/MonitoredDeFiVault.sol";
import { FlashSentinelRegistry } from "../contracts/FlashSentinelRegistry.sol";
import { FlashSentinelReactive } from "../contracts/FlashSentinelReactive.sol";
import { FlashSentinelShield } from "../contracts/FlashSentinelShield.sol";
import { FlashSentinelProtected } from "../contracts/interfaces/IFlashSentinelGuard.sol";

interface Vm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }

    function etch(address target, bytes calldata code) external;
    function warp(uint256 newTimestamp) external;
    function prank(address msgSender) external;
    function deal(address who, uint256 newBalance) external;
    function expectRevert(bytes calldata revertData) external;
    function expectCall(address callee, bytes calldata data) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
}

contract ProtectedVaultFixture is FlashSentinelProtected {
    constructor(address shield, address harbor, bool selfHarbor)
        FlashSentinelProtected(shield, selfHarbor ? address(this) : harbor)
    {}

    function deposit() external payable whenNotSentinelFrozen {}
}

contract MockERC20 {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract ExternalAssetVault is FlashSentinelProtected {
    event Upgraded(address indexed implementation);

    MockERC20 public immutable token;
    bytes32 public evacuatedIncident;

    constructor(address shield, address harbor, MockERC20 token_) FlashSentinelProtected(shield, harbor) {
        token = token_;
    }

    function deposit() external payable whenNotSentinelFrozen {}

    function enroll(FlashSentinelRegistry registry, address implementation, uint16 maxDrainBps) external {
        registry.enrollVault(address(this), sentinelSafeHarbor, implementation, maxDrainBps);
    }

    function upgradeTo(address implementation) external whenNotSentinelFrozen {
        emit Upgraded(implementation);
    }

    function _afterEmergencyFreeze(address payable harbor, bytes32 incidentId) internal override {
        require(frozen && address(this).balance == 0, "HOOK_RAN_BEFORE_FREEZE_OR_ETH_SWEEP");
        evacuatedIncident = incidentId;
        require(token.transfer(harbor, token.balanceOf(address(this))), "TOKEN_SWEEP_FAILED");
    }
}

contract FlashSentinelProtectedTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant SHIELD = address(0x51E1D);
    address payable internal constant SAFE_HARBOR = payable(address(0x5AFE));
    bytes32 internal constant INCIDENT = keccak256("protected-vault-incident");
    uint256 internal constant DEPOSIT = 1.5 ether;
    ProtectedVaultFixture internal vault;

    function setUp() public {
        vault = new ProtectedVaultFixture(SHIELD, SAFE_HARBOR, false);
    }

    function testRejectsInvalidConstructorAddresses() public {
        vm.expectRevert(abi.encodeWithSignature("Error(string)", "ZERO_SHIELD"));
        new ProtectedVaultFixture(address(0), SAFE_HARBOR, false);

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "INVALID_SAFE_HARBOR"));
        new ProtectedVaultFixture(SHIELD, address(0), false);

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "INVALID_SAFE_HARBOR"));
        new ProtectedVaultFixture(SHIELD, SAFE_HARBOR, true);
    }

    function testRejectsUnauthorizedCallerAndUnexpectedSafeHarbor() public {
        vm.deal(address(this), DEPOSIT);
        vault.deposit{ value: DEPOSIT }();

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "ONLY_FLASH_SENTINEL_SHIELD"));
        vault.emergencyFreezeAndEvacuate(SAFE_HARBOR, INCIDENT);

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "UNEXPECTED_SAFE_HARBOR"));
        vm.prank(SHIELD);
        vault.emergencyFreezeAndEvacuate(payable(address(this)), INCIDENT);

        require(!vault.frozen(), "VAULT_MUST_STAY_ACTIVE");
        require(vault.lastThreatEventTimestamp() == 0, "THREAT_TIMESTAMP_CHANGED");
        require(address(vault).balance == DEPOSIT, "VAULT_BALANCE_CHANGED");
    }

    function testShieldSweepsEthAndFreezesGuardedDeposits() public {
        uint64 timestamp = 1_796_001_000;
        vm.warp(timestamp);
        vm.deal(address(this), DEPOSIT);
        vault.deposit{ value: DEPOSIT }();
        uint256 harborBefore = SAFE_HARBOR.balance;

        require(vault.sentinelShield() == SHIELD, "WRONG_SHIELD");
        require(vault.sentinelSafeHarbor() == SAFE_HARBOR, "WRONG_CONFIGURED_HARBOR");
        vm.prank(SHIELD);
        uint256 evacuated = vault.emergencyFreezeAndEvacuate(SAFE_HARBOR, INCIDENT);
        require(evacuated == DEPOSIT, "WRONG_EVACUATED_AMOUNT");
        require(address(vault).balance == 0, "VAULT_BALANCE_REMAINS");
        require(SAFE_HARBOR.balance == harborBefore + DEPOSIT, "HARBOR_BALANCE_MISMATCH");
        require(vault.frozen(), "VAULT_NOT_FROZEN");
        require(vault.lastThreatEventTimestamp() == timestamp, "WRONG_THREAT_TIMESTAMP");

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "FLASH_SENTINEL_VAULT_FROZEN"));
        vault.deposit();

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "FLASH_SENTINEL_VAULT_FROZEN"));
        vm.prank(SHIELD);
        vault.emergencyFreezeAndEvacuate(SAFE_HARBOR, INCIDENT);
    }
}

contract MockOmniSystemForFoundry {
    ISystemContract.CallbackConfiguration_V_1_0 public lastCallback;
    uint256 public callbackCount;
    uint256 public subscriptionCount;

    receive() external payable {}

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function subscribe(uint256, address, uint256, uint256, uint256, uint256) external {
        subscriptionCount += 1;
    }

    function unsubscribe(uint256, address, uint256, uint256, uint256, uint256) external {}

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory cfg) external {
        callbackCount += 1;
        lastCallback = cfg;
    }

    function deliver(address payable reactiveContract, IReactive.LogRecord memory rec) external {
        IReactive(reactiveContract).react(rec);
    }
}

contract MockCallbackProxyForFoundry is IPayable {
    receive() external payable {}

    function debt(address) external pure override returns (uint256) {
        return 0;
    }

    function forward(address shield, bytes calldata payload) external {
        (bool ok, bytes memory ret) = shield.call(payload);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }
}

/// @title FlashSentinelTest
/// @notice Zero-dependency Foundry test suite (`forge test`) covering all 4 Reactive Omni
///         defense scenarios, dynamic runtime `SYSTEM.subscribe()`, access-control invariants,
///         `block.timestamp` cooldowns, replay protection, and fuzzing on `drainBps`.
contract FlashSentinelTest {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant OMNI_SYSTEM = 0x8888888888888888888888888888888888888888;
    uint256 internal constant BASE_SEPOLIA = 84532;
    uint256 internal constant IGNORE_TOPIC = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;

    MockOmniSystemForFoundry internal mockSys;
    MockCallbackProxyForFoundry internal mockProxy;
    MonitoredDeFiVault internal vault;
    FlashSentinelRegistry internal registry;
    FlashSentinelReactive internal reactive;
    FlashSentinelShield internal shield;

    address internal safeHarbor = address(0x5AFE);
    address internal initialImpl = address(0x1111);
    address internal allowlistedImpl = address(0x2222);
    address internal maliciousImpl = address(0xBAD1);
    address internal initialAdmin = address(0xAD01);

    function setUp() public {
        vm.warp(1_796_100_000);
        MockOmniSystemForFoundry template = new MockOmniSystemForFoundry();
        vm.etch(OMNI_SYSTEM, address(template).code);
        mockSys = MockOmniSystemForFoundry(payable(OMNI_SYSTEM));

        mockProxy = new MockCallbackProxyForFoundry();
        vault = new MonitoredDeFiVault{ value: 10 ether }(initialImpl, initialAdmin);
        registry = new FlashSentinelRegistry();
        registry.enrollVault(address(vault), safeHarbor, allowlistedImpl, 2500);

        reactive = new FlashSentinelReactive(
            BASE_SEPOLIA,
            BASE_SEPOLIA,
            address(registry),
            address(vault),
            allowlistedImpl,
            2500,
            address(0)
        );
        shield = new FlashSentinelShield{ value: 1 ether }(
            IPayable(payable(address(mockProxy))),
            address(reactive),
            address(registry),
            5
        );
        reactive.setShieldAddress(address(shield));
        vault.setSentinelShield(address(shield));
    }

    function testEnrollmentRequiresVaultOwnerAndPreservesPolicyOwnerCheck() public {
        MonitoredDeFiVault unenrolledVault = new MonitoredDeFiVault(initialImpl, initialAdmin);
        address target = address(unenrolledVault);
        address attacker = address(0xBAD2);
        uint256 enrolledBefore = registry.getEnrolledCount();

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "NOT_VAULT_OWNER"));
        vm.prank(attacker);
        registry.enrollVault(target, attacker, maliciousImpl, 2500);
        require(registry.getEnrolledCount() == enrolledBefore, "UNAUTHORIZED_ENROLLMENT");
        require(!registry.allowlistedImplementations(target, maliciousImpl), "UNAUTHORIZED_ALLOWLIST_ENTRY");

        require(unenrolledVault.owner() == address(this), "WRONG_VAULT_OWNER");
        registry.enrollVault(target, safeHarbor, allowlistedImpl, 2500);
        (, address owner, address harbor, , , , bool active) = registry.policies(target);
        require(owner == unenrolledVault.owner() && harbor == safeHarbor && active, "WRONG_ENROLLED_POLICY");

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "NOT_POLICY_OWNER"));
        vm.prank(attacker);
        registry.enrollVault(target, attacker, maliciousImpl, 2500);

        registry.enrollVault(target, safeHarbor, allowlistedImpl, 3000);
        require(registry.getEnrolledCount() == enrolledBefore + 1, "DUPLICATE_ENROLLMENT");
    }

    function testNonOwnableContractCanOnlyEnrollItself() public {
        ExternalAssetVault nonOwnableVault = new ExternalAssetVault(address(shield), safeHarbor, new MockERC20());
        address target = address(nonOwnableVault);
        address attacker = address(0xBAD2);

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "NOT_VAULT_OWNER"));
        vm.prank(attacker);
        registry.enrollVault(target, attacker, maliciousImpl, 2500);

        nonOwnableVault.enroll(registry, allowlistedImpl, 2500);
        (, address owner, address harbor, , , , bool active) = registry.policies(target);
        require(owner == target && harbor == safeHarbor && active, "WRONG_SELF_ENROLLED_POLICY");
    }

    function testEoaCanOnlyEnrollItself() public {
        address eoa = address(0xE0A);
        address attacker = address(0xBAD2);

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "NOT_VAULT_OWNER"));
        vm.prank(attacker);
        registry.enrollVault(eoa, attacker, maliciousImpl, 2500);

        vm.prank(eoa);
        registry.enrollVault(eoa, safeHarbor, allowlistedImpl, 2500);
        (, address owner, , , , , bool active) = registry.policies(eoa);
        require(owner == eoa && active, "WRONG_EOA_POLICY");
    }

    function testAllowlistedUpgradeZeroFalsePositives() public {
        vault.upgradeTo(allowlistedImpl);
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(vault),
            topic0: reactive.TOPIC_UPGRADED(),
            topic1: uint256(uint160(allowlistedImpl)),
            topic2: 0,
            topic3: 0,
            data: "",
            blockNumber: 1,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256("allowlisted")),
            logIndex: 0
        });
        mockSys.deliver(payable(address(reactive)), rec);
        require(reactive.benignIgnored() == 1, "EXPECTED_BENIGN_IGNORED");
        require(mockSys.callbackCount() == 0, "NO_CALLBACK_EXPECTED");
        require(!vault.frozen(), "VAULT_MUST_STAY_ACTIVE");
    }

    function testMaliciousUpgradeEvacuatesVaultToSafeHarbor() public {
        vault.upgradeTo(maliciousImpl);
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(vault),
            topic0: reactive.TOPIC_UPGRADED(),
            topic1: uint256(uint160(maliciousImpl)),
            topic2: 0,
            topic3: 0,
            data: "",
            blockNumber: 2,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256("malicious")),
            logIndex: 0
        });
        mockSys.deliver(payable(address(reactive)), rec);
        require(mockSys.callbackCount() == 1, "CALLBACK_NOT_REQUESTED");

        (, , , bytes memory rawPayload) = mockSys.lastCallback();
        bytes memory stamped = _stampReactiveSender(rawPayload, address(reactive));
        vm.warp(block.timestamp + 1);
        mockProxy.forward(address(shield), stamped);

        require(vault.frozen(), "VAULT_NOT_FROZEN");
        require(safeHarbor.balance == 10 ether, "FUNDS_NOT_EVACUATED");
        require(address(shield).balance == 1 ether, "GAS_RESERVE_TOUCHED");
        require(shield.getIncidentCount() == 1, "INCIDENT_NOT_LOGGED");
    }

    function testOnlySystemProtectsReact() public {
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(vault),
            topic0: reactive.TOPIC_UPGRADED(),
            topic1: uint256(uint160(maliciousImpl)),
            topic2: 0,
            topic3: 0,
            data: "",
            blockNumber: 3,
            opCode: 0,
            blockHash: 0,
            txHash: 123,
            logIndex: 0
        });
        vm.expectRevert(
            abi.encodeWithSignature(
                "NotAuthorized(address,address)",
                address(this),
                address(0x8888888888888888888888888888888888888888)
            )
        );
        reactive.react(rec);
    }

    function testShieldRejectsUnauthorizedCallbackProxy() public {
        bytes32 incidentId = keccak256("unauthorized-proxy");
        bytes memory payload = _mitigationPayload(incidentId);
        MockCallbackProxyForFoundry otherProxy = new MockCallbackProxyForFoundry();

        vm.expectRevert(abi.encodeWithSignature("NotAuthorized(address,address)", address(otherProxy), address(mockProxy)));
        otherProxy.forward(address(shield), payload);

        _assertMitigationRejected(incidentId);
    }

    function testShieldRejectsUnauthorizedReactiveSender() public {
        bytes32 incidentId = keccak256("unauthorized-reactive-sender");
        bytes memory payload = _stampReactiveSender(_mitigationPayload(incidentId), maliciousImpl);

        vm.expectRevert(abi.encodeWithSignature("CallbackNotAuthorized(address,address)", maliciousImpl, address(reactive)));
        mockProxy.forward(address(shield), payload);

        _assertMitigationRejected(incidentId);
    }

    function testShieldRejectsIncidentReplayAfterCooldown() public {
        bytes32 incidentId = keccak256("replay");
        bytes memory payload = _mitigationPayload(incidentId);
        mockProxy.forward(address(shield), payload);
        uint64 firstMitigation = shield.lastMitigationTimestamp(address(vault));
        vm.warp(firstMitigation + shield.cooldownSeconds());

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "INCIDENT_ALREADY_PROCESSED"));
        mockProxy.forward(address(shield), payload);

        require(shield.processedIncidents(incidentId), "INCIDENT_MUST_STAY_PROCESSED");
        require(shield.getIncidentCount() == 1, "REPLAY_RECORDED");
        require(shield.lastMitigationTimestamp(address(vault)) == firstMitigation, "REPLAY_CHANGED_COOLDOWN");
    }

    function testShieldCooldownUsesTimestampAndAllowsRetryAtBoundary() public {
        mockProxy.forward(address(shield), _mitigationPayload(keccak256("first")));
        uint64 firstMitigation = shield.lastMitigationTimestamp(address(vault));
        uint64 deadline = firstMitigation + shield.cooldownSeconds();
        bytes32 secondIncident = keccak256("second");
        bytes memory secondPayload = _mitigationPayload(secondIncident);

        vm.warp(deadline - 1);
        vm.expectRevert(abi.encodeWithSignature("Error(string)", "COOLDOWN_ACTIVE"));
        mockProxy.forward(address(shield), secondPayload);
        require(!shield.processedIncidents(secondIncident), "COOLDOWN_CONSUMED_INCIDENT");
        require(shield.getIncidentCount() == 1, "REJECTED_INCIDENT_RECORDED");
        require(shield.lastMitigationTimestamp(address(vault)) == firstMitigation, "COOLDOWN_TIMESTAMP_CHANGED");

        vm.warp(deadline);
        mockProxy.forward(address(shield), secondPayload);
        require(shield.processedIncidents(secondIncident), "RETRY_NOT_PROCESSED");
        require(shield.getIncidentCount() == 2, "RETRY_NOT_RECORDED");
        require(shield.getIncident(1).callbackTimestamp == deadline, "WRONG_CALLBACK_TIMESTAMP");
        require(shield.lastMitigationTimestamp(address(vault)) == deadline, "WRONG_MITIGATION_TIMESTAMP");
    }

    function testAdminChangedRequestsTypeTwoScoreNinetyFive() public {
        vm.recordLogs();
        vault.changeAdmin(maliciousImpl);
        _deliverRecordedLog(1);
        _forwardOnlyCallback();

        FlashSentinelShield.IncidentRecord memory incident = shield.getIncident(0);
        require(incident.vault == address(vault), "WRONG_TARGET_VAULT");
        require(incident.threatType == 2 && incident.threatScore == 95, "WRONG_ADMIN_CLASSIFICATION");
        require(
            incident.evidenceHash == keccak256(abi.encodePacked("ADMIN_CHANGED", initialAdmin, maliciousImpl)),
            "WRONG_ADMIN_EVIDENCE"
        );
        require(vault.frozen(), "VAULT_NOT_FROZEN");
    }

    function testAllowlistUpdatedGrantAndRevokeChangeReactDecisions() public {
        vm.recordLogs();
        registry.setAllowlistedImplementation(address(vault), maliciousImpl, true);
        _deliverRecordedLog(1);
        require(reactive.allowlistedImpls(address(vault), maliciousImpl), "GRANT_NOT_SYNCED");

        vm.recordLogs();
        vault.upgradeTo(maliciousImpl);
        _deliverRecordedLog(2);
        require(reactive.benignIgnored() == 1, "GRANTED_UPGRADE_NOT_IGNORED");
        require(mockSys.callbackCount() == 0, "GRANTED_UPGRADE_REQUESTED_CALLBACK");

        vm.recordLogs();
        registry.setAllowlistedImplementation(address(vault), maliciousImpl, false);
        _deliverRecordedLog(3);
        require(!reactive.allowlistedImpls(address(vault), maliciousImpl), "REVOCATION_NOT_SYNCED");

        vm.recordLogs();
        vault.upgradeTo(maliciousImpl);
        _deliverRecordedLog(4);
        _forwardOnlyCallback();
        require(shield.getIncident(0).threatType == 1 && vault.frozen(), "REVOKED_UPGRADE_NOT_MITIGATED");
    }

    function testExternalSdkVaultEnrollmentSubscribesAndEvacuatesEthAndTokens() public {
        MockERC20 token = new MockERC20();
        ExternalAssetVault externalVault = new ExternalAssetVault(address(shield), safeHarbor, token);
        address target = address(externalVault);
        uint256 depositWei = 2 ether;
        uint256 depositTokens = 750 ether;
        externalVault.deposit{value: depositWei}();
        token.mint(target, depositTokens);
        uint256 harborBefore = safeHarbor.balance;
        uint256 shieldBefore = address(shield).balance;

        uint256 subscriptionsBefore = mockSys.subscriptionCount();
        _expectVaultSubscription(target, reactive.TOPIC_UPGRADED());
        _expectVaultSubscription(target, reactive.TOPIC_ADMIN_CHANGED());
        _expectVaultSubscription(target, reactive.TOPIC_LARGE_DRAIN());
        vm.recordLogs();
        externalVault.enroll(registry, allowlistedImpl, 2500);
        _deliverRecordedLog(1);
        require(mockSys.subscriptionCount() == subscriptionsBefore + 3, "WRONG_DYNAMIC_SUBSCRIPTION_COUNT");

        vm.recordLogs();
        externalVault.upgradeTo(maliciousImpl);
        _deliverRecordedLog(2);
        _forwardOnlyCallback();

        FlashSentinelShield.IncidentRecord memory incident = shield.getIncident(0);
        require(externalVault.frozen(), "SDK_VAULT_NOT_FROZEN");
        require(incident.vault == target && incident.safeHarbor == safeHarbor, "WRONG_INCIDENT_ADDRESSES");
        require(incident.incidentId != bytes32(0) && externalVault.evacuatedIncident() == incident.incidentId, "WRONG_HOOK_INCIDENT");
        require(incident.evacuatedWei == depositWei && target.balance == 0, "WRONG_ETH_EVACUATION");
        require(safeHarbor.balance == harborBefore + depositWei, "HARBOR_ETH_MISMATCH");
        require(token.balanceOf(target) == 0 && token.balanceOf(safeHarbor) == depositTokens, "WRONG_TOKEN_EVACUATION");
        require(address(shield).balance == shieldBefore, "GAS_RESERVE_TOUCHED");

        vm.expectRevert(abi.encodeWithSignature("Error(string)", "FLASH_SENTINEL_VAULT_FROZEN"));
        externalVault.deposit();
    }

    function testDynamicRuntimeSubscriptionInsideReact() public {
        address secondVault = address(0x9999);
        uint256 beforeSubs = mockSys.subscriptionCount();
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(registry),
            topic0: reactive.TOPIC_VAULT_ENROLLED(),
            topic1: uint256(uint160(secondVault)),
            topic2: uint256(uint160(safeHarbor)),
            topic3: 0,
            data: abi.encode(allowlistedImpl, uint16(2000), uint64(block.timestamp)),
            blockNumber: 4,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256("enroll-2")),
            logIndex: 0
        });
        mockSys.deliver(payable(address(reactive)), rec);
        require(mockSys.subscriptionCount() == beforeSubs + 3, "EXPECTED_3_DYNAMIC_SUBS");
    }

    function testCrossChainVaultRoutingEvacuatesCompanionL1Treasury() public {
        MonitoredDeFiVault l1Treasury = new MonitoredDeFiVault{ value: 5 ether }(initialImpl, initialAdmin);
        registry.enrollVault(address(l1Treasury), safeHarbor, allowlistedImpl, 2500);
        l1Treasury.setSentinelShield(address(shield));
        reactive.setCrossChainTargetVault(address(vault), address(l1Treasury));

        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(vault),
            topic0: reactive.TOPIC_UPGRADED(),
            topic1: uint256(uint160(maliciousImpl)),
            topic2: 0,
            topic3: 0,
            data: "",
            blockNumber: 9,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256("cross-chain-l2-to-l1")),
            logIndex: 0
        });
        mockSys.deliver(payable(address(reactive)), rec);
        require(mockSys.callbackCount() == 1, "EXPECTED_CROSS_CHAIN_CALLBACK");

        (, , , bytes memory rawPayload) = mockSys.lastCallback();
        bytes memory stamped = _stampReactiveSender(rawPayload, address(reactive));
        vm.warp(block.timestamp + 2);
        mockProxy.forward(address(shield), stamped);

        require(l1Treasury.frozen(), "L1_TREASURY_NOT_FROZEN");
        require(safeHarbor.balance == 5 ether, "L1_TREASURY_NOT_EVACUATED");
    }

    function testFuzzRapidDrainThreshold(uint16 inputBps) public {
        uint16 drainBps = (inputBps % 10_000) + 1;
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(vault),
            topic0: reactive.TOPIC_LARGE_DRAIN(),
            topic1: uint256(uint160(address(0xCAFE))),
            topic2: 0,
            topic3: 0,
            data: abi.encode(uint256(1 ether), uint256(drainBps), uint64(block.timestamp)),
            blockNumber: 5,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256(abi.encodePacked("fuzz", drainBps))),
            logIndex: 0
        });
        uint256 beforeCb = mockSys.callbackCount();
        mockSys.deliver(payable(address(reactive)), rec);
        if (drainBps >= 2500) {
            require(mockSys.callbackCount() == beforeCb + 1, "ABOVE_THRESHOLD_MUST_TRIGGER");
        } else {
            require(mockSys.callbackCount() == beforeCb, "BELOW_THRESHOLD_MUST_IGNORE");
        }
    }

    function testFuzzShieldGasReserveNeverDrainedByVaultEvacuation(uint96 depositWei) public {
        uint256 amount = uint256(depositWei % 50 ether) + 1 wei;
        vm.deal(address(this), amount + 2 ether);
        MonitoredDeFiVault fuzzedVault = new MonitoredDeFiVault{ value: amount }(initialImpl, initialAdmin);
        registry.enrollVault(address(fuzzedVault), safeHarbor, allowlistedImpl, 2500);
        fuzzedVault.setSentinelShield(address(shield));

        uint256 shieldBefore = address(shield).balance;
        uint256 safeBefore = safeHarbor.balance;

        // Deliver VaultEnrolled to reactive so it dynamically subscribes & activates policy in react()
        IReactive.LogRecord memory enrollRec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(registry),
            topic0: reactive.TOPIC_VAULT_ENROLLED(),
            topic1: uint256(uint160(address(fuzzedVault))),
            topic2: uint256(uint160(safeHarbor)),
            topic3: 0,
            data: abi.encode(allowlistedImpl, uint16(2500), uint64(block.timestamp)),
            blockNumber: 11,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256(abi.encodePacked("fuzz-enroll", amount))),
            logIndex: 0
        });
        mockSys.deliver(payable(address(reactive)), enrollRec);

        fuzzedVault.upgradeTo(maliciousImpl);
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(fuzzedVault),
            topic0: reactive.TOPIC_UPGRADED(),
            topic1: uint256(uint160(maliciousImpl)),
            topic2: 0,
            topic3: 0,
            data: "",
            blockNumber: 12,
            opCode: 0,
            blockHash: 0,
            txHash: uint256(keccak256(abi.encodePacked("fuzz-gas-iso", amount))),
            logIndex: 0
        });
        mockSys.deliver(payable(address(reactive)), rec);
        (, , , bytes memory rawPayload) = mockSys.lastCallback();
        bytes memory stamped = _stampReactiveSender(rawPayload, address(reactive));
        vm.warp(block.timestamp + 10);
        mockProxy.forward(address(shield), stamped);

        require(fuzzedVault.frozen(), "FUZZ_VAULT_NOT_FROZEN");
        require(safeHarbor.balance == safeBefore + amount, "FUZZ_EVACUATION_MISMATCH");
        require(address(shield).balance == shieldBefore, "INVARIANT_VIOLATION_GAS_RESERVE_TOUCHED");
    }

    function _mitigationPayload(bytes32 incidentId) internal view returns (bytes memory) {
        return abi.encodeCall(
            FlashSentinelShield.executeMitigation,
            (address(reactive), incidentId, address(vault), 1, 100, uint64(block.timestamp), bytes32(0))
        );
    }

    function _assertMitigationRejected(bytes32 incidentId) internal view {
        require(!shield.processedIncidents(incidentId), "UNAUTHORIZED_INCIDENT_PROCESSED");
        require(shield.getIncidentCount() == 0, "UNAUTHORIZED_INCIDENT_RECORDED");
        require(!vault.frozen() && address(vault).balance == 10 ether, "UNAUTHORIZED_VAULT_CHANGE");
    }

    function _deliverRecordedLog(uint256 txHash) internal {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        require(logs.length == 1, "EXPECTED_ONE_ORIGIN_LOG");
        Vm.Log memory entry = logs[0];
        IReactive.LogRecord memory rec;
        rec.chainId = BASE_SEPOLIA;
        rec.contractAddress = entry.emitter;
        rec.topic0 = uint256(entry.topics[0]);
        if (entry.topics.length > 1) rec.topic1 = uint256(entry.topics[1]);
        if (entry.topics.length > 2) rec.topic2 = uint256(entry.topics[2]);
        rec.data = entry.data;
        rec.blockNumber = block.number;
        rec.txHash = txHash;
        mockSys.deliver(payable(address(reactive)), rec);
    }

    function _expectVaultSubscription(address target, uint256 topic) internal {
        vm.expectCall(
            OMNI_SYSTEM,
            abi.encodeCall(mockSys.subscribe, (BASE_SEPOLIA, target, topic, IGNORE_TOPIC, IGNORE_TOPIC, IGNORE_TOPIC))
        );
    }

    function _forwardOnlyCallback() internal {
        require(mockSys.callbackCount() == 1, "EXPECTED_ONE_CALLBACK");
        (uint256 chainId, address recipient, uint64 gasLimit, bytes memory payload) = mockSys.lastCallback();
        require(chainId == BASE_SEPOLIA && recipient == address(shield), "WRONG_CALLBACK_ROUTE");
        require(gasLimit == reactive.CALLBACK_GAS_LIMIT(), "WRONG_CALLBACK_GAS_LIMIT");
        mockProxy.forward(recipient, _stampReactiveSender(payload, address(reactive)));
    }

    function _stampReactiveSender(bytes memory payload, address sender) internal pure returns (bytes memory out) {
        out = new bytes(payload.length);
        for (uint256 i = 0; i < payload.length; i++) {
            out[i] = payload[i];
        }
        bytes32 padded = bytes32(uint256(uint160(sender)));
        for (uint256 j = 0; j < 32; j++) {
            out[4 + j] = padded[j];
        }
    }
}

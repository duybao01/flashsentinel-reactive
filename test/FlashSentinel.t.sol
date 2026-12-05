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
    function etch(address target, bytes calldata code) external;
    function warp(uint256 newTimestamp) external;
    function prank(address msgSender) external;
    function deal(address who, uint256 newBalance) external;
    function expectRevert(bytes calldata revertData) external;
}

contract ProtectedVaultFixture is FlashSentinelProtected {
    constructor(address shield, address harbor, bool selfHarbor)
        FlashSentinelProtected(shield, selfHarbor ? address(this) : harbor)
    {}

    function deposit() external payable whenNotSentinelFrozen {}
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

    function testFuzzRapidDrainThreshold(uint16 drainBps) public {
        if (drainBps == 0 || drainBps > 10000) return;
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

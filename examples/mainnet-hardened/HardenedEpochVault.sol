// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title HardenedEpochVault
/// @notice ETH vault with epoch-scoped deposits and FlashSentinel's emergency circuit breaker.
/// @dev Emits canonical EIP-1967 `Upgraded(address)` and `AdminChanged(address,address)`
///      events plus `LargeDrainDetected`, and exposes an authenticated `emergencyFreezeAndEvacuate`
///      circuit-breaker callable exclusively by the deployed `FlashSentinelShield` callback contract.
contract HardenedEpochVault {
    error VaultAlreadyFrozen();
    error VaultNotFrozen();

    // Canonical EIP-1967 storage slots (for direct inspection by ChainLens & external scanners)
    // bytes32(uint256(keccak256('eip1967.proxy.implementation')) - 1)
    bytes32 public constant IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    // bytes32(uint256(keccak256('eip1967.proxy.admin')) - 1)
    bytes32 public constant ADMIN_SLOT =
        0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;

    // Canonical EIP-1967 events
    event Upgraded(address indexed implementation);
    event AdminChanged(address previousAdmin, address newAdmin);

    // Real-time liquidity drain telemetry event (uses uint64 block.timestamp — never block counts)
    event LargeDrainDetected(
        address indexed actor,
        uint256 amountWei,
        uint256 drainBps,
        uint64 originTimestamp
    );

    event Deposited(address indexed user, uint256 amountWei, uint64 timestamp);
    event Withdrawn(address indexed user, uint256 amountWei, uint64 timestamp);
    event ShieldAuthorized(address indexed shield);
    event EmergencyFrozenAndEvacuated(
        bytes32 indexed incidentId,
        address indexed safeHarbor,
        uint256 evacuatedWei,
        uint64 timestamp
    );
    event VaultUnfrozen(address indexed operator, uint64 timestamp);

    address public owner;
    address public sentinelShield;
    bool public frozen;
    uint256 public totalDepositsWei;
    uint64 public lastThreatEventTimestamp;
    uint256 public incidentCount;

    uint256 public vaultEpoch;
    mapping(uint256 => mapping(address => uint256)) public balances;

    uint256 private _locked = 1;

    modifier nonReentrant() {
        require(_locked == 1, "REENTRANCY");
        _locked = 2;
        _;
        _locked = 1;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    modifier onlyShield() {
        require(msg.sender == sentinelShield, "ONLY_SHIELD");
        _;
    }

    modifier whenNotFrozen() {
        if (frozen) revert VaultAlreadyFrozen();
        _;
    }

    constructor(address initialImplementation, address initialAdmin) payable {
        require(initialImplementation != address(0), "ZERO_IMPL");
        require(initialAdmin != address(0), "ZERO_ADMIN");
        owner = msg.sender;
        _setAddressSlot(IMPLEMENTATION_SLOT, initialImplementation);
        _setAddressSlot(ADMIN_SLOT, initialAdmin);
        if (msg.value > 0) {
            balances[vaultEpoch][msg.sender] = msg.value;
            totalDepositsWei = msg.value;
            emit Deposited(msg.sender, msg.value, uint64(block.timestamp));
        }
    }

    receive() external payable whenNotFrozen {
        balances[vaultEpoch][msg.sender] += msg.value;
        totalDepositsWei += msg.value;
        emit Deposited(msg.sender, msg.value, uint64(block.timestamp));
    }

    function implementation() public view returns (address impl) {
        bytes32 slot = IMPLEMENTATION_SLOT;
        assembly {
            impl := sload(slot)
        }
    }

    function proxyAdmin() public view returns (address adm) {
        bytes32 slot = ADMIN_SLOT;
        assembly {
            adm := sload(slot)
        }
    }

    /// @notice Authorizes the Base Sepolia FlashSentinelShield callback contract.
    function setSentinelShield(address _shield) external onlyOwner {
        require(_shield != address(0), "ZERO_SHIELD");
        sentinelShield = _shield;
        emit ShieldAuthorized(_shield);
    }

    /// @notice Deposit ETH into the protected vault.
    function deposit() external payable whenNotFrozen {
        require(msg.value > 0, "ZERO_VALUE");
        balances[vaultEpoch][msg.sender] += msg.value;
        totalDepositsWei += msg.value;
        emit Deposited(msg.sender, msg.value, uint64(block.timestamp));
    }

    /// @notice Normal withdrawal while vault is active (blocked immediately once frozen by Reactive callback).
    function withdraw(uint256 amountWei) external whenNotFrozen nonReentrant {
        require(balances[vaultEpoch][msg.sender] >= amountWei, "INSUFFICIENT_BALANCE");
        balances[vaultEpoch][msg.sender] -= amountWei;
        totalDepositsWei -= amountWei;
        (bool ok, ) = payable(msg.sender).call{value: amountWei}("");
        require(ok, "ETH_TRANSFER_FAILED");
        emit Withdrawn(msg.sender, amountWei, uint64(block.timestamp));
    }

    /// @notice Upgrades the EIP-1967 implementation slot and emits canonical `Upgraded(address)`.
    /// @dev Allowlisted upgrades are ignored by FlashSentinelReactive; unverified upgrades trigger instant evacuation.
    function upgradeTo(address newImplementation) external onlyOwner {
        require(newImplementation != address(0), "ZERO_IMPL");
        _setAddressSlot(IMPLEMENTATION_SLOT, newImplementation);
        lastThreatEventTimestamp = uint64(block.timestamp);
        emit Upgraded(newImplementation);
    }

    /// @notice Changes the EIP-1967 ProxyAdmin slot and emits canonical `AdminChanged(address,address)`.
    function changeAdmin(address newAdmin) external onlyOwner {
        require(newAdmin != address(0), "ZERO_ADMIN");
        address prev = proxyAdmin();
        _setAddressSlot(ADMIN_SLOT, newAdmin);
        lastThreatEventTimestamp = uint64(block.timestamp);
        emit AdminChanged(prev, newAdmin);
    }

    /// @notice Simulates an abnormal single-block rapid liquidity drain exceeding safety thresholds.
    /// @dev Keeps remaining funds in the vault so FlashSentinelShield can autonomously evacuate them to SafeHarbor.
    function triggerRapidDrain(uint256 simulatedDrainBps) external onlyOwner whenNotFrozen {
        require(simulatedDrainBps > 0 && simulatedDrainBps <= 10000, "INVALID_BPS");
        uint256 bal = address(this).balance;
        uint256 amountWei = (bal * simulatedDrainBps) / 10000;
        lastThreatEventTimestamp = uint64(block.timestamp);
        emit LargeDrainDetected(msg.sender, amountWei, simulatedDrainBps, uint64(block.timestamp));
    }

    /// @notice Atomic circuit-breaker + autonomous liquidity evacuation called ONLY by FlashSentinelShield.
    function emergencyFreezeAndEvacuate(
        address payable safeHarbor,
        bytes32 incidentId
    ) external onlyShield whenNotFrozen nonReentrant returns (uint256 evacuatedWei) {
        require(safeHarbor != address(0), "ZERO_SAFE_HARBOR");
        frozen = true;
        incidentCount += 1;
        totalDepositsWei = 0;
        evacuatedWei = address(this).balance;
        if (evacuatedWei > 0) {
            (bool ok, ) = safeHarbor.call{value: evacuatedWei}("");
            require(ok, "EVACUATION_TRANSFER_FAILED");
        }
        emit EmergencyFrozenAndEvacuated(incidentId, safeHarbor, evacuatedWei, uint64(block.timestamp));
    }

    /// @notice Opens a fresh accounting epoch after governance reviews a completed evacuation.
    function resetAfterGovernanceReview() external onlyOwner nonReentrant {
        if (!frozen) revert VaultNotFrozen();
        vaultEpoch += 1;
        frozen = false;
        emit VaultUnfrozen(msg.sender, uint64(block.timestamp));
    }

    function _setAddressSlot(bytes32 slot, address value) internal {
        assembly {
            sstore(slot, value)
        }
    }
}

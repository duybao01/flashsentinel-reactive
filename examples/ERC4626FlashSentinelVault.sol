// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {FlashSentinelProtected} from "../contracts/interfaces/IFlashSentinelGuard.sol";

interface ITreasuryToken {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
}

/// @notice Owner-managed treasury for ETH and one ERC-20. Set owner to the Safe or account
/// that will enroll the treasury in the Shield's Registry and authorize withdrawals.
/// @dev Deposits fund a common treasury and do not mint shares. Mitigation permanently freezes
/// the treasury and sweeps both balances. Choose an ERC-20 and SafeHarbor that accept transfers.
contract FlashSentinelTreasuryVault is FlashSentinelProtected {
    address public immutable owner;
    ITreasuryToken public immutable token;
    bool private entered;

    event Deposited(address indexed sender, address indexed asset, uint256 amount);
    event Withdrawn(address indexed recipient, address indexed asset, uint256 amount);
    event TokenEvacuated(bytes32 indexed incidentId, address indexed safeHarbor, uint256 amount);
    // Match the deployed Reactive event signature. Amounts use the withdrawn asset's smallest unit.
    event LargeDrainDetected(address indexed actor, uint256 amount, uint256 drainBps, uint64 originTimestamp);

    constructor(address shield_, address safeHarbor_, address token_, address owner_)
        FlashSentinelProtected(shield_, safeHarbor_)
    {
        require(token_.code.length != 0 && owner_ != address(0), "INVALID_TREASURY_CONFIG");
        token = ITreasuryToken(token_);
        owner = owner_;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "ONLY_OWNER");
        _;
    }

    modifier nonReentrant() {
        require(!entered, "REENTRANCY");
        entered = true;
        _;
        entered = false;
    }

    receive() external payable whenNotSentinelFrozen {
        emit Deposited(msg.sender, address(0), msg.value);
    }

    function deposit() external payable whenNotSentinelFrozen {
        emit Deposited(msg.sender, address(0), msg.value);
    }

    function depositToken(uint256 amount) external whenNotSentinelFrozen nonReentrant {
        uint256 beforeBalance = token.balanceOf(address(this));
        _tokenCall(abi.encodeCall(ITreasuryToken.transferFrom, (msg.sender, address(this), amount)));
        uint256 received = token.balanceOf(address(this)) - beforeBalance;
        require(received != 0, "EMPTY_TOKEN_DEPOSIT");
        emit Deposited(msg.sender, address(token), received);
    }

    function withdrawETH(uint256 amount, address payable recipient)
        external whenNotSentinelFrozen onlyOwner nonReentrant
    {
        uint256 beforeBalance = address(this).balance;
        _validateWithdrawal(amount, recipient, beforeBalance);
        (bool sent,) = recipient.call{value: amount}("");
        require(sent, "ETH_WITHDRAW_FAILED");
        _recordWithdrawal(recipient, address(0), beforeBalance, address(this).balance);
    }

    function withdrawToken(uint256 amount, address recipient)
        external whenNotSentinelFrozen onlyOwner nonReentrant
    {
        uint256 beforeBalance = token.balanceOf(address(this));
        _validateWithdrawal(amount, recipient, beforeBalance);
        _tokenCall(abi.encodeCall(ITreasuryToken.transfer, (recipient, amount)));
        _recordWithdrawal(recipient, address(token), beforeBalance, token.balanceOf(address(this)));
    }

    function _validateWithdrawal(uint256 amount, address recipient, uint256 balance) private view {
        require(recipient != address(0) && recipient != address(this), "INVALID_RECIPIENT");
        require(amount != 0 && amount <= balance, "INVALID_WITHDRAWAL");
    }

    function _recordWithdrawal(address recipient, address asset, uint256 beforeBalance, uint256 afterBalance) private {
        require(afterBalance < beforeBalance, "EMPTY_WITHDRAWAL");
        uint256 spent = beforeBalance - afterBalance;
        emit Withdrawn(recipient, asset, spent);
        uint256 bps = _drainBps(spent, beforeBalance);
        // The Registry never accepts a threshold below 500 bps.
        if (bps >= 500) {
            lastThreatEventTimestamp = uint64(block.timestamp);
            emit LargeDrainDetected(msg.sender, spent, bps, lastThreatEventTimestamp);
        }
    }

    function _drainBps(uint256 spent, uint256 balance) private pure returns (uint256) {
        if (spent <= type(uint256).max / 10_000) return spent * 10_000 / balance;
        // Compare against ceil(balance * bps / 10_000) without overflowing.
        uint256 low;
        uint256 high = 10_000;
        while (low < high) {
            uint256 bps = (low + high + 1) / 2;
            uint256 minimum = (balance / 10_000) * bps + ((balance % 10_000) * bps + 9_999) / 10_000;
            if (spent >= minimum) low = bps;
            else high = bps - 1;
        }
        return low;
    }

    function _afterEmergencyFreeze(address payable harbor, bytes32 incidentId) internal override {
        uint256 balance = token.balanceOf(address(this));
        if (balance == 0) return;
        _tokenCall(abi.encodeCall(ITreasuryToken.transfer, (harbor, balance)));
        require(token.balanceOf(address(this)) == 0, "TOKEN_EVACUATION_INCOMPLETE");
        emit TokenEvacuated(incidentId, harbor, balance);
    }

    function _tokenCall(bytes memory data) private {
        (bool success, bytes memory result) = address(token).call(data);
        require(success && (result.length == 0 || (result.length == 32 && abi.decode(result, (bool)))), "TOKEN_TRANSFER_FAILED");
    }
}

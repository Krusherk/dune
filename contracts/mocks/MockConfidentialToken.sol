// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984Minimal} from "../interfaces/IERC7984Minimal.sol";

/// @title MockConfidentialToken
/// @notice LOCAL TEST ONLY. A minimal ERC-7984-shaped confidential token so the
///         CoverPool test suite can run on the Hardhat mock coprocessor.
///         On BSC testnet CoverPool is pointed at the official cUSDCMock instead.
///         This is NOT a production token: mint is permissionless and there is
///         no wrap/unwrap, no total-supply accounting, no ERC-165.
interface IERC7984ReceiverMock {
    function onConfidentialTransferReceived(address operator, address from, euint64 amount, bytes calldata data)
        external
        returns (ebool);
}

contract MockConfidentialToken is IERC7984Minimal, ZamaBscConfig {
    string public constant name = "Mock Confidential USD";
    string public constant symbol = "cMOCK";
    uint8 public constant decimals = 6;

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    event ConfidentialTransfer(address indexed from, address indexed to);
    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event Minted(address indexed to);

    error NotOperator();
    error AmountNotAllowed();

    /// @notice Permissionless faucet for tests / local demo seeding only.
    function mint(address to, uint64 amount) external {
        euint64 bal = _balanceOf(to);
        bal = FHE.add(bal, amount);
        _store(to, bal);
        emit Minted(to);
    }

    function confidentialBalanceOf(address account) external view override returns (euint64) {
        return _balances[account];
    }

    function setOperator(address operator, uint48 until) external override {
        _operators[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    function isOperator(address holder, address operator) public view override returns (bool) {
        return _operators[holder][operator] > block.timestamp;
    }

    function confidentialTransfer(address to, euint64 amount) external override returns (euint64) {
        return _transfer(msg.sender, to, amount);
    }

    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external override returns (euint64) {
        return _transfer(msg.sender, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external override returns (euint64) {
        if (msg.sender != from && !isOperator(from, msg.sender)) revert NotOperator();
        return _transfer(from, to, amount);
    }

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external override returns (euint64) {
        if (msg.sender != from && !isOperator(from, msg.sender)) revert NotOperator();
        return _transfer(from, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    function confidentialTransferAndCall(address to, euint64 amount, bytes calldata data)
        external
        override
        returns (euint64 moved)
    {
        moved = _transfer(msg.sender, to, amount);
        FHE.allowTransient(moved, to);
        ebool success = IERC7984ReceiverMock(to).onConfidentialTransferReceived(msg.sender, msg.sender, moved, data);
        _refundIfRejected(to, moved, success);
    }

    function confidentialTransferAndCall(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof,
        bytes calldata data
    ) external override returns (euint64 moved) {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        FHE.allowTransient(amount, msg.sender);
        moved = _transfer(msg.sender, to, amount);
        FHE.allowTransient(moved, to);
        ebool success = IERC7984ReceiverMock(to).onConfidentialTransferReceived(msg.sender, msg.sender, moved, data);
        _refundIfRejected(to, moved, success);
    }

    /// @dev Mirror real ERC7984: the token consumes the callback's ebool in
    ///      FHE.select(success, 0, sent) for the refund leg, so the receiver
    ///      MUST grant the token ACL on the returned handle or this reverts
    ///      (live BSC cUSDC reverted the v2 buy exactly here, 23 Dec 2026).
    function _refundIfRejected(address to, euint64 moved, ebool success) internal {
        euint64 refund = FHE.select(success, FHE.asEuint64(0), moved);
        FHE.allowThis(refund);
        _store(to, FHE.sub(_balanceOf(to), refund));
        _store(msg.sender, FHE.add(_balanceOf(msg.sender), refund));
    }

    function _balanceOf(address account) internal returns (euint64 bal) {
        bal = _balances[account];
        if (!FHE.isInitialized(bal)) {
            bal = FHE.asEuint64(0);
        }
    }

    function _store(address account, euint64 bal) internal {
        FHE.allowThis(bal);
        FHE.allow(bal, account);
        _balances[account] = bal;
    }

    /// @dev ERC-7984 semantics: move min(amount, balance), never revert on
    ///      insufficient balance (a revert would leak that the balance is low).
    function _transfer(address from, address to, euint64 amount) internal returns (euint64 moved) {
        if (!FHE.isSenderAllowed(amount)) revert AmountNotAllowed();
        euint64 fromBal = _balanceOf(from);
        moved = FHE.min(amount, fromBal);
        _store(from, FHE.sub(fromBal, moved));
        _store(to, FHE.add(_balanceOf(to), moved));
        FHE.allowThis(moved);
        FHE.allow(moved, msg.sender);
        FHE.allow(moved, from);
        FHE.allow(moved, to);
        emit ConfidentialTransfer(from, to);
    }
}

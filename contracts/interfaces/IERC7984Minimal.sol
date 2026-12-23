// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice The subset of ERC-7984 (confidential fungible token) that CoverPool uses.
/// @dev Matches the OpenZeppelin / Zama ERC-7984 surface deployed as cUSDCMock on
///      BSC testnet. Amounts are euint64 handles; transfers move
///      min(amount, balance) branchlessly and return the amount actually moved,
///      so callers MUST check the returned handle instead of assuming success.
interface IERC7984Minimal {
    function confidentialBalanceOf(address account) external view returns (euint64);

    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred);

    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 transferred);

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 transferred);

    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64 transferred);

    /// @notice Push-payment: transfer + receiver callback in ONE user tx.
    ///         Receiver must implement onConfidentialTransferReceived.
    function confidentialTransferAndCall(address to, euint64 amount, bytes calldata data)
        external
        returns (euint64 transferred);

    function confidentialTransferAndCall(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof,
        bytes calldata data
    ) external returns (euint64 transferred);

    /// @notice Grant `operator` the right to move the caller's confidential balance until `until`.
    function setOperator(address operator, uint48 until) external;

    function isOperator(address holder, address operator) external view returns (bool);
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Pluggable proof checker used by CreditProofVerifier.
/// @dev pubSignals order is the shared contract: [meIdKey, acc, count, now, threshold, context].
///      proof layout: [a0, a1, b00, b01, b10, b11, c0, c1] exactly as snarkjs
///      `exportSolidityCallData` emits it (b already in the verifier's expected order).
interface IProofBackend {
    function verify(uint256[8] calldata proof, uint256[6] calldata pubSignals) external view returns (bool);
}

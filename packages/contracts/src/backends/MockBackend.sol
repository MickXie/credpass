// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IProofBackend} from "../interfaces/IProofBackend.sol";

/// @notice TEST ONLY. Accepts a proof iff proof[0] == keccak(pubSignals) % 2^256 (a "fake proof"
///         that still binds every public input), so contract tests can exercise stale-state,
///         replay and time-skew checks without the circuit.
contract MockBackend is IProofBackend {
    function fakeProofFor(uint256[6] memory pubSignals) public pure returns (uint256[8] memory proof) {
        proof[0] = uint256(keccak256(abi.encode(pubSignals)));
    }

    function verify(uint256[8] calldata proof, uint256[6] calldata pubSignals) external pure returns (bool) {
        return proof[0] == uint256(keccak256(abi.encode(pubSignals)));
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IProofBackend} from "../interfaces/IProofBackend.sol";

/// @notice Signature of the snarkjs-generated verifier (src/generated/Groth16Verifier.sol).
interface IGroth16Verifier {
    function verifyProof(
        uint256[2] calldata pA,
        uint256[2][2] calldata pB,
        uint256[2] calldata pC,
        uint256[6] calldata pubSignals
    ) external view returns (bool);
}

/// @notice On-chain Groth16 verification over BN254 (precompiles 0x06/0x07/0x08).
contract Groth16Backend is IProofBackend {
    IGroth16Verifier public immutable verifier;

    constructor(IGroth16Verifier verifier_) {
        verifier = verifier_;
    }

    function verify(uint256[8] calldata proof, uint256[6] calldata pubSignals) external view returns (bool) {
        uint256[2] memory a = [proof[0], proof[1]];
        uint256[2][2] memory b = [[proof[2], proof[3]], [proof[4], proof[5]]];
        uint256[2] memory c = [proof[6], proof[7]];
        return verifier.verifyProof(a, b, c, pubSignals);
    }
}

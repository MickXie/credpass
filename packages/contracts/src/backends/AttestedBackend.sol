// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IProofBackend} from "../interfaces/IProofBackend.sol";

/// @notice Fallback backend (PLAN 7.4): an off-chain ProofAttestor verifies the Groth16 proof with
///         snarkjs and signs CreditOK(...). Only needed if the chain lacks BN254 precompiles.
///         Phase 0 found ME EVM supports 0x06/0x07/0x08, so this is NOT the default (DECISIONS D-002).
/// @dev proof layout for this backend: proof[0] = r, proof[1] = s, proof[2] = v; rest ignored.
contract AttestedBackend is IProofBackend, EIP712 {
    bytes32 public constant CREDIT_OK_TYPEHASH = keccak256(
        "CreditOK(uint256 meIdKey,uint256 acc,uint256 count,uint256 now,uint256 threshold,uint256 context)"
    );

    address public immutable attestor;

    constructor(address attestor_) EIP712("CredPass AttestedBackend", "1") {
        attestor = attestor_;
    }

    function digestOf(uint256[6] memory p) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(CREDIT_OK_TYPEHASH, p[0], p[1], p[2], p[3], p[4], p[5])));
    }

    function verify(uint256[8] calldata proof, uint256[6] calldata pubSignals) external view returns (bool) {
        if (proof[2] > type(uint8).max) return false;
        (address signer, ECDSA.RecoverError err,) =
            ECDSA.tryRecover(digestOf(pubSignals), uint8(proof[2]), bytes32(proof[0]), bytes32(proof[1]));
        return err == ECDSA.RecoverError.NoError && signer == attestor;
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AttestationRegistry} from "./AttestationRegistry.sol";
import {IProofBackend} from "./interfaces/IProofBackend.sol";
import {CredPassConstants} from "./lib/CredPassConstants.sol";

/// @title CreditProofVerifier
/// @notice Checks that a proof (a) refers to the *current* on-chain accumulator and count of
///         the ME ID, (b) was made for a recent `now`, and (c) is valid for the circuit.
contract CreditProofVerifier is Ownable {
    AttestationRegistry public immutable attestations;
    IProofBackend public backend;

    event BackendChanged(address indexed previous, address indexed current);

    constructor(AttestationRegistry attestations_, IProofBackend backend_, address owner_) Ownable(owner_) {
        attestations = attestations_;
        backend = backend_;
        emit BackendChanged(address(0), address(backend_));
    }

    /// @notice Switch between Groth16Backend and AttestedBackend (PLAN 7.4). Demo admin only.
    function setBackend(IProofBackend backend_) external onlyOwner {
        emit BackendChanged(address(backend), address(backend_));
        backend = backend_;
    }

    function verifyCredit(
        uint256 meIdKey,
        uint256 threshold,
        uint256 context,
        uint64 nowTs,
        uint256[8] calldata proof
    ) external view returns (bool) {
        if (meIdKey >= CredPassConstants.SNARK_SCALAR_FIELD) return false;
        if (context >= CredPassConstants.SNARK_SCALAR_FIELD) return false;
        if (threshold > CredPassConstants.MAX_THRESHOLD) return false;

        uint256 ts = block.timestamp;
        uint256 skew = ts > nowTs ? ts - nowTs : uint256(nowTs) - ts;
        if (skew > CredPassConstants.MAX_TIME_SKEW) return false;

        (uint256 acc, uint256 count) = attestations.stateOf(meIdKey);
        uint256[6] memory pub = [meIdKey, acc, count, uint256(nowTs), threshold, context];
        return backend.verify(proof, pub);
    }
}

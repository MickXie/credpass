// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";
import {PoseidonT4} from "poseidon-solidity/PoseidonT4.sol";
import {IdentityRegistry} from "./IdentityRegistry.sol";
import {IssuerRegistry} from "./IssuerRegistry.sol";
import {CredPassConstants} from "./lib/CredPassConstants.sol";

/// @title AttestationRegistry
/// @notice Stores, per ME ID, a Poseidon hash-chain accumulator over all attestations:
///           leaf = Poseidon3(contentCommitment, weight, t)
///           acc' = Poseidon2(acc, leaf)
///         The ZK circuit recomputes this chain, so a holder cannot omit any record
///         (in particular negative ones) when proving a score threshold.
/// @dev Content (kind, outcome) stays hidden behind contentCommitment = Poseidon3(kind, outcome, salt).
contract AttestationRegistry {
    IdentityRegistry public immutable identity;
    IssuerRegistry public immutable issuers;

    mapping(uint256 => uint256) public accOf;
    mapping(uint256 => uint256) public countOf;

    event Attested(
        uint256 indexed subjectMeIdKey,
        address indexed issuer,
        uint256 index,
        uint256 contentCommitment,
        uint256 weight,
        uint64 timestamp,
        uint256 newAcc
    );

    error NotIssuer();
    error SubjectNotBound();
    error SelfAttestation();
    error TooManyAttestations();
    error FieldOverflow();

    constructor(IdentityRegistry identity_, IssuerRegistry issuers_) {
        identity = identity_;
        issuers = issuers_;
    }

    function attest(uint256 subjectMeIdKey, uint256 contentCommitment) external returns (uint256 index) {
        uint256 weight = issuers.weightOf(msg.sender);
        if (weight == 0) revert NotIssuer();
        if (!identity.isBound(subjectMeIdKey)) revert SubjectNotBound();
        if (subjectMeIdKey == issuers.meIdKeyOfIssuer(msg.sender)) revert SelfAttestation();
        if (contentCommitment >= CredPassConstants.SNARK_SCALAR_FIELD) revert FieldOverflow();
        index = countOf[subjectMeIdKey];
        if (index >= CredPassConstants.MAX_ATTESTATIONS) revert TooManyAttestations();

        uint64 t = uint64(block.timestamp);
        uint256 leaf = PoseidonT4.hash([contentCommitment, weight, uint256(t)]);
        uint256 newAcc = PoseidonT3.hash([accOf[subjectMeIdKey], leaf]);

        accOf[subjectMeIdKey] = newAcc;
        countOf[subjectMeIdKey] = index + 1;

        emit Attested(subjectMeIdKey, msg.sender, index, contentCommitment, weight, t, newAcc);
    }

    function stateOf(uint256 meIdKey) external view returns (uint256 acc, uint256 count) {
        return (accOf[meIdKey], countOf[meIdKey]);
    }
}

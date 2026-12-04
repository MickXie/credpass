// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Shared constants. Must match packages/score-spec/SPEC.md.
library CredPassConstants {
    uint256 internal constant SNARK_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    uint256 internal constant MAX_ATTESTATIONS = 32;

    /// @dev Allowed clock skew between the proof's `now` and block.timestamp.
    uint256 internal constant MAX_TIME_SKEW = 600;

    /// @dev Thresholds above this are rejected (keeps circuit 64-bit comparisons safe).
    uint256 internal constant MAX_THRESHOLD = type(uint32).max;

    // Record kinds written by the lending pool (see SPEC.md section 5).
    uint256 internal constant KIND_LOAN_REPAID = 4;
    uint256 internal constant KIND_LOAN_DEFAULT = 5;

    function weightOfTier(uint8 tier) internal pure returns (uint256) {
        if (tier == 1) return 1;
        if (tier == 2) return 2;
        if (tier == 3) return 4;
        return 0;
    }
}

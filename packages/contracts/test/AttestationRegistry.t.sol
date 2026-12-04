// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {BaseTest} from "./Base.t.sol";
import {AttestationRegistry} from "../src/AttestationRegistry.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";
import {PoseidonT4} from "poseidon-solidity/PoseidonT4.sol";
import {CredPassConstants} from "../src/lib/CredPassConstants.sol";

contract AttestationRegistryTest is BaseTest {
    address internal platform = makeAddr("platform");
    uint256 internal constant PLATFORM_KEY = 555;

    function setUp() public override {
        super.setUp();
        _bind(platform, PLATFORM_KEY);
        _makeIssuer(platform, "Platform", 3);
    }

    function test_attest_updatesAccumulator() public {
        uint256 cc = 12345;
        vm.prank(landlord);
        uint256 idx = attestations.attest(ALICE_KEY, cc);
        assertEq(idx, 0);
        uint256 leaf = PoseidonT4.hash([cc, uint256(2), block.timestamp]);
        assertEq(attestations.accOf(ALICE_KEY), PoseidonT3.hash([uint256(0), leaf]));
        assertEq(attestations.countOf(ALICE_KEY), 1);
    }

    function test_attest_emitsEvent() public {
        uint256 leaf = PoseidonT4.hash([uint256(7), uint256(1), block.timestamp]);
        uint256 acc = PoseidonT3.hash([uint256(0), leaf]);
        vm.expectEmit(true, true, false, true);
        emit AttestationRegistry.Attested(ALICE_KEY, club, 0, 7, 1, uint64(block.timestamp), acc);
        vm.prank(club);
        attestations.attest(ALICE_KEY, 7);
    }

    function test_recordsFollowMeIdNotWallet() public {
        vm.prank(landlord);
        attestations.attest(ALICE_KEY, 1);
        _bind(aliceNewWallet, ALICE_KEY);
        // new wallet resolves to the same history
        uint256 key = identity.meIdKeyOf(aliceNewWallet);
        assertEq(attestations.countOf(key), 1);
    }

    function test_revert_notIssuer() public {
        vm.prank(alice);
        vm.expectRevert(AttestationRegistry.NotIssuer.selector);
        attestations.attest(BOB_KEY, 1);
    }

    function test_revert_suspendedIssuer() public {
        vm.prank(admin);
        issuers.suspend(landlord);
        vm.prank(landlord);
        vm.expectRevert(AttestationRegistry.NotIssuer.selector);
        attestations.attest(ALICE_KEY, 1);
    }

    function test_revert_unboundSubject() public {
        vm.prank(landlord);
        vm.expectRevert(AttestationRegistry.SubjectNotBound.selector);
        attestations.attest(98765, 1);
    }

    function test_revert_selfAttestation() public {
        vm.prank(landlord);
        vm.expectRevert(AttestationRegistry.SelfAttestation.selector);
        attestations.attest(LANDLORD_KEY, 1);
    }

    function test_revert_fieldOverflow() public {
        vm.prank(landlord);
        vm.expectRevert(AttestationRegistry.FieldOverflow.selector);
        attestations.attest(ALICE_KEY, CredPassConstants.SNARK_SCALAR_FIELD);
    }

    function test_revert_33rdAttestation() public {
        vm.startPrank(landlord);
        for (uint256 i = 0; i < 32; i++) {
            attestations.attest(ALICE_KEY, i);
        }
        vm.expectRevert(AttestationRegistry.TooManyAttestations.selector);
        attestations.attest(ALICE_KEY, 99);
        vm.stopPrank();
        assertEq(attestations.countOf(ALICE_KEY), 32);
    }

    // ---------------------------------------------------------------- JS consistency (PLAN 5.5)

    function test_poseidon_matchesCircomlibjs() public view {
        string memory json = vm.readFile("test/fixtures/poseidon_vectors.json");
        for (uint256 i = 0; i < 25; i++) {
            string memory p = string.concat(".t3[", vm.toString(i), "]");
            uint256 a = vm.parseJsonUint(json, string.concat(p, ".a"));
            uint256 b = vm.parseJsonUint(json, string.concat(p, ".b"));
            assertEq(PoseidonT3.hash([a, b]), vm.parseJsonUint(json, string.concat(p, ".out")), "T3");
        }
        for (uint256 i = 0; i < 16; i++) {
            string memory p = string.concat(".t4[", vm.toString(i), "]");
            uint256 a = vm.parseJsonUint(json, string.concat(p, ".a"));
            uint256 b = vm.parseJsonUint(json, string.concat(p, ".b"));
            uint256 c = vm.parseJsonUint(json, string.concat(p, ".c"));
            assertEq(PoseidonT4.hash([a, b, c]), vm.parseJsonUint(json, string.concat(p, ".out")), "T4");
        }
    }

    function test_accumulator_matchesJsReference() public {
        string memory json = vm.readFile("test/fixtures/poseidon_vectors.json");
        for (uint256 i = 0; i < 32; i++) {
            string memory p = string.concat(".seq[", vm.toString(i), "]");
            uint256 cc = vm.parseJsonUint(json, string.concat(p, ".cc"));
            uint256 w = vm.parseJsonUint(json, string.concat(p, ".weight"));
            uint256 t = vm.parseJsonUint(json, string.concat(p, ".t"));
            vm.warp(t);
            address issuer = w == 1 ? club : (w == 2 ? landlord : platform);
            vm.prank(issuer);
            attestations.attest(BOB_KEY, cc);
            assertEq(attestations.accOf(BOB_KEY), vm.parseJsonUint(json, string.concat(p, ".acc")), "acc mismatch");
        }
    }

    // ---------------------------------------------------------------- fuzz

    /// countOf only grows, acc always changes, regardless of commitment values.
    function testFuzz_countMonotonicAndAccChanges(uint256[8] memory ccs) public {
        uint256 prevAcc = attestations.accOf(ALICE_KEY);
        for (uint256 i = 0; i < ccs.length; i++) {
            uint256 cc = ccs[i] % CredPassConstants.SNARK_SCALAR_FIELD;
            vm.warp(block.timestamp + 1);
            vm.prank(landlord);
            attestations.attest(ALICE_KEY, cc);
            assertEq(attestations.countOf(ALICE_KEY), i + 1);
            uint256 acc = attestations.accOf(ALICE_KEY);
            assertTrue(acc != prevAcc);
            assertLt(acc, CredPassConstants.SNARK_SCALAR_FIELD);
            prevAcc = acc;
        }
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {BaseTest} from "./Base.t.sol";
import {CreditProofVerifier} from "../src/CreditProofVerifier.sol";
import {AttestedBackend} from "../src/backends/AttestedBackend.sol";
import {MockBackend} from "../src/backends/MockBackend.sol";
import {IProofBackend} from "../src/interfaces/IProofBackend.sol";
import {CredPassConstants} from "../src/lib/CredPassConstants.sol";

contract CreditProofVerifierTest is BaseTest {
    uint256 internal constant CTX = 42;

    function test_validProof() public view {
        uint64 nowTs = uint64(block.timestamp);
        assertTrue(verifier.verifyCredit(ALICE_KEY, 60, CTX, nowTs, _fakeProof(ALICE_KEY, 60, CTX, nowTs)));
    }

    function test_staleStateRejected() public {
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(ALICE_KEY, 60, CTX, nowTs);
        vm.prank(landlord);
        attestations.attest(ALICE_KEY, 1); // new record -> acc/count change
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, CTX, nowTs, proof));
    }

    function test_timeSkew() public view {
        uint64 ok1 = uint64(block.timestamp - 600);
        uint64 ok2 = uint64(block.timestamp + 600);
        uint64 bad1 = uint64(block.timestamp - 601);
        uint64 bad2 = uint64(block.timestamp + 601);
        assertTrue(verifier.verifyCredit(ALICE_KEY, 60, CTX, ok1, _fakeProof(ALICE_KEY, 60, CTX, ok1)));
        assertTrue(verifier.verifyCredit(ALICE_KEY, 60, CTX, ok2, _fakeProof(ALICE_KEY, 60, CTX, ok2)));
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, CTX, bad1, _fakeProof(ALICE_KEY, 60, CTX, bad1)));
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, CTX, bad2, _fakeProof(ALICE_KEY, 60, CTX, bad2)));
    }

    function test_publicInputsBound() public view {
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(ALICE_KEY, 60, CTX, nowTs);
        assertFalse(verifier.verifyCredit(BOB_KEY, 60, CTX, nowTs, proof), "other identity");
        assertFalse(verifier.verifyCredit(ALICE_KEY, 80, CTX, nowTs, proof), "other threshold");
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, CTX + 1, nowTs, proof), "other context");
    }

    function test_fieldRangeChecks() public view {
        uint64 nowTs = uint64(block.timestamp);
        uint256 f = CredPassConstants.SNARK_SCALAR_FIELD;
        uint256[8] memory proof;
        assertFalse(verifier.verifyCredit(f, 60, CTX, nowTs, proof));
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, f, nowTs, proof));
        assertFalse(verifier.verifyCredit(ALICE_KEY, uint256(type(uint32).max) + 1, CTX, nowTs, proof));
    }

    function test_setBackend_onlyOwner() public {
        MockBackend other = new MockBackend();
        vm.expectRevert();
        verifier.setBackend(IProofBackend(address(other)));
        vm.prank(admin);
        verifier.setBackend(IProofBackend(address(other)));
        assertEq(address(verifier.backend()), address(other));
    }

    function test_attestedBackend() public {
        uint256 attestorPk = 0xA77E57;
        AttestedBackend ab = new AttestedBackend(vm.addr(attestorPk));
        vm.prank(admin);
        verifier.setBackend(IProofBackend(address(ab)));

        uint64 nowTs = uint64(block.timestamp);
        (uint256 acc, uint256 count) = attestations.stateOf(ALICE_KEY);
        uint256[6] memory pub = [ALICE_KEY, acc, count, uint256(nowTs), 60, CTX];
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(attestorPk, ab.digestOf(pub));
        uint256[8] memory proof;
        proof[0] = uint256(r);
        proof[1] = uint256(s);
        proof[2] = v;
        assertTrue(verifier.verifyCredit(ALICE_KEY, 60, CTX, nowTs, proof));
        assertFalse(verifier.verifyCredit(ALICE_KEY, 80, CTX, nowTs, proof));

        (v, r, s) = vm.sign(0xBAD, ab.digestOf(pub));
        proof[0] = uint256(r);
        proof[1] = uint256(s);
        proof[2] = v;
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, CTX, nowTs, proof));
        proof[2] = 300;
        assertFalse(verifier.verifyCredit(ALICE_KEY, 60, CTX, nowTs, proof));
    }
}

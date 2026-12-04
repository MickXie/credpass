// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {BaseTest} from "./Base.t.sol";
import {IdentityRegistry} from "../src/IdentityRegistry.sol";
import {CredPassConstants} from "../src/lib/CredPassConstants.sol";

contract IdentityRegistryTest is BaseTest {
    function test_bind_setsKeyAndCount() public view {
        assertEq(identity.meIdKeyOf(alice), ALICE_KEY);
        assertEq(identity.addressCount(ALICE_KEY), 1);
        assertTrue(identity.isBound(ALICE_KEY));
        assertEq(identity.nonces(alice), 1);
    }

    function test_bind_secondWalletSameMeId() public {
        _bind(aliceNewWallet, ALICE_KEY);
        assertEq(identity.meIdKeyOf(aliceNewWallet), ALICE_KEY);
        assertEq(identity.addressCount(ALICE_KEY), 2);
    }

    function test_bind_emitsEvent() public {
        address carol = makeAddr("carol");
        uint256 deadline = block.timestamp + 1;
        bytes memory sig = _bindSig(carol, 999, deadline);
        vm.expectEmit(true, true, false, false);
        emit IdentityRegistry.Bound(carol, 999);
        vm.prank(carol);
        identity.bind(999, deadline, sig);
    }

    function test_revert_alreadyBound() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _bindSig(alice, BOB_KEY, deadline);
        vm.prank(alice);
        vm.expectRevert(IdentityRegistry.AlreadyBound.selector);
        identity.bind(BOB_KEY, deadline, sig);
    }

    function test_revert_zeroKey() public {
        address carol = makeAddr("carol");
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _bindSig(carol, 0, deadline);
        vm.prank(carol);
        vm.expectRevert(IdentityRegistry.InvalidMeIdKey.selector);
        identity.bind(0, deadline, sig);
    }

    function test_revert_keyOutsideField() public {
        address carol = makeAddr("carol");
        uint256 key = CredPassConstants.SNARK_SCALAR_FIELD;
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _bindSig(carol, key, deadline);
        vm.prank(carol);
        vm.expectRevert(IdentityRegistry.InvalidMeIdKey.selector);
        identity.bind(key, deadline, sig);
    }

    function test_revert_expired() public {
        address carol = makeAddr("carol");
        uint256 deadline = block.timestamp + 10;
        bytes memory sig = _bindSig(carol, 999, deadline);
        vm.warp(deadline + 1);
        vm.prank(carol);
        vm.expectRevert(IdentityRegistry.Expired.selector);
        identity.bind(999, deadline, sig);
    }

    function test_revert_signatureForOtherAccount() public {
        address carol = makeAddr("carol");
        address mallory = makeAddr("mallory");
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _bindSig(carol, 999, deadline);
        vm.prank(mallory); // replay carol's authorisation from another address
        vm.expectRevert(IdentityRegistry.BadSignature.selector);
        identity.bind(999, deadline, sig);
    }

    function test_revert_wrongSigner() public {
        address carol = makeAddr("carol");
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = identity.bindDigest(carol, 999, 0, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBEEF, digest);
        vm.prank(carol);
        vm.expectRevert(IdentityRegistry.BadSignature.selector);
        identity.bind(999, deadline, abi.encodePacked(r, s, v));
    }

    function test_revert_malformedSignature() public {
        address carol = makeAddr("carol");
        vm.prank(carol);
        vm.expectRevert(IdentityRegistry.BadSignature.selector);
        identity.bind(999, block.timestamp + 1, hex"1234");
    }

    function test_revert_tamperedKey() public {
        address carol = makeAddr("carol");
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _bindSig(carol, 999, deadline);
        vm.prank(carol);
        vm.expectRevert(IdentityRegistry.BadSignature.selector);
        identity.bind(1000, deadline, sig);
    }

    function test_domainIncludesChainAndContract() public {
        bytes32 d1 = identity.domainSeparator();
        vm.chainId(400);
        bytes32 d2 = identity.domainSeparator();
        assertTrue(d1 != d2, "chainId must be part of the domain");
        IdentityRegistry other = new IdentityRegistry(registrar, admin);
        assertTrue(other.domainSeparator() != d2, "contract address must be part of the domain");
    }

    function test_setRegistrar_onlyOwner() public {
        vm.expectRevert();
        identity.setRegistrar(alice);
        vm.prank(admin);
        vm.expectRevert(IdentityRegistry.ZeroAddress.selector);
        identity.setRegistrar(address(0));
        vm.prank(admin);
        identity.setRegistrar(alice);
        assertEq(identity.registrar(), alice);
    }

    function test_constructor_rejectsZeroRegistrar() public {
        vm.expectRevert(IdentityRegistry.ZeroAddress.selector);
        new IdentityRegistry(address(0), admin);
    }
}

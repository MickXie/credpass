// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {BaseTest} from "./Base.t.sol";
import {IssuerRegistry} from "../src/IssuerRegistry.sol";

contract RevertingReceiver {
    receive() external payable {
        revert("nope");
    }
}

contract IssuerRegistryTest is BaseTest {
    function test_weights() public view {
        assertEq(issuers.weightOf(landlord), 2);
        assertEq(issuers.weightOf(club), 1);
        assertEq(issuers.weightOf(address(pool)), 4);
        assertEq(issuers.weightOf(alice), 0);
    }

    function test_apply_recordsIssuer() public view {
        IssuerRegistry.Issuer memory i = issuers.getIssuer(landlord);
        assertEq(i.meIdKey, LANDLORD_KEY);
        assertEq(i.stake, MIN_STAKE);
        assertTrue(i.active);
        assertEq(i.name, "Landlord");
        assertEq(issuers.meIdKeyOfIssuer(landlord), LANDLORD_KEY);
    }

    function test_apply_pendingUntilApproved() public {
        vm.deal(alice, 2 ether);
        vm.prank(alice);
        issuers.applyAsIssuer{value: MIN_STAKE}("Alice Shop");
        assertEq(issuers.weightOf(alice), 0);
    }

    function test_revert_apply_notBound() public {
        address nobody = makeAddr("nobody");
        vm.deal(nobody, 2 ether);
        vm.prank(nobody);
        vm.expectRevert(IssuerRegistry.NotBound.selector);
        issuers.applyAsIssuer{value: MIN_STAKE}("x");
    }

    function test_revert_apply_lowStake() public {
        vm.deal(alice, 2 ether);
        vm.prank(alice);
        vm.expectRevert(IssuerRegistry.InsufficientStake.selector);
        issuers.applyAsIssuer{value: MIN_STAKE - 1}("x");
    }

    function test_revert_apply_twice() public {
        vm.prank(landlord);
        vm.expectRevert(IssuerRegistry.AlreadyApplied.selector);
        issuers.applyAsIssuer{value: MIN_STAKE}("again");
    }

    function test_revert_approve_nonAdmin() public {
        vm.prank(landlord);
        vm.expectRevert();
        issuers.approve(club, 3);
    }

    function test_revert_approve_unknown() public {
        vm.prank(admin);
        vm.expectRevert(IssuerRegistry.UnknownIssuer.selector);
        issuers.approve(alice, 1);
    }

    function test_revert_approve_badTier() public {
        vm.startPrank(admin);
        vm.expectRevert(IssuerRegistry.InvalidTier.selector);
        issuers.approve(club, 0);
        vm.expectRevert(IssuerRegistry.InvalidTier.selector);
        issuers.approve(club, 4);
        vm.stopPrank();
    }

    function test_suspend() public {
        vm.prank(admin);
        issuers.suspend(landlord);
        assertEq(issuers.weightOf(landlord), 0);
    }

    function test_revert_suspend_nonAdminOrUnknown() public {
        vm.prank(club);
        vm.expectRevert();
        issuers.suspend(landlord);
        vm.prank(admin);
        vm.expectRevert(IssuerRegistry.UnknownIssuer.selector);
        issuers.suspend(alice);
    }

    function test_slash_movesStake() public {
        address treasury = makeAddr("treasury");
        vm.prank(admin);
        issuers.slash(landlord, 0.4 ether, treasury);
        assertEq(treasury.balance, 0.4 ether);
        assertEq(issuers.getIssuer(landlord).stake, MIN_STAKE - 0.4 ether);
        assertEq(address(issuers).balance, 2 * MIN_STAKE - 0.4 ether);
    }

    function test_revert_slash_cases() public {
        vm.prank(club);
        vm.expectRevert();
        issuers.slash(landlord, 1, club);

        vm.startPrank(admin);
        vm.expectRevert(IssuerRegistry.AmountTooLarge.selector);
        issuers.slash(landlord, MIN_STAKE + 1, admin);
        vm.expectRevert(IssuerRegistry.UnknownIssuer.selector);
        issuers.slash(alice, 1, admin);
        vm.expectRevert(IssuerRegistry.ZeroAddress.selector);
        issuers.slash(landlord, 1, address(0));
        address bad = address(new RevertingReceiver());
        vm.expectRevert(IssuerRegistry.TransferFailed.selector);
        issuers.slash(landlord, 1, bad);
        vm.stopPrank();
    }

    function test_registerSystemIssuer_guards() public {
        vm.startPrank(admin);
        vm.expectRevert(IssuerRegistry.ZeroAddress.selector);
        issuers.registerSystemIssuer(address(0), 3, "x");
        vm.expectRevert(IssuerRegistry.AlreadyApplied.selector);
        issuers.registerSystemIssuer(address(pool), 3, "x");
        vm.expectRevert(IssuerRegistry.InvalidTier.selector);
        issuers.registerSystemIssuer(makeAddr("sys"), 9, "x");
        vm.stopPrank();
        vm.expectRevert();
        issuers.registerSystemIssuer(makeAddr("sys"), 1, "x");
    }
}

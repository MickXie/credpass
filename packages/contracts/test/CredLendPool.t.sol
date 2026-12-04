// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {BaseTest} from "./Base.t.sol";
import {CredLendPool} from "../src/CredLendPool.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";
import {PoseidonT4} from "poseidon-solidity/PoseidonT4.sol";

/// @dev Borrower contract that tries to re-enter the pool when it receives MEC.
contract ReentrantBorrower {
    CredLendPool public pool;
    uint256 public loanId;
    uint8 public mode; // 1 = reenter repay, 2 = reenter borrow
    bool public reentered;
    bool public reentrySucceeded;

    constructor(CredLendPool pool_) {
        pool = pool_;
    }

    function doBorrow(uint256 amount) external payable {
        loanId = pool.borrow{value: msg.value}(amount, 0, 0, 0, _empty());
    }

    function doRepay(uint8 mode_) external payable {
        mode = mode_;
        pool.repay{value: msg.value}(loanId);
    }

    function _empty() internal pure returns (uint256[8] memory p) {}

    receive() external payable {
        if (mode == 0 || reentered) return;
        reentered = true;
        if (mode == 1) {
            try pool.repay{value: 0}(loanId) {
                reentrySucceeded = true;
            } catch {}
        } else if (mode == 2) {
            try pool.borrow{value: 2 ether}(1 ether, 0, 0, 0, _empty()) {
                reentrySucceeded = true;
            } catch {}
        }
    }
}

contract RejectingBorrower {
    CredLendPool public pool;

    constructor(CredLendPool pool_) {
        pool = pool_;
    }

    function doBorrow(uint256 amount) external payable {
        pool.borrow{value: msg.value}(amount, 0, 0, 0, _empty());
    }

    function _empty() internal pure returns (uint256[8] memory p) {}

    receive() external payable {
        revert("no thanks");
    }
}

contract CredLendPoolTest is BaseTest {
    function setUp() public override {
        super.setUp();
        vm.deal(alice, 100 ether);
        vm.deal(aliceNewWallet, 100 ether);
        vm.deal(bob, 100 ether);
    }

    function _ctx(address who) internal returns (uint256) {
        vm.prank(who);
        return pool.requestContext();
    }

    function _borrowWithProof(address who, uint256 key, uint256 amount, uint256 threshold)
        internal
        returns (uint256 loanId)
    {
        uint256 ctx = _ctx(who);
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(key, threshold, ctx, nowTs);
        uint256 coll = pool.requiredCollateral(amount, threshold);
        vm.prank(who);
        loanId = pool.borrow{value: coll}(amount, threshold, ctx, nowTs, proof);
    }

    // ---------------------------------------------------------------- tiers

    function test_collateralTiers() public view {
        assertEq(pool.requiredCollateral(10 ether, 0), 15 ether);
        assertEq(pool.requiredCollateral(10 ether, 60), 10 ether);
        assertEq(pool.requiredCollateral(10 ether, 79), 10 ether);
        assertEq(pool.requiredCollateral(10 ether, 80), 5 ether);
        assertEq(pool.requiredCollateral(10 ether, 95), 5 ether);
    }

    function test_revert_unsupportedThreshold() public {
        vm.expectRevert(CredLendPool.UnsupportedThreshold.selector);
        pool.collateralRatioFor(59);
    }

    // ---------------------------------------------------------------- borrow

    function test_borrowWithoutProof() public {
        uint256 before = alice.balance;
        vm.prank(alice);
        uint256 id = pool.borrow{value: 15 ether}(10 ether, 0, 0, 0, _emptyProof());
        CredLendPool.Loan memory l = pool.getLoan(id);
        assertEq(l.borrower, alice);
        assertEq(l.meIdKey, ALICE_KEY);
        assertEq(l.collateralRatioPct, 150);
        assertEq(alice.balance, before - 15 ether + 10 ether);
        assertEq(pool.loanCount(), 1);
    }

    function test_borrowWithGoodProof_halfCollateral() public {
        uint256 id = _borrowWithProof(alice, ALICE_KEY, 10 ether, 80);
        CredLendPool.Loan memory l = pool.getLoan(id);
        assertEq(l.collateral, 5 ether);
        assertEq(l.collateralRatioPct, 50);
        assertEq(l.due, block.timestamp + LOAN_DURATION);
    }

    function test_revert_notBound() public {
        address nobody = makeAddr("nobody");
        vm.deal(nobody, 20 ether);
        vm.prank(nobody);
        vm.expectRevert(CredLendPool.NotBound.selector);
        pool.borrow{value: 15 ether}(10 ether, 0, 0, 0, _emptyProof());
    }

    function test_revert_insufficientCollateral() public {
        vm.prank(alice);
        vm.expectRevert(CredLendPool.InsufficientCollateral.selector);
        pool.borrow{value: 15 ether - 1}(10 ether, 0, 0, 0, _emptyProof());
    }

    function test_revert_insufficientLiquidity() public {
        vm.prank(alice);
        vm.expectRevert(CredLendPool.InsufficientLiquidity.selector);
        pool.borrow{value: 100 ether}(101 ether, 0, 0, 0, _emptyProof());
        vm.prank(alice);
        vm.expectRevert(CredLendPool.InsufficientLiquidity.selector);
        pool.borrow{value: 1 ether}(0, 0, 0, 0, _emptyProof());
    }

    function test_revert_invalidProof() public {
        uint256 ctx = _ctx(alice);
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(ALICE_KEY, 60, ctx, nowTs); // proves 60, claims 80
        vm.prank(alice);
        vm.expectRevert(CredLendPool.InvalidProof.selector);
        pool.borrow{value: 5 ether}(10 ether, 80, ctx, nowTs, proof);
    }

    function test_revert_oneActiveLoanPerMeId_evenFromNewWallet() public {
        _borrowWithProof(alice, ALICE_KEY, 1 ether, 60);
        _bind(aliceNewWallet, ALICE_KEY);
        vm.prank(aliceNewWallet);
        vm.expectRevert(CredLendPool.ActiveLoanExists.selector);
        pool.borrow{value: 15 ether}(10 ether, 0, 0, 0, _emptyProof());
    }

    // ---------------------------------------------------------------- proof replay (PLAN 4.7)

    function test_revert_contextReuse() public {
        uint256 ctx = _ctx(alice);
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(ALICE_KEY, 60, ctx, nowTs);
        vm.prank(alice);
        uint256 id = pool.borrow{value: 1 ether}(1 ether, 60, ctx, nowTs, proof);
        vm.prank(alice);
        pool.repay{value: 1 ether}(id);
        // state changed (repay record), but even a fresh proof on the same context must fail
        proof = _fakeProof(ALICE_KEY, 60, ctx, nowTs);
        vm.prank(alice);
        vm.expectRevert(CredLendPool.BadContext.selector);
        pool.borrow{value: 1 ether}(1 ether, 60, ctx, nowTs, proof);
    }

    function test_revert_contextOfOtherAddress() public {
        uint256 ctx = _ctx(alice);
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(BOB_KEY, 60, ctx, nowTs);
        vm.prank(bob);
        vm.expectRevert(CredLendPool.BadContext.selector);
        pool.borrow{value: 1 ether}(1 ether, 60, ctx, nowTs, proof);
    }

    function test_contextsAreUnique() public {
        uint256 a = _ctx(alice);
        uint256 b = _ctx(alice);
        uint256 c = _ctx(bob);
        assertTrue(a != b && a != c && b != c);
        assertEq(pool.contextOwner(a), alice);
    }

    function test_revert_staleProofAfterNewRecord() public {
        uint256 ctx = _ctx(alice);
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory proof = _fakeProof(ALICE_KEY, 60, ctx, nowTs);
        vm.prank(landlord);
        attestations.attest(ALICE_KEY, 777); // e.g. a fresh negative record
        vm.prank(alice);
        vm.expectRevert(CredLendPool.InvalidProof.selector);
        pool.borrow{value: 1 ether}(1 ether, 60, ctx, nowTs, proof);
    }

    // ---------------------------------------------------------------- repay

    function test_repay_refundsAndWritesPositiveRecord() public {
        uint256 id = _borrowWithProof(alice, ALICE_KEY, 10 ether, 80);
        uint256 before = alice.balance;
        vm.prank(alice);
        pool.repay{value: 10 ether}(id);
        assertEq(alice.balance, before - 10 ether + 5 ether);
        assertEq(uint8(pool.getLoan(id).status), uint8(CredLendPool.LoanStatus.Repaid));
        assertEq(attestations.countOf(ALICE_KEY), 1);

        uint256 salt = pool.poolSalt(id, 4);
        uint256 cc = PoseidonT4.hash([uint256(4), uint256(1), salt]);
        uint256 leaf = PoseidonT4.hash([cc, uint256(4), block.timestamp]);
        assertEq(attestations.accOf(ALICE_KEY), PoseidonT3.hash([uint256(0), leaf]));
        assertEq(pool.activeLoanOf(ALICE_KEY), 0);
    }

    function test_revert_repay_cases() public {
        uint256 id = _borrowWithProof(alice, ALICE_KEY, 10 ether, 60);
        vm.prank(bob);
        vm.expectRevert(CredLendPool.NotBorrower.selector);
        pool.repay{value: 10 ether}(id);
        vm.prank(alice);
        vm.expectRevert(CredLendPool.WrongAmount.selector);
        pool.repay{value: 9 ether}(id);
        vm.prank(alice);
        vm.expectRevert(CredLendPool.NotActive.selector);
        pool.repay{value: 10 ether}(id + 5);
        vm.prank(alice);
        pool.repay{value: 10 ether}(id);
        vm.prank(alice);
        vm.expectRevert(CredLendPool.NotActive.selector);
        pool.repay{value: 10 ether}(id);
    }

    // ---------------------------------------------------------------- default

    function test_default_forfeitsAndWritesNegativeRecord() public {
        uint256 id = _borrowWithProof(bob, BOB_KEY, 10 ether, 60);
        vm.expectRevert(CredLendPool.NotDue.selector);
        pool.markDefault(id);

        vm.warp(block.timestamp + LOAN_DURATION + 1);
        vm.prank(makeAddr("keeper"));
        pool.markDefault(id);
        assertEq(uint8(pool.getLoan(id).status), uint8(CredLendPool.LoanStatus.Defaulted));
        assertEq(pool.forfeitedCollateral(), 10 ether);
        assertEq(pool.defaultedPrincipal(), 10 ether);
        // lent 10, kept 10 collateral -> liquidity back to 100
        assertEq(pool.availableLiquidity(), 100 ether);
        assertEq(attestations.countOf(BOB_KEY), 1);

        vm.expectRevert(CredLendPool.NotActive.selector);
        pool.markDefault(id);
    }

    /// The core claim: a defaulter cannot launder history by switching wallets.
    function test_sybil_newWalletInheritsDefault() public {
        uint256 id = _borrowWithProof(bob, BOB_KEY, 10 ether, 60);
        vm.warp(block.timestamp + LOAN_DURATION + 1);
        pool.markDefault(id);
        (uint256 accAfterDefault, uint256 countAfterDefault) = attestations.stateOf(BOB_KEY);

        address bobNew = makeAddr("bobNewWallet");
        _bind(bobNew, BOB_KEY);
        assertEq(identity.meIdKeyOf(bobNew), BOB_KEY);
        (uint256 acc, uint256 count) = attestations.stateOf(identity.meIdKeyOf(bobNew));
        assertEq(acc, accAfterDefault);
        assertEq(count, countAfterDefault);
        // a proof made against the pre-default (clean) state is useless
        uint256 ctx = _ctx(bobNew);
        uint64 nowTs = uint64(block.timestamp);
        uint256[8] memory cleanProof = mock.fakeProofFor([BOB_KEY, uint256(0), uint256(0), uint256(nowTs), 60, ctx]);
        vm.deal(bobNew, 20 ether);
        vm.prank(bobNew);
        vm.expectRevert(CredLendPool.InvalidProof.selector);
        pool.borrow{value: 10 ether}(10 ether, 60, ctx, nowTs, cleanProof);
    }

    // ---------------------------------------------------------------- record cap

    function test_borrow_revertsWhenRecordsFull() public {
        vm.startPrank(landlord);
        for (uint256 i = 0; i < 32; i++) {
            attestations.attest(ALICE_KEY, i);
        }
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(CredLendPool.AttestationsFull.selector);
        pool.borrow{value: 15 ether}(10 ether, 0, 0, 0, _emptyProof());
    }

    function test_default_stillSettlesWhenRecordsFilledAfterBorrow() public {
        vm.prank(alice);
        uint256 id = pool.borrow{value: 15 ether}(10 ether, 0, 0, 0, _emptyProof());
        vm.startPrank(landlord);
        for (uint256 i = 0; i < 32; i++) {
            attestations.attest(ALICE_KEY, i);
        }
        vm.stopPrank();
        vm.warp(block.timestamp + LOAN_DURATION + 1);
        vm.expectEmit(true, true, false, true);
        emit CredLendPool.PoolAttestFailed(id, ALICE_KEY, 5);
        pool.markDefault(id);
        assertEq(uint8(pool.getLoan(id).status), uint8(CredLendPool.LoanStatus.Defaulted));
    }

    // ---------------------------------------------------------------- liquidity & reentrancy

    function test_liquidityAccounting() public {
        assertEq(pool.availableLiquidity(), 100 ether);
        uint256 id = _borrowWithProof(alice, ALICE_KEY, 10 ether, 80);
        assertEq(pool.availableLiquidity(), 90 ether);
        assertEq(address(pool).balance, 95 ether);
        vm.prank(alice);
        pool.repay{value: 10 ether}(id);
        assertEq(pool.availableLiquidity(), 100 ether);
        assertEq(address(pool).balance, 100 ether);

        vm.prank(admin);
        pool.withdrawLiquidity(30 ether, admin);
        assertEq(admin.balance, 30 ether);
        vm.prank(admin);
        vm.expectRevert(CredLendPool.InsufficientLiquidity.selector);
        pool.withdrawLiquidity(71 ether, admin);
        vm.prank(alice);
        vm.expectRevert();
        pool.withdrawLiquidity(1, alice);
    }

    function test_reentrancy_repayBlocked() public {
        ReentrantBorrower rb = new ReentrantBorrower(pool);
        _bind(address(rb), 9001);
        rb.doBorrow{value: 1.5 ether}(1 ether);
        rb.doRepay{value: 1 ether}(1);
        assertTrue(rb.reentered());
        assertFalse(rb.reentrySucceeded());
        assertEq(uint8(pool.getLoan(rb.loanId()).status), uint8(CredLendPool.LoanStatus.Repaid));
    }

    function test_reentrancy_borrowBlocked() public {
        ReentrantBorrower rb = new ReentrantBorrower(pool);
        _bind(address(rb), 9002);
        vm.deal(address(rb), 10 ether);
        rb.doBorrow{value: 1.5 ether}(1 ether);
        rb.doRepay{value: 1 ether}(2);
        assertTrue(rb.reentered());
        assertFalse(rb.reentrySucceeded());
    }

    function test_revert_transferFailed() public {
        RejectingBorrower rj = new RejectingBorrower(pool);
        _bind(address(rj), 9003);
        vm.expectRevert(CredLendPool.TransferFailed.selector);
        rj.doBorrow{value: 1.5 ether}(1 ether);
    }

    function _emptyProof() internal pure returns (uint256[8] memory p) {}
}

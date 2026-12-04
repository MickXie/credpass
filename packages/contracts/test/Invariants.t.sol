// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {BaseTest} from "./Base.t.sol";
import {CredLendPool} from "../src/CredLendPool.sol";
import {AttestationRegistry} from "../src/AttestationRegistry.sol";
import {MockBackend} from "../src/backends/MockBackend.sol";

/// @dev Drives random borrow / repay / default / deposit / attest sequences.
contract PoolHandler is Test {
    CredLendPool public pool;
    AttestationRegistry public attestations;
    MockBackend public mock;
    address[] public borrowers;
    uint256[] public keys;
    address public issuer;
    mapping(uint256 => uint256) public lastCount;
    bool public countDecreased;

    constructor(
        CredLendPool pool_,
        AttestationRegistry att_,
        MockBackend mock_,
        address[] memory borrowers_,
        uint256[] memory keys_,
        address issuer_
    ) {
        pool = pool_;
        attestations = att_;
        mock = mock_;
        borrowers = borrowers_;
        keys = keys_;
        issuer = issuer_;
    }

    function borrow(uint256 who, uint256 amount, uint8 tierSel) external {
        who = who % borrowers.length;
        address b = borrowers[who];
        uint256 key = keys[who];
        amount = bound(amount, 1, 5 ether);
        uint256 threshold = tierSel % 3 == 0 ? 0 : (tierSel % 3 == 1 ? 60 : 80);
        if (pool.activeLoanOf(key) != 0 || amount > pool.availableLiquidity()) return;
        if (attestations.countOf(key) >= 32) return;
        uint256 coll = pool.requiredCollateral(amount, threshold);
        vm.deal(b, b.balance + coll);
        uint256[8] memory proof;
        uint256 ctx;
        uint64 nowTs = uint64(block.timestamp);
        if (threshold != 0) {
            vm.prank(b);
            ctx = pool.requestContext();
            (uint256 acc, uint256 count) = attestations.stateOf(key);
            proof = mock.fakeProofFor([key, acc, count, uint256(nowTs), threshold, ctx]);
        }
        vm.prank(b);
        pool.borrow{value: coll}(amount, threshold, ctx, nowTs, proof);
        _track();
    }

    function repay(uint256 who) external {
        who = who % borrowers.length;
        uint256 id1 = pool.activeLoanOf(keys[who]);
        if (id1 == 0) return;
        CredLendPool.Loan memory l = pool.getLoan(id1 - 1);
        vm.deal(l.borrower, l.borrower.balance + l.principal);
        vm.prank(l.borrower);
        pool.repay{value: l.principal}(id1 - 1);
        _track();
    }

    function default_(uint256 who) external {
        who = who % borrowers.length;
        uint256 id1 = pool.activeLoanOf(keys[who]);
        if (id1 == 0) return;
        vm.warp(block.timestamp + 6 minutes);
        pool.markDefault(id1 - 1);
        _track();
    }

    function deposit(uint256 amount) external {
        amount = bound(amount, 1, 10 ether);
        vm.deal(address(this), amount);
        pool.deposit{value: amount}();
    }

    function attest(uint256 who, uint256 cc) external {
        who = who % borrowers.length;
        if (attestations.countOf(keys[who]) >= 32) return;
        vm.prank(issuer);
        attestations.attest(keys[who], cc % 1e70);
        _track();
    }

    function _track() internal {
        for (uint256 i = 0; i < keys.length; i++) {
            uint256 c = attestations.countOf(keys[i]);
            if (c < lastCount[keys[i]]) countDecreased = true;
            lastCount[keys[i]] = c;
        }
    }
}

contract InvariantsTest is BaseTest {
    PoolHandler internal handler;

    function setUp() public override {
        super.setUp();
        address[] memory bs = new address[](3);
        uint256[] memory ks = new uint256[](3);
        bs[0] = alice;
        ks[0] = ALICE_KEY;
        bs[1] = bob;
        ks[1] = BOB_KEY;
        address carol = makeAddr("carol");
        _bind(carol, 777);
        bs[2] = carol;
        ks[2] = 777;
        handler = new PoolHandler(pool, attestations, mock, bs, ks, landlord);
        targetContract(address(handler));
    }

    /// Pool asset conservation: every wei is either in the pool, withdrawn, lent out or lost to default.
    function invariant_poolConservesAssets() public view {
        assertEq(
            address(pool).balance + pool.totalWithdrawn() + pool.outstandingPrincipal() + pool.defaultedPrincipal(),
            pool.totalDeposits() + pool.collateralHeld() + pool.forfeitedCollateral()
        );
    }

    /// availableLiquidity never promises more than the pool's own (non-collateral) funds.
    function invariant_liquidityBacked() public view {
        assertEq(pool.availableLiquidity(), address(pool).balance - pool.collateralHeld());
    }

    function invariant_countNeverDecreases() public view {
        assertFalse(handler.countDecreased());
    }

    function invariant_countWithinCap() public view {
        assertLe(attestations.countOf(ALICE_KEY), 32);
        assertLe(attestations.countOf(BOB_KEY), 32);
    }
}

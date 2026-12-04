// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IdentityRegistry} from "../src/IdentityRegistry.sol";
import {IssuerRegistry} from "../src/IssuerRegistry.sol";
import {AttestationRegistry} from "../src/AttestationRegistry.sol";
import {CreditProofVerifier} from "../src/CreditProofVerifier.sol";
import {CredLendPool} from "../src/CredLendPool.sol";
import {MockBackend} from "../src/backends/MockBackend.sol";
import {IProofBackend} from "../src/interfaces/IProofBackend.sol";

/// @notice Shared fixture: full system wired with MockBackend.
abstract contract BaseTest is Test {
    uint256 internal constant MIN_STAKE = 1 ether;
    uint64 internal constant LOAN_DURATION = 5 minutes;

    address internal admin = makeAddr("admin");
    uint256 internal registrarPk = 0xA11CE;
    address internal registrar;

    IdentityRegistry internal identity;
    IssuerRegistry internal issuers;
    AttestationRegistry internal attestations;
    MockBackend internal mock;
    CreditProofVerifier internal verifier;
    CredLendPool internal pool;

    address internal alice = makeAddr("alice");
    address internal aliceNewWallet = makeAddr("aliceNewWallet");
    address internal bob = makeAddr("bob");
    address internal landlord = makeAddr("landlord");
    address internal club = makeAddr("club");

    uint256 internal constant ALICE_KEY = 111;
    uint256 internal constant BOB_KEY = 222;
    uint256 internal constant LANDLORD_KEY = 333;
    uint256 internal constant CLUB_KEY = 444;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        registrar = vm.addr(registrarPk);

        identity = new IdentityRegistry(registrar, admin);
        issuers = new IssuerRegistry(identity, MIN_STAKE, admin);
        attestations = new AttestationRegistry(identity, issuers);
        mock = new MockBackend();
        verifier = new CreditProofVerifier(attestations, IProofBackend(address(mock)), admin);
        pool = new CredLendPool(identity, attestations, verifier, LOAN_DURATION, admin);

        vm.prank(admin);
        issuers.registerSystemIssuer(address(pool), 3, "CredLend Pool");

        _bind(alice, ALICE_KEY);
        _bind(bob, BOB_KEY);
        _bind(landlord, LANDLORD_KEY);
        _bind(club, CLUB_KEY);

        _makeIssuer(landlord, "Landlord", 2);
        _makeIssuer(club, "Club", 1);

        vm.deal(address(this), 1000 ether);
        pool.deposit{value: 100 ether}();
    }

    // ------------------------------------------------------------ helpers

    function _bindSig(address account, uint256 meIdKey, uint256 deadline) internal view returns (bytes memory) {
        bytes32 digest = identity.bindDigest(account, meIdKey, identity.nonces(account), deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(registrarPk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _bind(address account, uint256 meIdKey) internal {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _bindSig(account, meIdKey, deadline);
        vm.prank(account);
        identity.bind(meIdKey, deadline, sig);
    }

    function _makeIssuer(address who, string memory name, uint8 tier) internal {
        vm.deal(who, MIN_STAKE + 10 ether);
        vm.prank(who);
        issuers.applyAsIssuer{value: MIN_STAKE}(name);
        vm.prank(admin);
        issuers.approve(who, tier);
    }

    function _fakeProof(uint256 meIdKey, uint256 threshold, uint256 context, uint64 nowTs)
        internal
        view
        returns (uint256[8] memory)
    {
        (uint256 acc, uint256 count) = attestations.stateOf(meIdKey);
        return mock.fakeProofFor([meIdKey, acc, count, uint256(nowTs), threshold, context]);
    }

    receive() external payable {}
}

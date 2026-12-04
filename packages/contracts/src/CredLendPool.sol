// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PoseidonT4} from "poseidon-solidity/PoseidonT4.sol";
import {IdentityRegistry} from "./IdentityRegistry.sol";
import {AttestationRegistry} from "./AttestationRegistry.sol";
import {CreditProofVerifier} from "./CreditProofVerifier.sol";
import {CredPassConstants} from "./lib/CredPassConstants.sol";

/// @title CredLendPool (demo)
/// @notice Collateral ratio depends on a ZK credit proof:
///           no proof        -> 150%
///           score >= 60     -> 100%
///           score >= 80     ->  50%
///         Repayment writes a positive record, default writes a negative one, both bound to the
///         borrower's ME ID (not the wallet), so switching wallets does not erase a default.
/// @dev The pool is registered as a tier-3 system issuer. Its records use a deterministic salt
///      published in `PoolAttested`, so the holder can rebuild the plaintext from chain events.
///      Their outcome is therefore public (repay/default is public anyway) — see DECISIONS D-007.
contract CredLendPool is Ownable, ReentrancyGuard {
    enum LoanStatus {
        None,
        Active,
        Repaid,
        Defaulted
    }

    struct Loan {
        address borrower;
        uint256 meIdKey;
        uint256 principal;
        uint256 collateral;
        uint64 due;
        uint16 collateralRatioPct;
        LoanStatus status;
    }

    uint256 public constant THRESHOLD_FAIR = 60;
    uint256 public constant THRESHOLD_GOOD = 80;
    uint16 public constant RATIO_NO_PROOF = 150;
    uint16 public constant RATIO_FAIR = 100;
    uint16 public constant RATIO_GOOD = 50;

    IdentityRegistry public immutable identity;
    AttestationRegistry public immutable attestations;
    CreditProofVerifier public immutable verifier;
    uint64 public immutable loanDuration;

    mapping(uint256 => address) public contextOwner;
    mapping(uint256 => bool) public contextUsed;
    mapping(address => uint256) public contextNonce;

    Loan[] private _loans;
    mapping(uint256 => uint256) public activeLoanOf; // meIdKey -> loanId + 1 (0 = none)

    // Accounting invariant (tested in test/Invariants.t.sol):
    //   balance + totalWithdrawn + outstandingPrincipal + defaultedPrincipal
    //     == totalDeposits + collateralHeld + forfeitedCollateral
    uint256 public totalDeposits;
    uint256 public totalWithdrawn;
    uint256 public outstandingPrincipal;
    uint256 public defaultedPrincipal; // bad debt: principal never returned
    uint256 public collateralHeld;
    uint256 public forfeitedCollateral;

    event Deposited(address indexed from, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);
    event ContextIssued(address indexed borrower, uint256 context);
    event Borrowed(
        uint256 indexed loanId,
        address indexed borrower,
        uint256 indexed meIdKey,
        uint256 principal,
        uint256 collateral,
        uint16 ratioPct,
        uint256 threshold,
        uint64 due
    );
    event Repaid(uint256 indexed loanId, uint256 indexed meIdKey);
    event Defaulted(uint256 indexed loanId, uint256 indexed meIdKey, uint256 forfeited);
    event PoolAttested(
        uint256 indexed loanId,
        uint256 indexed meIdKey,
        uint256 attestationIndex,
        uint256 kind,
        uint256 outcome,
        uint256 salt
    );

    event PoolAttestFailed(uint256 indexed loanId, uint256 indexed meIdKey, uint256 kind);

    error NotBound();
    error AttestationsFull();
    error BadContext();
    error InvalidProof();
    error UnsupportedThreshold();
    error InsufficientCollateral();
    error InsufficientLiquidity();
    error ActiveLoanExists();
    error NotActive();
    error NotBorrower();
    error WrongAmount();
    error NotDue();
    error TransferFailed();

    constructor(
        IdentityRegistry identity_,
        AttestationRegistry attestations_,
        CreditProofVerifier verifier_,
        uint64 loanDuration_,
        address owner_
    ) Ownable(owner_) {
        identity = identity_;
        attestations = attestations_;
        verifier = verifier_;
        loanDuration = loanDuration_;
    }

    // ---------------------------------------------------------------- liquidity

    function deposit() external payable {
        totalDeposits += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdrawLiquidity(uint256 amount, address to) external onlyOwner nonReentrant {
        if (amount > availableLiquidity()) revert InsufficientLiquidity();
        totalWithdrawn += amount;
        emit Withdrawn(to, amount);
        _send(to, amount);
    }

    function availableLiquidity() public view returns (uint256) {
        // Pool's own funds = balance - collateralHeld; written without intermediate underflow.
        return (totalDeposits + forfeitedCollateral) - (totalWithdrawn + outstandingPrincipal + defaultedPrincipal);
    }

    // ---------------------------------------------------------------- borrowing

    /// @notice Get a single-use context bound to msg.sender; the proof must commit to it.
    function requestContext() external returns (uint256 context) {
        uint256 n = contextNonce[msg.sender]++;
        context = uint256(keccak256(abi.encode(address(this), block.chainid, msg.sender, n)))
            % CredPassConstants.SNARK_SCALAR_FIELD;
        contextOwner[context] = msg.sender;
        emit ContextIssued(msg.sender, context);
    }

    function collateralRatioFor(uint256 threshold) public pure returns (uint16) {
        if (threshold == 0) return RATIO_NO_PROOF;
        if (threshold >= THRESHOLD_GOOD) return RATIO_GOOD;
        if (threshold >= THRESHOLD_FAIR) return RATIO_FAIR;
        revert UnsupportedThreshold();
    }

    function requiredCollateral(uint256 amount, uint256 threshold) public pure returns (uint256) {
        uint256 ratio = collateralRatioFor(threshold);
        return (amount * ratio + 99) / 100; // round up
    }

    /// @param threshold 0 = borrow without proof (150%); otherwise the proven score threshold.
    function borrow(uint256 amount, uint256 threshold, uint256 context, uint64 nowTs, uint256[8] calldata proof)
        external
        payable
        nonReentrant
        returns (uint256 loanId)
    {
        uint256 meIdKey = identity.meIdKeyOf(msg.sender);
        if (meIdKey == 0) revert NotBound();
        if (activeLoanOf[meIdKey] != 0) revert ActiveLoanExists();
        // Keep room for the repay/default record this loan will write.
        if (attestations.countOf(meIdKey) >= CredPassConstants.MAX_ATTESTATIONS) revert AttestationsFull();
        if (amount == 0 || amount > availableLiquidity()) revert InsufficientLiquidity();

        uint16 ratio = collateralRatioFor(threshold);
        if (msg.value < requiredCollateral(amount, threshold)) revert InsufficientCollateral();

        if (threshold != 0) {
            if (contextOwner[context] != msg.sender || contextUsed[context]) revert BadContext();
            contextUsed[context] = true;
            if (!verifier.verifyCredit(meIdKey, threshold, context, nowTs, proof)) revert InvalidProof();
        }

        loanId = _loans.length;
        uint64 due = uint64(block.timestamp) + loanDuration;
        _loans.push(
            Loan({
                borrower: msg.sender,
                meIdKey: meIdKey,
                principal: amount,
                collateral: msg.value,
                due: due,
                collateralRatioPct: ratio,
                status: LoanStatus.Active
            })
        );
        activeLoanOf[meIdKey] = loanId + 1;
        outstandingPrincipal += amount;
        collateralHeld += msg.value;

        emit Borrowed(loanId, msg.sender, meIdKey, amount, msg.value, ratio, threshold, due);
        _send(msg.sender, amount);
    }

    function repay(uint256 loanId) external payable nonReentrant {
        Loan storage loan = _loanOrRevert(loanId);
        if (loan.status != LoanStatus.Active) revert NotActive();
        if (msg.sender != loan.borrower) revert NotBorrower();
        if (msg.value != loan.principal) revert WrongAmount();

        loan.status = LoanStatus.Repaid;
        activeLoanOf[loan.meIdKey] = 0;
        outstandingPrincipal -= loan.principal;
        collateralHeld -= loan.collateral;
        uint256 refund = loan.collateral;

        emit Repaid(loanId, loan.meIdKey);
        _attest(loanId, loan.meIdKey, CredPassConstants.KIND_LOAN_REPAID, 1);
        _send(loan.borrower, refund);
    }

    /// @notice Anyone may mark an overdue loan as defaulted.
    function markDefault(uint256 loanId) external nonReentrant {
        Loan storage loan = _loanOrRevert(loanId);
        if (loan.status != LoanStatus.Active) revert NotActive();
        if (block.timestamp <= loan.due) revert NotDue();

        loan.status = LoanStatus.Defaulted;
        activeLoanOf[loan.meIdKey] = 0;
        outstandingPrincipal -= loan.principal;
        defaultedPrincipal += loan.principal;
        collateralHeld -= loan.collateral;
        forfeitedCollateral += loan.collateral;

        emit Defaulted(loanId, loan.meIdKey, loan.collateral);
        _attest(loanId, loan.meIdKey, CredPassConstants.KIND_LOAN_DEFAULT, 0);
    }

    // ---------------------------------------------------------------- views

    function getLoan(uint256 loanId) external view returns (Loan memory) {
        return _loanOrRevert(loanId);
    }

    function loanCount() external view returns (uint256) {
        return _loans.length;
    }

    /// @notice Deterministic salt for pool-issued records (public, see contract docs).
    function poolSalt(uint256 loanId, uint256 kind) public view returns (uint256) {
        return uint256(keccak256(abi.encode(address(this), block.chainid, loanId, kind))) >> 8;
    }

    // ---------------------------------------------------------------- internal

    function _attest(uint256 loanId, uint256 meIdKey, uint256 kind, uint256 outcome) internal {
        uint256 salt = poolSalt(loanId, kind);
        uint256 cc = PoseidonT4.hash([kind, outcome, salt]);
        // Never let a full record list block repayment or default handling.
        try attestations.attest(meIdKey, cc) returns (uint256 index) {
            emit PoolAttested(loanId, meIdKey, index, kind, outcome, salt);
        } catch {
            emit PoolAttestFailed(loanId, meIdKey, kind);
        }
    }

    function _loanOrRevert(uint256 loanId) internal view returns (Loan storage) {
        if (loanId >= _loans.length) revert NotActive();
        return _loans[loanId];
    }

    function _send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}

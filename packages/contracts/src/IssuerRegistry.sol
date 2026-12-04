// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IdentityRegistry} from "./IdentityRegistry.sol";
import {CredPassConstants} from "./lib/CredPassConstants.sol";

/// @title IssuerRegistry
/// @notice Issuers (landlords, clubs, platforms) apply with an ME ID and a MEC stake;
///         the admin approves them with a tier (tier -> weight 1/2/4), and may suspend or slash.
/// @dev `apply` is a reserved word in Solidity, so the entry point is `applyAsIssuer`.
contract IssuerRegistry is Ownable, ReentrancyGuard {
    struct Issuer {
        uint256 meIdKey; // 0 for system issuers (e.g. the lending pool)
        uint8 tier; // 0 = not approved
        uint256 stake;
        bool active;
        bool exists;
        string name;
    }

    IdentityRegistry public immutable identity;
    uint256 public immutable minStake;

    mapping(address => Issuer) private _issuers;

    event Applied(address indexed issuer, uint256 indexed meIdKey, uint256 stake, string name);
    event Approved(address indexed issuer, uint8 tier);
    event Suspended(address indexed issuer);
    event Slashed(address indexed issuer, uint256 amount, address indexed to);
    event SystemIssuerRegistered(address indexed issuer, uint8 tier, string name);

    error NotBound();
    error AlreadyApplied();
    error InsufficientStake();
    error UnknownIssuer();
    error InvalidTier();
    error AmountTooLarge();
    error TransferFailed();
    error ZeroAddress();

    constructor(IdentityRegistry identity_, uint256 minStake_, address owner_) Ownable(owner_) {
        identity = identity_;
        minStake = minStake_;
    }

    function applyAsIssuer(string calldata name) external payable {
        uint256 key = identity.meIdKeyOf(msg.sender);
        if (key == 0) revert NotBound();
        if (_issuers[msg.sender].exists) revert AlreadyApplied();
        if (msg.value < minStake) revert InsufficientStake();
        _issuers[msg.sender] =
            Issuer({meIdKey: key, tier: 0, stake: msg.value, active: false, exists: true, name: name});
        emit Applied(msg.sender, key, msg.value, name);
    }

    function approve(address issuer, uint8 tier) external onlyOwner {
        Issuer storage i = _issuers[issuer];
        if (!i.exists) revert UnknownIssuer();
        if (CredPassConstants.weightOfTier(tier) == 0) revert InvalidTier();
        i.tier = tier;
        i.active = true;
        emit Approved(issuer, tier);
    }

    /// @notice Register a contract issuer (e.g. CredLendPool) that has no ME ID and no stake.
    function registerSystemIssuer(address issuer, uint8 tier, string calldata name) external onlyOwner {
        if (issuer == address(0)) revert ZeroAddress();
        if (_issuers[issuer].exists) revert AlreadyApplied();
        if (CredPassConstants.weightOfTier(tier) == 0) revert InvalidTier();
        _issuers[issuer] = Issuer({meIdKey: 0, tier: tier, stake: 0, active: true, exists: true, name: name});
        emit SystemIssuerRegistered(issuer, tier, name);
    }

    function suspend(address issuer) external onlyOwner {
        Issuer storage i = _issuers[issuer];
        if (!i.exists) revert UnknownIssuer();
        i.active = false;
        emit Suspended(issuer);
    }

    function slash(address issuer, uint256 amount, address to) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        Issuer storage i = _issuers[issuer];
        if (!i.exists) revert UnknownIssuer();
        if (amount > i.stake) revert AmountTooLarge();
        i.stake -= amount; // effects before interaction
        emit Slashed(issuer, amount, to);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @return weight 1/2/4 for active issuers, 0 otherwise.
    function weightOf(address issuer) external view returns (uint256) {
        Issuer storage i = _issuers[issuer];
        if (!i.active) return 0;
        return CredPassConstants.weightOfTier(i.tier);
    }

    function meIdKeyOfIssuer(address issuer) external view returns (uint256) {
        return _issuers[issuer].meIdKey;
    }

    function getIssuer(address issuer) external view returns (Issuer memory) {
        return _issuers[issuer];
    }
}

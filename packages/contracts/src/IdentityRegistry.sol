// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {CredPassConstants} from "./lib/CredPassConstants.sol";

/// @title IdentityRegistry
/// @notice Maps wallet addresses to an ME ID key (meIdKey). One ME ID may own many
///         addresses; an address can bind to exactly one ME ID and never unbind (MVP).
/// @dev Whether an address really owns an ME ID is checked off-chain by the Registrar
///      (ME SDK lookup), which signs an EIP-712 `Bind` authorisation. Trust point: PLAN 10.2.
contract IdentityRegistry is EIP712, Ownable {
    bytes32 public constant BIND_TYPEHASH =
        keccak256("Bind(address account,uint256 meIdKey,uint256 nonce,uint256 deadline)");

    mapping(address => uint256) public meIdKeyOf;
    mapping(uint256 => uint256) public addressCount;
    mapping(address => uint256) public nonces;
    address public registrar;

    event Bound(address indexed account, uint256 indexed meIdKey);
    event RegistrarChanged(address indexed previous, address indexed current);

    error AlreadyBound();
    error InvalidMeIdKey();
    error Expired();
    error BadSignature();
    error ZeroAddress();

    constructor(address registrar_, address owner_) EIP712("CredPass IdentityRegistry", "1") Ownable(owner_) {
        if (registrar_ == address(0)) revert ZeroAddress();
        registrar = registrar_;
        emit RegistrarChanged(address(0), registrar_);
    }

    function setRegistrar(address registrar_) external onlyOwner {
        if (registrar_ == address(0)) revert ZeroAddress();
        emit RegistrarChanged(registrar, registrar_);
        registrar = registrar_;
    }

    /// @notice Bind msg.sender to `meIdKey` using a Registrar signature.
    function bind(uint256 meIdKey, uint256 deadline, bytes calldata registrarSig) external {
        if (meIdKeyOf[msg.sender] != 0) revert AlreadyBound();
        if (meIdKey == 0 || meIdKey >= CredPassConstants.SNARK_SCALAR_FIELD) revert InvalidMeIdKey();
        if (block.timestamp > deadline) revert Expired();

        uint256 nonce = nonces[msg.sender];
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(BIND_TYPEHASH, msg.sender, meIdKey, nonce, deadline)));
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, registrarSig);
        if (err != ECDSA.RecoverError.NoError || signer != registrar) revert BadSignature();

        nonces[msg.sender] = nonce + 1;
        meIdKeyOf[msg.sender] = meIdKey;
        addressCount[meIdKey] += 1;
        emit Bound(msg.sender, meIdKey);
    }

    function isBound(uint256 meIdKey) external view returns (bool) {
        return addressCount[meIdKey] > 0;
    }

    /// @notice EIP-712 digest the Registrar must sign (helper for off-chain tooling/tests).
    function bindDigest(address account, uint256 meIdKey, uint256 nonce, uint256 deadline)
        external
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(BIND_TYPEHASH, account, meIdKey, nonce, deadline)));
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}

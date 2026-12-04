// circomlib-compatible Poseidon helpers + accumulator (see SPEC.md section 2).
// Uses poseidon-lite (pure JS, browser-safe, circomlib parameters). Consistency with circomlibjs
// and poseidon-solidity is pinned by test vectors (test/score.test.ts, contracts fixtures).
import { poseidon2, poseidon3 } from "poseidon-lite";
import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex } from "@noble/hashes/utils";
import { SNARK_SCALAR_FIELD, type AttestationPlain } from "./score.js";

/** Kept async so callers do not depend on the backing implementation. */
export async function poseidon(inputs: bigint[]): Promise<bigint> {
  if (inputs.length === 2) return poseidon2(inputs);
  if (inputs.length === 3) return poseidon3(inputs);
  throw new Error("only 2- and 3-input Poseidon are used by CredPass");
}

export async function contentCommitment(kind: bigint, outcome: bigint, salt: bigint): Promise<bigint> {
  return poseidon([kind, outcome, salt]);
}

export async function leafOf(cc: bigint, weight: bigint, t: bigint): Promise<bigint> {
  return poseidon([cc, weight, t]);
}

export async function accumulate(acc: bigint, leaf: bigint): Promise<bigint> {
  return poseidon([acc, leaf]);
}

/** Recompute the on-chain accumulator from the full ordered list of plaintext records. */
export async function accumulatorOf(records: AttestationPlain[]): Promise<bigint> {
  let acc = 0n;
  for (const r of records) {
    const cc = await contentCommitment(r.kind, r.outcome, r.salt);
    acc = await accumulate(acc, await leafOf(cc, r.weight, r.t));
  }
  return acc;
}

/** meIdKey = uint256(keccak256(bytes(did))) % SNARK_SCALAR_FIELD — matches IdentityRegistry docs. */
export function meIdKeyFromDid(did: string): bigint {
  return BigInt("0x" + bytesToHex(keccak_256(new TextEncoder().encode(did)))) % SNARK_SCALAR_FIELD;
}

/** 248-bit random salt (fits in the field). */
export function randomSalt(): bigint {
  const bytes = new Uint8Array(31);
  globalThis.crypto.getRandomValues(bytes);
  return BigInt("0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""));
}

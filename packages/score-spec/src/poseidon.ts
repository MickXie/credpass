// circomlib-compatible Poseidon helpers + accumulator (see SPEC.md section 2).
import { buildPoseidon } from "circomlibjs";
import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex } from "@noble/hashes/utils";
import { SNARK_SCALAR_FIELD, type AttestationPlain } from "./score.js";

type PoseidonFn = ((inputs: bigint[]) => Uint8Array) & { F: { toObject(x: Uint8Array): bigint } };

let poseidonPromise: Promise<PoseidonFn> | null = null;

async function getPoseidon(): Promise<PoseidonFn> {
  if (!poseidonPromise) poseidonPromise = buildPoseidon() as Promise<PoseidonFn>;
  return poseidonPromise;
}

export async function poseidon(inputs: bigint[]): Promise<bigint> {
  const p = await getPoseidon();
  return p.F.toObject(p(inputs));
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

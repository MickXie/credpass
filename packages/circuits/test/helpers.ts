import * as snarkjs from "snarkjs";
import { DAY, type AttestationPlain, randomSalt } from "@credpass/score-spec";
import { paths } from "../scripts/paths.js";
import type { CircuitInput } from "../src/input.js";

/** true iff the witness calculator accepts the input (all `===` / `<==` constraints hold). */
export async function witnessOk(input: CircuitInput): Promise<boolean> {
  try {
    const wtns = { type: "mem" } as { type: "mem"; data?: Uint8Array };
    await snarkjs.wtns.calculate(input as never, paths.wasm, wtns);
    return true;
  } catch {
    return false;
  }
}

/** Deterministic PRNG (mulberry32) so failures are reproducible. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
  };
}

export const NOW = 1_800_000_000n;
const BOUNDARY_AGES = [0n, 90n * DAY - 1n, 90n * DAY, 180n * DAY - 1n, 180n * DAY, 365n * DAY - 1n, 365n * DAY];

/** Random record list, ordered by non-decreasing t (as issued on chain), all t <= now. */
export function randomRecords(r: ReturnType<typeof rng>, count: number, now = NOW): AttestationPlain[] {
  const ages: bigint[] = [];
  for (let i = 0; i < count; i++) {
    ages.push(r.next() < 0.15 ? r.pick(BOUNDARY_AGES) : BigInt(r.int(0, 420 * 86400)));
  }
  ages.sort((x, y) => (x > y ? -1 : x < y ? 1 : 0)); // oldest first
  return ages.map((age) => ({
    kind: BigInt(r.int(1, 6)),
    outcome: r.next() < 0.7 ? 1n : 0n,
    salt: randomSalt(),
    weight: r.pick([1n, 2n, 4n] as const),
    t: now - age,
  }));
}
